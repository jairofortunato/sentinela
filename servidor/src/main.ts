/**
 * Sentinela fora da Cloudflare: um único processo Node (>= 22.6) com SQLite e o modelo de IA que você escolher.
 *
 *   node servidor/src/main.ts                       # sobe em http://localhost:8787
 *   node servidor/src/main.ts --semear data/x.sql   # carrega um seed (gerado pelos coletores) e sai
 *
 * Variáveis (ver docs/agnostico.md): SENTINELA_DB, PORTA, SESSION_SECRET, ADMIN_TOKEN, SENTINELA_IA_* .
 * A API é a MESMA do Worker (@sentinela/api); só os adaptadores mudam.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { criarApp, verificarTodos } from "@sentinela/api";
import { criarAgente, provedorDoAmbiente } from "@sentinela/ia";
import { criarAgenteClaudeCode } from "./agente-claude-code.ts";
import { abrirBanco, bancoSqlite, migrar } from "./sqlite.ts";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const env = process.env;
const caminhoDb = resolve(RAIZ, env.SENTINELA_DB ?? "data/sentinela.db");
const db = abrirBanco(caminhoDb);
const novas = [...migrar(db, join(RAIZ, "migrations")), ...migrar(db, join(RAIZ, "migrations_registros"))];
if (novas.length) console.log(`migrations aplicadas: ${novas.join(", ")}`);
const banco = bancoSqlite(db);

const iSemear = process.argv.indexOf("--semear");
if (iSemear > 0) {
  for (const arq of process.argv.slice(iSemear + 1).filter((a) => !a.startsWith("--"))) {
    console.log(`carregando ${arq}...`);
    db.exec("BEGIN"); db.exec(readFileSync(resolve(arq), "utf8")); db.exec("COMMIT");
  }
  db.exec("INSERT INTO empenhos_fts(empenhos_fts) VALUES('rebuild')");
  console.log("ok");
  process.exit(0);
}

/** Segredo de sessão: do ambiente, ou gerado uma vez e guardado ao lado do banco (fora do git: data/). */
function segredoSessao(): string {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 32) return env.SESSION_SECRET;
  const arq = join(dirname(caminhoDb), ".session_secret");
  if (existsSync(arq)) return readFileSync(arq, "utf8").trim();
  const s = randomBytes(32).toString("hex");
  writeFileSync(arq, s, { mode: 0o600 });
  return s;
}

const porta = Number(env.PORTA ?? env.PORT ?? 8787);
const viaClaudeCode = (env.SENTINELA_IA_PROVEDOR ?? "").toLowerCase() === "claude-code";
const provedor = viaClaudeCode ? null : provedorDoAmbiente(env);
const cc = viaClaudeCode
  ? criarAgenteClaudeCode({ banco, urlBase: `http://127.0.0.1:${porta}`, raiz: RAIZ, modelo: env.SENTINELA_IA_MODELO, bin: env.CLAUDE_BIN })
  : null;
const agente = cc ? cc.conversar : provedor ? criarAgente({ provedor, banco }) : undefined;
const local = ["127.0.0.1", "localhost", "::1"].includes(env.HOST ?? "127.0.0.1");
/** Sem serviço de e-mail aqui: no servidor LOCAL (só você acessa) o código aparece na própria tela; fora disso, só no terminal. */
const entregarCodigo = async (email: string, codigo: string) => {
  console.log(`código de login para ${email}: ${codigo}`);
  return local ? { na_tela: codigo } : {};
};
const api = criarApp(() => ({ banco, sessionSecret: segredoSessao(), adminToken: env.ADMIN_TOKEN, agente, entregarCodigo, modo: "local" as const,
  preencherNoNavegador: cc?.preencher }));

const app = new Hono();
app.route("/", api);
const dist = join(RAIZ, "web/dist");
app.use("/*", serveStatic({ root: dist }));
app.get("/*", serveStatic({ root: dist, path: "index.html" }));

serve({ fetch: app.fetch, port: porta, hostname: env.HOST ?? "127.0.0.1" }, (i) => {
  console.log(`Sentinela em http://${i.address === "::1" ? "localhost" : i.address}:${i.port}`);
  console.log(`  banco: ${caminhoDb}`);
  console.log(`  IA: ${viaClaudeCode ? `Claude Code local (${env.SENTINELA_IA_MODELO ?? "modelo padrão"})` : provedor ? `${provedor.nome} / ${provedor.modelo}` : "nenhuma (consulta direta funciona; configure SENTINELA_IA_PROVEDOR)"}`);
  if (!existsSync(dist)) console.log("  aviso: web/dist não existe — rode (cd web && npx vite build)");
});

// Saúde dos conectores 1x/dia (equivale ao cron do Worker).
setInterval(() => { verificarTodos(banco).then((r) => console.log("verificacao", JSON.stringify(r.map((x) => [x.alvo, x.estado])))).catch((e) => console.error(e)); }, 24 * 3600 * 1000).unref();
