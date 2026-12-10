/**
 * Sessão mínima do MVP: id de usuário aleatório num cookie assinado (HMAC-SHA256), criado no servidor.
 * Não guarda e-mail, CPF ou nome. Login real (link por e-mail) fica para a Fase 5 (docs/roadmap.md).
 */
const COOKIE = "sentinela_sessao";

async function chave(segredo: string) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function assinar(id: string, segredo: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await chave(segredo), new TextEncoder().encode(id));
  return `${id}.${b64(sig)}`;
}

export async function verificar(valor: string | undefined, segredo: string): Promise<string | null> {
  if (!valor) return null;
  const i = valor.lastIndexOf(".");
  if (i < 1) return null;
  const id = valor.slice(0, i);
  if (!/^usr_[0-9a-f]{24}$/.test(id)) return null;
  const esperado = await assinar(id, segredo);
  // comparação em tempo constante
  if (esperado.length !== valor.length) return null;
  let d = 0;
  for (let k = 0; k < esperado.length; k++) d |= esperado.charCodeAt(k) ^ valor.charCodeAt(k);
  return d === 0 ? id : null;
}

export function lerCookie(header: string | null): string | undefined {
  return header?.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
}

export function cookieSessao(valor: string, seguro: boolean): string {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${seguro ? "; Secure" : ""}`;
}
