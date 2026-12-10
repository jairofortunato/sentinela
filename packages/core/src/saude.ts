/**
 * Fluxo 4 — saúde dos conectores e autorreparo supervisionado.
 *
 * 1. Cada conector declara um CONTRATO: caminhos de campo que precisam existir na resposta, com tipo.
 * 2. A verificação baixa uma amostra pequena e confere o contrato. Falta de campo = "deriva".
 * 3. O Engenheiro propõe um reparo DECLARATIVO (mapa campo esperado → campo novo), escolhido por
 *    semelhança de nome e tipo, e o valida contra a mesma amostra. Nenhum código é gerado/executado.
 * 4. Um humano aprova (o mapa entra no config do conector) ou rejeita; aprovado pode ser revertido.
 * Enquanto isso a última sincronização válida continua publicada: deriva nunca apaga dado bom.
 */
import type { Banco } from "./banco.ts";
import { novoId } from "./seguranca.ts";

export type TipoCampo = "string" | "number";
export interface Contrato { conector: string; campos: Record<string, TipoCampo>; }

export const CONTRATOS: Record<string, Contrato> = {
  epublica: {
    conector: "epublica",
    campos: {
      "id": "string", "empenho.emissao": "string", "empenho.objetoResumido": "string",
      "unidadeOrcamentaria.unidadeGestora.denominacao": "string", "fornecedor.nome": "string",
      "valorPago": "number", "valorEmpenhadoLiquido": "number", "valorLiquidado": "number",
    },
  },
  betha: {
    conector: "betha",
    campos: {
      // nomeEntidade NÃO entra: é campo só de filtro e não volta no registro
      "_id": "string", "dataEmpenho": "string", "numeroEmpenho": "number", "historicoEmpenho": "string",
      "credor.nomeCredor": "string", "valorPagoEmpenho": "number", "valorEmpenho": "number", "valorLiquidadoEmpenho": "number",
    },
  },
};

export type MapaCampos = Record<string, string>;

/** Lê "a.b.c" em objeto aninhado ou com chaves já achatadas ("credor.nomeCredor", formato Betha). */
export function ler(o: unknown, caminho: string): unknown {
  if (!o || typeof o !== "object") return undefined;
  const r = o as Record<string, unknown>;
  if (caminho in r) return r[caminho];
  const i = caminho.indexOf(".");
  return i < 0 ? undefined : ler(r[caminho.slice(0, i)], caminho.slice(i + 1));
}

function gravar(o: Record<string, unknown>, caminho: string, v: unknown) {
  if (Object.keys(o).some((k) => k.includes("."))) { o[caminho] = v; return; } // registro achatado
  const ks = caminho.split(".");
  let a: Record<string, unknown> = o;
  for (const k of ks.slice(0, -1)) a = (a[k] && typeof a[k] === "object" ? a[k] : (a[k] = {})) as Record<string, unknown>;
  a[ks.at(-1)!] = v;
}

/** Aplica um mapa aprovado: copia o valor do campo novo para o caminho que o conector espera. */
export function aplicarMapa<T>(linha: T, mapa: MapaCampos | undefined): T {
  if (!mapa || !Object.keys(mapa).length) return linha;
  const copia = structuredClone(linha) as Record<string, unknown>;
  for (const [esperado, novo] of Object.entries(mapa)) {
    if (ler(copia, esperado) === undefined) gravar(copia, esperado, ler(copia, novo));
  }
  return copia as T;
}

function tipoDe(v: unknown): TipoCampo | "nulo" | "outro" {
  if (v == null) return "nulo";
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "string";
  return "outro";
}

/** Todos os caminhos folha de um objeto (para sugerir substitutos). */
export function caminhos(o: unknown, p = ""): string[] {
  if (!o || typeof o !== "object" || Array.isArray(o)) return p ? [p] : [];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? caminhos(v, `${p}${k}.`) : [`${p}${k}`]);
}

export interface ResultadoContrato {
  ok: boolean;
  ausentes: string[];          // campo não existe em NENHUMA linha da amostra
  tipo_errado: { campo: string; esperado: TipoCampo; visto: string }[];
  linhas: number;
}

export function conferirContrato(contrato: Contrato, amostra: unknown[], mapa?: MapaCampos): ResultadoContrato {
  const linhas = amostra.map((l) => aplicarMapa(l, mapa));
  const ausentes: string[] = [];
  const tipo_errado: ResultadoContrato["tipo_errado"] = [];
  for (const [campo, tipo] of Object.entries(contrato.campos)) {
    const vals = linhas.map((l) => ler(l, campo));
    if (vals.every((v) => v === undefined)) { ausentes.push(campo); continue; }
    const tipos = new Set(vals.map(tipoDe).filter((t) => t !== "nulo"));
    // "id" pode vir número ou texto; aceitar os dois para identificadores
    if (tipos.size && !tipos.has(tipo) && !(campo.endsWith("id") && tipos.has("number"))) {
      tipo_errado.push({ campo, esperado: tipo, visto: [...tipos].join("/") });
    }
  }
  return { ok: !ausentes.length && !tipo_errado.length && linhas.length > 0, ausentes, tipo_errado, linhas: linhas.length };
}

function tokens(c: string): string[] {
  return c.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}
function semelhanca(a: string, b: string): number {
  const ta = new Set(tokens(a)), tb = new Set(tokens(b));
  const inter = [...ta].filter((t) => tb.has(t)).length;
  return inter / Math.max(ta.size, tb.size);
}

export interface PropostaReparo { mapa: MapaCampos; justificativa: string[]; validacao: ResultadoContrato; resolve: boolean }

/** Engenheiro determinístico: para cada campo ausente, o caminho mais parecido com o mesmo tipo. */
export function proporReparo(contrato: Contrato, amostra: unknown[], mapaAtual: MapaCampos = {}): PropostaReparo {
  const antes = conferirContrato(contrato, amostra, mapaAtual);
  const disponiveis = [...new Set(amostra.flatMap((l) => caminhos(l)))];
  const usados = new Set(Object.keys(contrato.campos));
  const mapa: MapaCampos = { ...mapaAtual };
  const justificativa: string[] = [];
  for (const campo of antes.ausentes) {
    const tipo = contrato.campos[campo]!;
    const cands = disponiveis
      .filter((c) => !usados.has(c) && !Object.values(mapa).includes(c))
      .filter((c) => amostra.some((l) => tipoDe(ler(l, c)) === tipo))
      .map((c) => ({ c, s: semelhanca(campo, c) }))
      .filter((x) => x.s >= 0.5)
      .sort((a, b) => b.s - a.s);
    if (cands[0]) {
      mapa[campo] = cands[0].c;
      justificativa.push(`"${campo}" sumiu; "${cands[0].c}" tem nome parecido (${Math.round(cands[0].s * 100)}%) e o mesmo tipo (${tipo}).`);
    } else justificativa.push(`"${campo}" sumiu e não há substituto seguro: precisa de um humano.`);
  }
  const validacao = conferirContrato(contrato, amostra, mapa);
  return { mapa, justificativa, validacao, resolve: validacao.ok };
}

// ---------- persistência ----------

export async function registrarVerificacao(banco: Banco, conector: string, alvo: string, amostra: unknown[] | Error) {
  const contrato = CONTRATOS[conector];
  if (!contrato) throw new Error(`conector sem contrato: ${conector}`);
  const cfg = await configConector(banco, conector);
  const id = novoId("vrf");
  let estado: "ok" | "deriva" | "falha";
  let detalhes: Record<string, unknown>;
  let reparo: { id: string; proposta: PropostaReparo } | null = null;
  if (amostra instanceof Error) {
    estado = "falha";
    detalhes = { erro: amostra.message.slice(0, 500) };
  } else {
    const r = conferirContrato(contrato, amostra, cfg.mapa_campos);
    estado = r.ok ? "ok" : "deriva";
    detalhes = { ...r, campos_vistos: [...new Set(amostra.flatMap((l) => caminhos(l)))].slice(0, 300) };
  }
  await banco.executar("INSERT INTO verificacoes_conector (id, conector_id, alvo, estado, detalhes_json) VALUES (?, ?, ?, ?, ?)",
    [id, conector, alvo, estado, JSON.stringify(detalhes)]);
  await banco.executar("UPDATE conectores SET estado = ?, atualizado_em = datetime('now') WHERE id = ?",
    [estado === "ok" ? "ativo" : estado === "deriva" ? "degradado" : "quebrado", conector]);
  if (estado === "deriva" && !(amostra instanceof Error)) {
    const proposta = proporReparo(contrato, amostra, cfg.mapa_campos);
    const rid = novoId("rep");
    await banco.executar(
      "INSERT INTO reparos_conector (id, conector_id, verificacao_id, mapa_json, validacao_json, proposto_por) VALUES (?, ?, ?, ?, ?, 'agente:engenheiro')",
      [rid, conector, id, JSON.stringify(proposta.mapa), JSON.stringify({ justificativa: proposta.justificativa, ...proposta.validacao, resolve: proposta.resolve })],
    );
    reparo = { id: rid, proposta };
  }
  return { id, estado, detalhes, reparo };
}

async function configConector(banco: Banco, conector: string): Promise<{ mapa_campos?: MapaCampos } & Record<string, unknown>> {
  const [c] = await banco.todos<{ config_json: string }>("SELECT config_json FROM conectores WHERE id = ?", [conector]);
  return c ? JSON.parse(c.config_json) : {};
}

export async function mapaAprovado(banco: Banco, conector: string): Promise<MapaCampos> {
  return (await configConector(banco, conector)).mapa_campos ?? {};
}

export async function decidirReparo(banco: Banco, reparoId: string, decisao: "aprovar" | "rejeitar" | "reverter", quem: string) {
  const [r] = await banco.todos<{ conector_id: string; estado: string; mapa_json: string; validacao_json: string; config_anterior: string | null }>(
    "SELECT conector_id, estado, mapa_json, validacao_json, config_anterior FROM reparos_conector WHERE id = ?", [reparoId]);
  if (!r) throw new Error("Reparo não encontrado.");
  const [c] = await banco.todos<{ config_json: string }>("SELECT config_json FROM conectores WHERE id = ?", [r.conector_id]);
  if (decisao === "aprovar") {
    if (r.estado !== "proposto") throw new Error(`Reparo está "${r.estado}".`);
    if (!JSON.parse(r.validacao_json).resolve) throw new Error("A validação contra a amostra falhou: não é possível aprovar.");
    const cfg = { ...JSON.parse(c!.config_json), mapa_campos: JSON.parse(r.mapa_json) };
    await banco.executar("UPDATE conectores SET config_json = ?, estado = 'ativo', atualizado_em = datetime('now') WHERE id = ?", [JSON.stringify(cfg), r.conector_id]);
    await banco.executar("UPDATE reparos_conector SET estado = 'aprovado', config_anterior = ?, decidido_por = ?, decidido_em = datetime('now') WHERE id = ?",
      [c!.config_json, quem, reparoId]);
  } else if (decisao === "rejeitar") {
    if (r.estado !== "proposto") throw new Error(`Reparo está "${r.estado}".`);
    await banco.executar("UPDATE reparos_conector SET estado = 'rejeitado', decidido_por = ?, decidido_em = datetime('now') WHERE id = ?", [quem, reparoId]);
  } else {
    if (r.estado !== "aprovado" || r.config_anterior == null) throw new Error("Só um reparo aprovado pode ser revertido.");
    await banco.executar("UPDATE conectores SET config_json = ?, atualizado_em = datetime('now') WHERE id = ?", [r.config_anterior, r.conector_id]);
    await banco.executar("UPDATE reparos_conector SET estado = 'revertido', decidido_por = ?, decidido_em = datetime('now') WHERE id = ?", [quem, reparoId]);
  }
  await banco.executar("INSERT INTO auditoria (id, ator, acao, alvo, detalhes) VALUES (?, ?, ?, ?, ?)",
    [novoId("aud"), quem, `reparo.${decisao}`, reparoId, r.mapa_json]);
  return { id: reparoId, decisao };
}

export async function painelConectores(banco: Banco) {
  const conectores = await banco.todos("SELECT id, fornecedor, versao, estado, config_json, atualizado_em FROM conectores ORDER BY id");
  const verificacoes = await banco.todos(
    "SELECT id, conector_id, alvo, verificado_em, estado, detalhes_json FROM verificacoes_conector ORDER BY verificado_em DESC LIMIT 20");
  const reparos = await banco.todos(
    "SELECT id, conector_id, estado, mapa_json, validacao_json, proposto_por, decidido_por, criado_em FROM reparos_conector ORDER BY criado_em DESC LIMIT 20");
  const sincs = await banco.todos(
    `SELECT s.id, s.conector_id, s.municipio_ibge, s.origem, s.concluido_em, s.linhas, s.total_esperado, s.completo, s.publicada, s.observacoes
       FROM sincronizacoes s ORDER BY s.concluido_em DESC LIMIT 20`);
  return { conectores, verificacoes, reparos, sincronizacoes: sincs };
}
