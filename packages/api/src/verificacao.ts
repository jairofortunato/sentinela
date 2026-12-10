/** Verificação de saúde dos conectores (fluxo 4): amostra pequena da fonte real → contrato → reparo proposto. */
import {
  ClienteBetha, CONSULTA_EMPENHOS, ENTIDADES_EPUBLICA, achatar, corpoEmpenhos, registrarVerificacao, urlEmpenhos, type Banco,
} from "@sentinela/core";

const ALVOS = ["epublica:1018", "epublica:2002", "betha:criciuma"] as const;
export type Alvo = (typeof ALVOS)[number];
export const alvoValido = (a: string): a is Alvo => (ALVOS as readonly string[]).includes(a);

async function amostra(alvo: Alvo): Promise<unknown[]> {
  const ano = new Date().getFullYear();
  if (alvo.startsWith("epublica:")) {
    const ent = ENTIDADES_EPUBLICA.find((e) => `epublica:${e.entidade}` === alvo)!;
    const r = await fetch(urlEmpenhos(ent, ano), {
      method: "POST", body: JSON.stringify(corpoEmpenhos(`${ano}-01-01`, `${ano}-12-31`, 1, 25)), signal: AbortSignal.timeout(60_000),
      headers: { "Content-Type": "application/json;charset=UTF-8", Accept: "application/json", "User-Agent": "Mozilla/5.0 (sentinela-dados-abertos)" },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j: any = await r.json();
    if (!Array.isArray(j.rows)) throw new Error("resposta sem 'rows' (formato mudou?)");
    return j.rows;
  }
  const c = new ClienteBetha("n4W91vnHptoBkiHKAxioOA==", 0);
  const j = await c.req("POST", `busca-textual/${CONSULTA_EMPENHOS}`, { anoExercicio: [String(ano)] },
    { sortBy: "anoExercicio", sortDirection: "ASC", offset: 0, limit: 25, hiperlink: "false" });
  if (!Array.isArray(j.hits)) throw new Error("resposta sem 'hits' (formato mudou?)");
  return j.hits.map((h: any) => ({ _id: h.id, ...achatar(h.sourceAsMap ?? {}) }));
}

export async function verificar(banco: Banco, alvo: Alvo) {
  const conector = alvo.split(":")[0]!;
  let dados: unknown[] | Error;
  try { dados = await amostra(alvo); } catch (e) { dados = e instanceof Error ? e : new Error(String(e)); }
  return registrarVerificacao(banco, conector, alvo, dados);
}

export async function verificarTodos(banco: Banco) {
  const out = [];
  for (const a of ALVOS) out.push({ alvo: a, ...(await verificar(banco, a)) });
  return out;
}
