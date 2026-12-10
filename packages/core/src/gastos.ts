import type { Banco } from "./banco.ts";
import { formatarReais } from "./dinheiro.ts";
import { CLASSIFICADORES, type Categoria } from "./classificadores.ts";

/**
 * Ferramentas determinísticas de consulta a despesas (camada prata).
 * Regras herdadas do legado (docs/fontes-municipais.md):
 *  - "gasto" = valor PAGO; empenhado não desconta anulações e não é gasto efetivo.
 *  - Só lê sincronizações publicadas (uma carga incompleta nunca substitui a última válida).
 *  - Toda resposta leva a consulta reproduzível e a data/estado da fonte.
 */

export interface FiltroGastos {
  municipio_ibge: number;
  palavras?: string[];      // busca no histórico do empenho e no nome do credor (OU entre palavras)
  credor?: string;          // trecho do nome do credor
  anos?: number[];
  entidade?: string;        // trecho do nome da entidade (ex.: "SAUDE")
  categoria?: Categoria;    // aplica classificador determinístico sobre os candidatos da busca por palavra
  limite_registros?: number;
}

export interface Fonte {
  sinc_id: string;
  conjunto: string;
  origem: string;
  concluido_em: string | null;
  linhas: number | null;
  total_esperado: number | null;
  completo: number;
  observacoes: string | null;
}

export interface ResultadoGastos {
  filtro: FiltroGastos;
  totais: { empenhado: number; liquidado: number; pago: number; saldo_a_pagar: number; empenhos: number };
  por_ano: { ano: number; pago: number; empenhos: number }[];
  maiores_credores: { credor_nome: string; pago: number; empenhos: number }[];
  registros: {
    id: string; fonte_id: string; ano: number; numero: string | null; data_empenho: string | null;
    entidade: string; credor_nome: string | null; historico: string | null; pago: number; empenhado: number;
  }[];
  fontes: Fonte[];
  consulta_sql: string;
  parametros: unknown[];
  avisos: string[];
}

const MAX_PALAVRAS = 12;

/** Palavras viram termos FTS5 entre aspas (nada do usuário entra cru na sintaxe FTS ou SQL). */
export function termosFts(palavras: string[]): string | null {
  const limpos = palavras
    .slice(0, MAX_PALAVRAS)
    .map((p) => p.normalize("NFC").replace(/["*^:(){}\[\]]/g, " ").trim())
    .filter((p) => p.length >= 2 && p.length <= 60);
  if (!limpos.length) return null;
  return limpos.map((p) => `"${p}"`).join(" OR ");
}

export function validarFiltro(f: FiltroGastos): FiltroGastos {
  if (!Number.isInteger(f.municipio_ibge) || String(f.municipio_ibge).length !== 7) {
    throw new Error("municipio_ibge deve ter 7 dígitos");
  }
  const anos = (f.anos ?? []).filter((a) => Number.isInteger(a) && a >= 2000 && a <= 2100).slice(0, 10);
  return {
    municipio_ibge: f.municipio_ibge,
    palavras: (f.palavras ?? []).filter((p) => typeof p === "string"),
    credor: typeof f.credor === "string" ? f.credor.slice(0, 120) : undefined,
    anos,
    entidade: typeof f.entidade === "string" ? f.entidade.slice(0, 120) : undefined,
    categoria: f.categoria && f.categoria in CLASSIFICADORES ? f.categoria : undefined,
    limite_registros: Math.min(Math.max(f.limite_registros ?? 20, 1), 100),
  };
}

export function montarWhere(f: FiltroGastos): { where: string; params: unknown[]; avisos: string[] } {
  const cond = [
    "e.municipio_ibge = ?",
    "e.sinc_id IN (SELECT id FROM sincronizacoes WHERE publicada = 1 AND conjunto = 'empenhos' AND municipio_ibge = ?)",
  ];
  const params: unknown[] = [f.municipio_ibge, f.municipio_ibge];
  const avisos: string[] = [];
  const fts = termosFts(f.palavras ?? []);
  if ((f.palavras ?? []).length && !fts) avisos.push("Nenhuma palavra válida para busca; filtro de palavras ignorado.");
  if (fts) {
    cond.push("e.rowid IN (SELECT rowid FROM empenhos_fts WHERE empenhos_fts MATCH ?)");
    params.push(fts);
  }
  if (f.credor) {
    cond.push("e.credor_nome LIKE ? ESCAPE '\\'");
    params.push(`%${f.credor.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
  }
  if (f.entidade) {
    cond.push("e.entidade LIKE ? ESCAPE '\\'");
    params.push(`%${f.entidade.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
  }
  if (f.anos?.length) {
    cond.push(`e.ano IN (${f.anos.map(() => "?").join(",")})`);
    params.push(...f.anos);
  }
  return { where: cond.join(" AND "), params, avisos };
}

/**
 * Cargas que efetivamente entram na consulta (ex.: só a de 2025 numa pergunta sobre 2025), para citar a fonte certa.
 * Sem nenhum registro casado, devolve todas as cargas publicadas do município (o que foi consultado).
 */
async function fontesUsadas(banco: Banco, municipio: number, where: string, params: unknown[]): Promise<Fonte[]> {
  const todas = await banco.todos<Fonte>(
    `SELECT id AS sinc_id, conjunto, origem, concluido_em, linhas, total_esperado, completo, observacoes
     FROM sincronizacoes WHERE publicada = 1 AND conjunto = 'empenhos' AND municipio_ibge = ? ORDER BY origem`, [municipio]);
  const usadas = new Set((await banco.todos<{ sinc_id: string }>(`SELECT DISTINCT sinc_id FROM empenhos e WHERE ${where}`, params)).map((r) => r.sinc_id));
  const filtradas = todas.filter((x) => usadas.has(x.sinc_id));
  return filtradas.length ? filtradas : todas;
}

export async function buscarGastos(banco: Banco, entrada: FiltroGastos): Promise<ResultadoGastos> {
  const f = validarFiltro(entrada);
  const { where, params, avisos } = montarWhere(f);
  if (f.categoria) return buscarComClassificador(banco, f, where, params, avisos);

  const sqlTotais = `SELECT COUNT(*) AS empenhos, COALESCE(SUM(valor_empenhado),0) AS empenhado,
    COALESCE(SUM(valor_liquidado),0) AS liquidado, COALESCE(SUM(valor_pago),0) AS pago,
    COALESCE(SUM(saldo_a_pagar),0) AS saldo_a_pagar FROM empenhos e WHERE ${where}`;
  const [totais] = await banco.todos<ResultadoGastos["totais"]>(sqlTotais, params);

  const por_ano = await banco.todos<ResultadoGastos["por_ano"][number]>(
    `SELECT ano, COALESCE(SUM(valor_pago),0) AS pago, COUNT(*) AS empenhos FROM empenhos e WHERE ${where} GROUP BY ano ORDER BY ano`,
    params,
  );
  const maiores_credores = await banco.todos<ResultadoGastos["maiores_credores"][number]>(
    `SELECT COALESCE(credor_nome,'(sem credor)') AS credor_nome, SUM(valor_pago) AS pago, COUNT(*) AS empenhos
     FROM empenhos e WHERE ${where} GROUP BY 1 ORDER BY pago DESC LIMIT 10`,
    params,
  );
  const registros = await banco.todos<ResultadoGastos["registros"][number]>(
    `SELECT id, fonte_id, ano, numero, data_empenho, entidade, credor_nome, historico,
            valor_pago AS pago, valor_empenhado AS empenhado
     FROM empenhos e WHERE ${where} ORDER BY valor_pago DESC LIMIT ?`,
    [...params, f.limite_registros],
  );
  const fontes = await fontesUsadas(banco, f.municipio_ibge, where, params);

  if (!fontes.length) {
    avisos.push("Não há dados publicados deste município. Ausência de resultado NÃO significa ausência de gasto.");
  }
  for (const s of fontes) {
    if (!s.completo) avisos.push(`Fonte ${s.origem} veio incompleta (${s.linhas}/${s.total_esperado}).`);
  }
  avisos.push(...(await avisosCobertura(banco, f, new Set(por_ano.map((p) => p.ano)))));
  if (totais && totais.empenhado > totais.pago * 1.5 && totais.pago > 0) {
    avisos.push("O valor empenhado é bem maior que o pago: pode haver anulações ou pagamentos futuros. Use o pago como gasto efetivo.");
  }

  return {
    filtro: f,
    totais: totais ?? { empenhado: 0, liquidado: 0, pago: 0, saldo_a_pagar: 0, empenhos: 0 },
    por_ano,
    maiores_credores,
    registros,
    fontes,
    consulta_sql: sqlTotais,
    parametros: params,
    avisos,
  };
}

export interface FiltroFornecedores {
  municipio_ibge: number;
  ano: number;
  entidade?: string;
  limite?: number;
}

/** Ranking de credores pelo total pago no ano (consulta "Despesas por Credor" do portal). */
export async function rankingFornecedores(banco: Banco, f: FiltroFornecedores) {
  const limite = Math.min(Math.max(f.limite ?? 20, 1), 100);
  const params: unknown[] = [f.municipio_ibge, f.ano, f.municipio_ibge];
  let extra = "";
  if (f.entidade) {
    extra = " AND entidade LIKE ?";
    params.push(`%${f.entidade.slice(0, 120)}%`);
  }
  const sql = `SELECT credor_nome, credor_doc, SUM(valor_pago) AS pago, COUNT(DISTINCT entidade) AS entidades
    FROM credores_ano WHERE municipio_ibge = ? AND ano = ?
      AND sinc_id IN (SELECT id FROM sincronizacoes WHERE publicada = 1 AND conjunto = 'credores_ano' AND municipio_ibge = ?)${extra}
    GROUP BY credor_nome, credor_doc ORDER BY pago DESC LIMIT ?`;
  const linhas = await banco.todos<{ credor_nome: string; credor_doc: string | null; pago: number; entidades: number }>(
    sql,
    [...params, limite],
  );
  // "Despesas por Credor" inclui repasses entre órgãos públicos (o próprio município, fundos, previdência,
  // tribunais, bancos públicos). Eles são marcados para não serem lidos como "empresas".
  const PUBLICO = /\b(MUNIC[IÍ]PIO|FUNDO|PREV\b|PREVID|TRIBUNAL|CAIXA ECON|BANCO DO BRASIL|SECRETARIA|ESTADO DE|UNI[AÃ]O|INSS|RECEITA FEDERAL|C[AÂ]MARA MUNICIPAL|CONS[OÓ]RCIO)/i;
  const marcadas = linhas.map((l) => ({ ...l, orgao_publico: PUBLICO.test(l.credor_nome) || /PREV$/i.test(l.credor_nome) }));
  return {
    linhas: marcadas,
    consulta_sql: sql,
    parametros: [...params, limite],
    aviso: "Credores marcados como órgão público são repasses, tributos ou consignações, não fornecedores privados.",
  };
}

/** Resumo em texto simples (para o agente e para a interface). */
export function resumirGastos(r: ResultadoGastos): string {
  const partes = [
    `Total pago: ${formatarReais(r.totais.pago)} em ${r.totais.empenhos} empenhos`,
    `(empenhado ${formatarReais(r.totais.empenhado)}, liquidado ${formatarReais(r.totais.liquidado)}).`,
  ];
  if (r.por_ano.length) partes.push("Por ano: " + r.por_ano.map((a) => `${a.ano}: ${formatarReais(a.pago)}`).join("; ") + ".");
  return partes.join(" ");
}

const MAX_CANDIDATOS = 20_000;

/** Busca por palavra (candidatos) + classificador em código: só soma o que o classificador aceita. */
async function buscarComClassificador(
  banco: Banco, f: FiltroGastos, where: string, params: unknown[], avisos: string[],
): Promise<ResultadoGastos> {
  const cls = CLASSIFICADORES[f.categoria!];
  const sql = `SELECT id, fonte_id, ano, numero, data_empenho, entidade, credor_nome, historico,
    valor_empenhado AS empenhado, valor_liquidado AS liquidado, valor_pago AS pago, saldo_a_pagar
    FROM empenhos e WHERE ${where} LIMIT ${MAX_CANDIDATOS + 1}`;
  const cand = await banco.todos<ResultadoGastos["registros"][number] & { liquidado: number; saldo_a_pagar: number }>(sql, params);
  if (cand.length > MAX_CANDIDATOS) avisos.push(`Mais de ${MAX_CANDIDATOS} candidatos; resultado truncado. Refine a busca.`);
  const aceitos = cand.slice(0, MAX_CANDIDATOS).filter((r) => cls.aceitar(r.historico));
  const duvidas = cand.filter((r) => cls.duvida(r.historico));
  const totais = { empenhado: 0, liquidado: 0, pago: 0, saldo_a_pagar: 0, empenhos: aceitos.length };
  const anos = new Map<number, { pago: number; empenhos: number }>();
  const credores = new Map<string, { pago: number; empenhos: number }>();
  for (const r of aceitos) {
    totais.empenhado += r.empenhado; totais.liquidado += r.liquidado; totais.pago += r.pago; totais.saldo_a_pagar += r.saldo_a_pagar;
    const a = anos.get(r.ano) ?? { pago: 0, empenhos: 0 }; a.pago += r.pago; a.empenhos++; anos.set(r.ano, a);
    const k = r.credor_nome ?? "(sem credor)"; const c = credores.get(k) ?? { pago: 0, empenhos: 0 }; c.pago += r.pago; c.empenhos++; credores.set(k, c);
  }
  if (duvidas.length) {
    const v = duvidas.reduce((s, r) => s + r.pago, 0);
    avisos.push(`${duvidas.length} empenhos (${formatarReais(v)} pagos) ficaram como DÚVIDA no classificador e NÃO entraram no total: precisam de conferência humana.`);
  }
  avisos.push(`Classificação automática por regras (${cls.versao}): pode errar; confira os empenhos listados.`);
  const fontes = await fontesUsadas(banco, f.municipio_ibge, where, params);
  for (const s of fontes) if (!s.completo) avisos.push(`Fonte ${s.origem} veio incompleta (${s.linhas}/${s.total_esperado}).`);
  if (!fontes.length) avisos.push("Não há dados publicados deste município. Ausência de resultado NÃO significa ausência de gasto.");
  avisos.push(...(await avisosCobertura(banco, f, new Set(anos.keys()))));
  return {
    filtro: f,
    totais,
    por_ano: [...anos].map(([ano, v]) => ({ ano, ...v })).sort((a, b) => a.ano - b.ano),
    maiores_credores: [...credores].map(([credor_nome, v]) => ({ credor_nome, ...v })).sort((a, b) => b.pago - a.pago).slice(0, 10),
    registros: aceitos.sort((a, b) => b.pago - a.pago).slice(0, f.limite_registros ?? 20)
      .map(({ id, fonte_id, ano, numero, data_empenho, entidade, credor_nome, historico, pago, empenhado }) =>
        ({ id, fonte_id, ano, numero, data_empenho, entidade, credor_nome, historico, pago, empenhado })),
    fontes,
    consulta_sql: `${sql}\n-- depois: classificador ${cls.versao} aplicado ao campo historico`,
    parametros: params,
    avisos,
  };
}

/** Anos com empenhos publicados para o município (cobertura real da base, não da fonte). */
export async function anosDisponiveis(banco: Banco, municipio: number): Promise<number[]> {
  const r = await banco.todos<{ ano: number }>(
    `SELECT DISTINCT ano FROM empenhos WHERE municipio_ibge = ?
       AND sinc_id IN (SELECT id FROM sincronizacoes WHERE publicada = 1 AND conjunto = 'empenhos' AND municipio_ibge = ?) ORDER BY ano`,
    [municipio, municipio],
  );
  return r.map((x) => x.ano);
}

/** Diferencia "a base não cobre o ano" de "não houve empenho com esse filtro no ano". */
async function avisosCobertura(banco: Banco, f: FiltroGastos, anosComResultado: Set<number>): Promise<string[]> {
  if (!(f.anos ?? []).length) return [];
  const naBase = await anosDisponiveis(banco, f.municipio_ibge);
  return (f.anos ?? []).map((a) => !naBase.includes(a)
    ? `Os dados carregados deste município não cobrem ${a} (disponível: ${naBase.join(", ") || "nenhum"}). Ausência de resultado NÃO significa ausência de gasto.`
    : !anosComResultado.has(a) ? `Nenhum empenho encontrado em ${a} para este filtro.` : null).filter((x): x is string => !!x);
}
