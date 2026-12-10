/**
 * Consultas ao banco "registros" (folha, contratos, licitações, dispensas, inexigibilidades, diárias, obras).
 * SQL montado aqui com parâmetros: o modelo nunca escreve SQL.
 */
import type { Banco } from "./banco.ts";
import { CONJUNTOS, type Conjunto } from "./conectores/registros.ts";
import { termosFts } from "./gastos.ts";

export interface FiltroRegistros {
  municipio_ibge: number;
  conjunto: Conjunto;
  palavras?: string[];   // busca em pessoa, cargo e descrição (OU entre palavras)
  pessoa?: string;       // trecho do nome do servidor/fornecedor/beneficiário
  cargo?: string;        // trecho do cargo (folha, diárias) ou modalidade (licitações)
  entidade?: string;
  anos?: number[];
  de?: string;           // data/competência mínima (AAAA-MM ou AAAA-MM-DD)
  ate?: string;
}

const PUB = "r.carga_id IN (SELECT id FROM cargas WHERE publicada = 1 AND municipio_ibge = ? AND conjunto = ?)";
const like = (s: string) => `%${s.slice(0, 120).replace(/[\\%_]/g, (c) => "\\" + c)}%`;

function where(f: FiltroRegistros) {
  if (!Number.isInteger(f.municipio_ibge) || String(f.municipio_ibge).length !== 7) throw new Error("municipio_ibge deve ter 7 dígitos");
  if (!CONJUNTOS.includes(f.conjunto)) throw new Error(`conjunto deve ser um de: ${CONJUNTOS.join(", ")}`);
  const c = ["r.municipio_ibge = ?", "r.conjunto = ?", PUB];
  const p: unknown[] = [f.municipio_ibge, f.conjunto, f.municipio_ibge, f.conjunto];
  const fts = termosFts(f.palavras ?? []);
  if (fts) { c.push("r.rowid IN (SELECT rowid FROM registros_fts WHERE registros_fts MATCH ?)"); p.push(fts); }
  if (f.pessoa) { c.push("r.pessoa LIKE ? ESCAPE '\\'"); p.push(like(f.pessoa)); }
  if (f.cargo) { c.push("r.cargo LIKE ? ESCAPE '\\'"); p.push(like(f.cargo)); }
  if (f.entidade) { c.push("r.entidade LIKE ? ESCAPE '\\'"); p.push(like(f.entidade)); }
  const anos = (f.anos ?? []).filter((a) => Number.isInteger(a) && a >= 1990 && a <= 2100).slice(0, 15);
  if (anos.length) { c.push(`r.ano IN (${anos.map(() => "?").join(",")})`); p.push(...anos); }
  if (f.de && /^\d{4}-\d{2}/.test(f.de)) { c.push("r.data >= ?"); p.push(f.de); }
  if (f.ate && /^\d{4}-\d{2}/.test(f.ate)) { c.push("r.data <= ?"); p.push(f.ate.length === 7 ? `${f.ate}-99` : f.ate); }
  return { w: c.join(" AND "), p };
}

export async function buscarRegistros(banco: Banco, f: FiltroRegistros & { limite?: number; ordem?: "valor" | "data" }) {
  const { w, p } = where(f);
  const lim = Math.min(Math.max(f.limite ?? 15, 1), 50);
  const ordem = f.ordem === "data" ? "r.data DESC" : "r.valor DESC";
  const [t] = await banco.todos<{ n: number; soma: number; soma2: number }>(
    `SELECT COUNT(*) n, SUM(r.valor) soma, SUM(r.valor2) soma2 FROM registros r WHERE ${w}`, p);
  const linhas = await banco.todos<Record<string, unknown>>(
    `SELECT r.entidade, r.ano, r.data, r.pessoa, r.cargo, r.descricao, r.situacao, r.numero, r.valor, r.valor2, r.extra
       FROM registros r WHERE ${w} ORDER BY ${ordem} LIMIT ${lim}`, p);
  const fontes = await banco.todos<{ origem: string; fonte_url: string; recortes: number; ultima: string }>(
    `SELECT origem, fonte_url, COUNT(*) recortes, MAX(concluida_em) ultima FROM cargas WHERE publicada = 1 AND municipio_ibge = ? AND conjunto = ? GROUP BY origem`,
    [f.municipio_ibge, f.conjunto]);
  return { conjunto: f.conjunto, total: { registros: t?.n ?? 0, valor: t?.soma ?? 0, valor2: t?.soma2 ?? 0 }, linhas, fontes, legenda: LEGENDA[f.conjunto] };
}

export type PorRegistro = "pessoa" | "cargo" | "entidade" | "ano" | "data" | "situacao" | "descricao";

export async function agruparRegistros(banco: Banco, f: FiltroRegistros & { por: PorRegistro; ordem?: "valor" | "registros"; limite?: number }) {
  const col = { pessoa: "r.pessoa", cargo: "r.cargo", entidade: "r.entidade", ano: "r.ano", data: "r.data", situacao: "r.situacao", descricao: "r.descricao" }[f.por];
  if (!col) throw new Error("por deve ser pessoa, cargo, entidade, ano, data, situacao ou descricao");
  const { w, p } = where(f);
  const lim = Math.min(Math.max(f.limite ?? 15, 1), 60);
  const ordem = f.ordem === "registros" ? "registros" : "valor";
  const linhas = await banco.todos<{ grupo: string; registros: number; valor: number; valor2: number; pessoas: number }>(
    `SELECT ${col} grupo, COUNT(*) registros, SUM(r.valor) valor, SUM(r.valor2) valor2, COUNT(DISTINCT r.pessoa) pessoas
       FROM registros r WHERE ${w} GROUP BY grupo ORDER BY ${ordem} DESC LIMIT ${lim}`, p);
  return { conjunto: f.conjunto, por: f.por, linhas, legenda: LEGENDA[f.conjunto] };
}

/** O que existe no banco de registros para o município (por conjunto: recortes, linhas, período). */
export async function resumoRegistros(banco: Banco, municipio: number) {
  return banco.todos<{ conjunto: string; recortes: number; linhas: number; de: string; ate: string; fontes: number }>(
    `SELECT conjunto, COUNT(*) recortes, SUM(linhas) linhas, MIN(recorte) de, MAX(recorte) ate, COUNT(DISTINCT origem) fontes
       FROM cargas WHERE publicada = 1 AND municipio_ibge = ? GROUP BY conjunto ORDER BY conjunto`, [municipio]);
}

/** Pontos a explicar na folha de uma competência: maiores salários, acima do prefeito, cargos com mais gente. */
export async function pontosFolha(banco: Banco, municipio: number, competencia?: string) {
  const f: FiltroRegistros = { municipio_ibge: municipio, conjunto: "folha" };
  let comp = competencia;
  if (!comp || !/^\d{4}-\d{2}$/.test(comp)) {
    const { w, p } = where(f);
    // última competência com volume normal (a corrente às vezes vem parcial)
    const ult = await banco.todos<{ data: string; n: number }>(`SELECT r.data, COUNT(*) n FROM registros r WHERE ${w} GROUP BY r.data ORDER BY r.data DESC LIMIT 3`, p);
    const max = Math.max(...ult.map((u) => u.n), 0);
    comp = ult.find((u) => u.n >= max * 0.8)?.data;
  }
  if (!comp) return { competencia: null, aviso: "Sem folha carregada para este município." };
  const { w, p } = where({ ...f, de: comp, ate: comp });
  const [tot] = await banco.todos<{ n: number; bruto: number }>(`SELECT COUNT(*) n, SUM(r.valor) bruto FROM registros r WHERE ${w}`, p);
  const maiores = await banco.todos<{ pessoa: string; cargo: string; entidade: string; valor: number; valor2: number }>(
    `SELECT r.pessoa, r.cargo, r.entidade, r.valor, r.valor2 FROM registros r WHERE ${w} ORDER BY r.valor DESC LIMIT 15`, p);
  const [pref] = await banco.todos<{ valor: number }>(
    `SELECT MAX(r.valor) valor FROM registros r WHERE ${w} AND r.cargo LIKE '%PREFEIT%' AND r.cargo NOT LIKE '%VICE%'`, p);
  const acima = pref?.valor ? await banco.todos<{ pessoa: string; cargo: string; valor: number }>(
    `SELECT r.pessoa, r.cargo, r.valor FROM registros r WHERE ${w} AND r.valor > ? AND r.cargo NOT LIKE '%PREFEIT%' ORDER BY r.valor DESC LIMIT 30`, [...p, pref.valor]) : [];
  const cargos = await banco.todos<{ cargo: string; pessoas: number; bruto: number }>(
    `SELECT r.cargo, COUNT(*) pessoas, SUM(r.valor) bruto FROM registros r WHERE ${w} GROUP BY r.cargo ORDER BY bruto DESC LIMIT 12`, p);
  return {
    competencia: comp, servidores: tot?.n ?? 0, bruto_total: tot?.bruto ?? 0, maiores, salario_prefeito: pref?.valor ?? null, acima_do_prefeito: acima, cargos,
    aviso: "Bruto do mês inclui férias, 13º, rescisão e atrasados: valor alto num mês não é salário fixo. O teto do município é o subsídio do prefeito " +
      "(Constituição, art. 37, XI), mas há exceções legais (verbas indenizatórias, acúmulo permitido). Tudo é ponto a explicar, não irregularidade.",
  };
}

const LEGENDA: Record<Conjunto, string> = {
  folha: "pessoa = servidor; cargo; descricao = lotação; data = competência (AAAA-MM); valor = remuneração BRUTA do mês; valor2 = líquida (centavos).",
  contratos: "pessoa = contratado; cargo = tipo; descricao = objeto; data = assinatura; valor = valor final; valor2 = valor inicial (centavos).",
  licitacoes: "cargo = modalidade; descricao = objeto; data = homologação/publicação; valor = homologado; valor2 = estimado (centavos).",
  dispensas: "descricao = objeto; data = homologação; valor = homologado; valor2 = estimado (centavos). Compra sem licitação.",
  inexigibilidades: "descricao = objeto; data = homologação; valor = homologado; valor2 = estimado (centavos). Compra sem competição.",
  diarias: "pessoa = quem recebeu; cargo; descricao = finalidade da viagem; data = início; valor = total da diária (centavos).",
  obras: "pessoa = fornecedor; cargo = tipo de obra; descricao = obra; situacao; data = início; valor = atualizado; valor2 = previsto (centavos).",
};
