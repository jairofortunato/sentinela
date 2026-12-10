export interface Env {
  DB: D1Database;
  REG: D1Database;
  AI: Ai;
  ASSETS: Fetcher;
  AgenteCidadao: DurableObjectNamespace<import("./agente-cidadao.ts").AgenteCidadao>;
  /** Segredo HMAC dos cookies de sessão (wrangler secret / .dev.vars). */
  SESSION_SECRET: string;
  /** Token do painel administrativo (wrangler secret / .dev.vars). */
  ADMIN_TOKEN: string;
  /** "1" quando o AI Gateway com Unified Billing estiver configurado. */
  AI_GATEWAY_ATIVO?: string;
  /** "1" liga a IA no site (precisa de créditos de Workers AI na conta). */
  IA_ATIVA?: string;
}
