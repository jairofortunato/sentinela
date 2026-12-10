/**
 * Tokens pessoais de agente: permitem que QUALQUER agente/modelo (Claude Code, Claude in Chrome, GPT, modelo
 * local, automação) aja em nome do cidadão pelo MCP ou pela API. Guardamos só o sha256. Escopos limitados:
 * ler, preparar, executar. Aprovar nunca é escopo de agente.
 */
import type { Banco } from "./banco.ts";
import { novoId } from "./seguranca.ts";

export const ESCOPOS = ["ler", "preparar", "executar"] as const;
export type Escopo = (typeof ESCOPOS)[number];

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function criarTokenAgente(banco: Banco, usuarioId: string, nome: string, escopos: Escopo[] = [...ESCOPOS]) {
  const validos = escopos.filter((e) => ESCOPOS.includes(e));
  if (!validos.length) throw new Error("Nenhum escopo válido.");
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  const token = `stk_${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
  const [n] = await banco.todos<{ n: number }>("SELECT COUNT(*) n FROM tokens_agente WHERE dono_id = ? AND revogado_em IS NULL", [usuarioId]);
  if (n!.n >= 10) throw new Error("Limite de 10 tokens ativos. Revogue algum antes.");
  await banco.executar("INSERT OR IGNORE INTO usuarios (id) VALUES (?)", [usuarioId]);
  const id = novoId("tok");
  await banco.executar("INSERT INTO tokens_agente (id, dono_id, nome, hash, escopos) VALUES (?, ?, ?, ?, ?)",
    [id, usuarioId, nome.slice(0, 80) || "meu agente", await sha256(token), validos.join(",")]);
  return { id, token, escopos: validos, aviso: "Guarde este token agora: ele não será mostrado de novo. Quem tiver o token age como você (exceto aprovar)." };
}

export async function resolverTokenAgente(banco: Banco, token: string): Promise<{ usuario: string; escopos: Escopo[]; nome: string } | null> {
  if (!/^stk_[0-9a-f]{48}$/.test(token)) return null;
  const [t] = await banco.todos<{ id: string; dono_id: string; escopos: string; nome: string }>(
    "SELECT id, dono_id, escopos, nome FROM tokens_agente WHERE hash = ? AND revogado_em IS NULL", [await sha256(token)]);
  if (!t) return null;
  await banco.executar("UPDATE tokens_agente SET usado_em = datetime('now') WHERE id = ?", [t.id]);
  return { usuario: t.dono_id, escopos: t.escopos.split(",") as Escopo[], nome: t.nome };
}

export async function listarTokens(banco: Banco, usuarioId: string) {
  return banco.todos("SELECT id, nome, escopos, criado_em, usado_em, revogado_em FROM tokens_agente WHERE dono_id = ? ORDER BY criado_em DESC", [usuarioId]);
}

export async function revogarToken(banco: Banco, usuarioId: string, id: string) {
  await banco.executar("UPDATE tokens_agente SET revogado_em = datetime('now') WHERE id = ? AND dono_id = ?", [id, usuarioId]);
}
