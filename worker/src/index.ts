/** Adaptador Cloudflare: D1 + Durable Object (Pi + Workers AI) + Static Assets em volta da API agnóstica. */
import { criarApp, verificarTodos } from "@sentinela/api";
import { bancoD1, type D1Like } from "@sentinela/core";
import type { Env } from "./env.ts";

export { AgenteCidadao } from "./agente-cidadao.ts";

const banco = (env: Env) => bancoD1(env.DB as unknown as D1Like);

const app = criarApp((e) => {
  const env = e as Env;
  return {
    banco: banco(env),
    registros: bancoD1(env.REG as unknown as D1Like),
    sessionSecret: env.SESSION_SECRET,
    adminToken: env.ADMIN_TOKEN,
    modo: "web",
    // IA só com créditos de Workers AI na conta (IA_ATIVA=1). Sem ela, o site mostra "em breve" e ensina a rodar em casa.
    agente: env.IA_ATIVA === "1" ? (usuario, mensagem) => env.AgenteCidadao.getByName(usuario).conversar(usuario, mensagem) : undefined,
  };
});

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return app.fetch(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  /** Cron diário (Free permite 5 por conta): verifica a saúde dos conectores; nunca altera dados publicados. */
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(verificarTodos(banco(env)).then((r) => console.log("verificacao", JSON.stringify(r.map((x) => [x.alvo, x.estado])))));
  },
} satisfies ExportedHandler<Env>;
