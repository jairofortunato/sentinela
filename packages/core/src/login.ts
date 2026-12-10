/**
 * Login sem senha: código de 6 dígitos de uso único (10 min, 5 tentativas). Quem entrega o código (e-mail, ou a própria
 * tela no servidor local) é decisão do adaptador. A conta é achada pelo hash do e-mail; o nome e o e-mail ficam guardados
 * para identificar o requerente no pedido LAI. CPF nunca.
 */
import type { Banco } from "./banco.ts";

export class LoginInvalido extends Error {}

async function sha256(t: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
const normEmail = (e: string) => e.trim().toLowerCase();
const emailValido = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);

export async function pedirCodigo(banco: Banco, email: string): Promise<{ codigo: string; email: string }> {
  const e = normEmail(email);
  if (!emailValido(e)) throw new LoginInvalido("E-mail inválido.");
  const b = new Uint32Array(1); crypto.getRandomValues(b);
  const codigo = String(b[0]! % 1_000_000).padStart(6, "0");
  const eh = await sha256(e);
  await banco.executar(
    `INSERT INTO codigos_login (email_hash, codigo_hash, expira_em, tentativas) VALUES (?, ?, datetime('now', '+10 minutes'), 0)
     ON CONFLICT(email_hash) DO UPDATE SET codigo_hash = excluded.codigo_hash, expira_em = excluded.expira_em, tentativas = 0, criado_em = datetime('now')`,
    [eh, await sha256(`${eh}:${codigo}`)]);
  return { codigo, email: e };
}

/** Confere o código. Devolve o id do usuário: a conta existente desse e-mail ou a sessão atual (que passa a ter o e-mail). */
export async function confirmarCodigo(banco: Banco, usuarioSessao: string, email: string, codigo: string, nome?: string): Promise<string> {
  const e = normEmail(email);
  const eh = await sha256(e);
  const [c] = await banco.todos<{ codigo_hash: string; valido: number; tentativas: number }>(
    "SELECT codigo_hash, expira_em > datetime('now') AS valido, tentativas FROM codigos_login WHERE email_hash = ?", [eh]);
  if (!c || !c.valido || c.tentativas >= 5) throw new LoginInvalido("Código expirado. Peça outro.");
  if (c.codigo_hash !== await sha256(`${eh}:${String(codigo).trim()}`)) {
    await banco.executar("UPDATE codigos_login SET tentativas = tentativas + 1 WHERE email_hash = ?", [eh]);
    throw new LoginInvalido("Código incorreto.");
  }
  await banco.executar("DELETE FROM codigos_login WHERE email_hash = ?", [eh]);
  const [existente] = await banco.todos<{ id: string }>("SELECT id FROM usuarios WHERE email_hash = ?", [eh]);
  const id = existente?.id ?? usuarioSessao;
  await banco.executar("INSERT OR IGNORE INTO usuarios (id) VALUES (?)", [id]);
  await banco.executar("UPDATE usuarios SET email_hash = ?, email = ?, nome = COALESCE(?, nome) WHERE id = ?", [eh, e, nome?.trim().slice(0, 120) || null, id]);
  if (existente && existente.id !== usuarioSessao) {
    // o que a pessoa fez antes de entrar (anônima) passa para a conta
    for (const t of ["investigacoes", "pedidos_lai", "cobrancas"]) await banco.executar(`UPDATE ${t} SET dono_id = ? WHERE dono_id = ?`, [id, usuarioSessao]);
  }
  return id;
}

export async function perfil(banco: Banco, usuarioId: string): Promise<{ identificado: boolean; nome: string | null; email: string | null }> {
  const [u] = await banco.todos<{ nome: string | null; email: string | null }>("SELECT nome, email FROM usuarios WHERE id = ?", [usuarioId]);
  return { identificado: !!u?.email, nome: u?.nome ?? null, email: u?.email ?? null };
}
