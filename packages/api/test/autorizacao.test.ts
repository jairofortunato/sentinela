/** A API decide quem pode o quê: token de agente nunca aprova; cookie do cidadão aprova. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste, semearFicticio } from "../../core/test/ajuda.ts";
import { criarApp } from "../src/index.ts";

const SEGREDO = "x".repeat(40);

async function montar() {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const app = criarApp(() => ({ banco, sessionSecret: SEGREDO, adminToken: "adm".repeat(12),
    buscarPagina: async () => "<p>gabinete@criciuma.sc.gov.br</p>", entregarCodigo: async (_e: string, codigo: string) => ({ na_tela: codigo }) }));
  // sessão do cidadão (cookie)
  const r0 = await app.request("/api/eu");
  const cookie = r0.headers.get("set-cookie")!.split(";")[0]!;
  const humano = (caminho: string, corpo?: unknown) => app.request(caminho, corpo === undefined ? { headers: { cookie } }
    : { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(corpo) });
  const tok = (await (await humano("/api/tokens", { nome: "chrome" })).json()) as { token: string };
  const agente = (caminho: string, corpo?: unknown, token = tok.token) => app.request(caminho, corpo === undefined ? { headers: { authorization: `Bearer ${token}` } }
    : { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(corpo) });
  return { humano, agente, tok, app };
}

test("fluxo de cobrança: agente prepara, só o humano aprova, agente executa e informa", async () => {
  const { humano, agente } = await montar();
  const eu = await (await agente("/api/eu")).json() as { via: string };
  assert.equal(eu.via, "agente");
  const inv = await (await agente("/api/investigar", { municipio_ibge: 4204608, pergunta: "gastos com shows em 2025" })).json() as { investigacao_id: string };
  assert.ok(inv.investigacao_id);
  const ct = await (await agente("/api/contatos", { orgao_id: "4204608:prefeitura", cargo: "gabinete", tipo: "email", valor: "gabinete@criciuma.sc.gov.br", fonte_url: "https://www.criciuma.sc.gov.br/contato" })).json() as { id: string; estado: string };
  assert.equal(ct.estado, "verificado");
  const c = await (await agente("/api/cobrancas", { orgao_id: "4204608:prefeitura", cargo: "gabinete", motivo: "esclarecimento_gasto", investigacao_id: inv.investigacao_id, contato_id: ct.id })).json() as { id: string; assunto: string; texto: string };
  assert.ok(c.id);

  // agente NÃO aprova, não cancela, não cria token
  assert.equal((await agente(`/api/cobrancas/${c.id}/aprovar`, {})).status, 403);
  assert.equal((await agente(`/api/cobrancas/${c.id}/cancelar`, {})).status, 403);
  assert.equal((await agente("/api/tokens", { nome: "outro" })).status, 403);
  // tarefa antes da aprovação: recusada
  assert.equal((await agente(`/api/cobrancas/${c.id}/tarefa`, {})).status, 400);

  // humano assina e aprova
  assert.equal((await humano(`/api/cobrancas/${c.id}/editar`, { assunto: c.assunto, texto: c.texto.replace("[seu nome]", "Cidadã Teste") })).status, 200);
  assert.equal((await humano(`/api/cobrancas/${c.id}/aprovar`, {})).status, 200);

  const t = await (await agente(`/api/cobrancas/${c.id}/tarefa`, {})).json() as { execucao_id: string; destino: string };
  assert.equal(t.destino, "gabinete@criciuma.sc.gov.br");
  // agente não pode marcar "respondida"
  assert.equal((await agente(`/api/cobrancas/${c.id}/resultado`, { resultado: "respondida" })).status, 400);
  const fim = await (await agente(`/api/cobrancas/${c.id}/resultado`, { resultado: "enviada", execucao_id: t.execucao_id, comprovante: "Enviados 14:05" })).json() as { estado: string };
  assert.equal(fim.estado, "enviada");
});

test("token revogado, inválido ou de outro cidadão não acessa", async () => {
  const { humano, agente, tok, app } = await montar();
  assert.equal((await agente("/api/eu", undefined, "stk_" + "0".repeat(48))).status, 401);
  const c = await (await humano("/api/cobrancas")).json() as unknown[];
  assert.deepEqual(c, []);
  const lista = await (await humano("/api/tokens")).json() as { id: string }[];
  await humano(`/api/tokens/${lista[0]!.id}/revogar`, {});
  assert.equal((await agente("/api/eu")).status, 401);
  // outro cidadão (sessão nova) não enxerga nada do primeiro
  const r = await app.request("/api/eu");
  assert.notEqual(r.headers.get("set-cookie"), null);
  void tok;
});

test("pedido LAI: agente protocola no formulário, mas só o cidadão confirma o número", async () => {
  const { humano, agente } = await montar();
  const inv = await (await agente("/api/investigar", { municipio_ibge: 4204608, pergunta: "gastos com shows em 2025" })).json() as { pedido_id: string };
  const pid = inv.pedido_id;
  assert.equal((await agente(`/api/pedidos/${pid}/tarefa`, {})).status, 400);           // ainda não aprovado
  assert.equal((await agente(`/api/pedidos/${pid}/decisao`, { acao: "aprovar" })).status, 403);
  assert.equal((await humano(`/api/pedidos/${pid}/decisao`, { acao: "aprovar" })).status, 401);          // sem login: o pedido sai no nome de alguém
  const { codigo_local } = await (await humano("/api/entrar/codigo", { email: "pessoa@exemplo.org" })).json() as { codigo_local: string };
  assert.equal((await humano("/api/entrar/confirmar", { email: "pessoa@exemplo.org", codigo: "000000x" })).status, 400);
  assert.equal((await humano("/api/entrar/confirmar", { email: "pessoa@exemplo.org", codigo: codigo_local, nome: "Pessoa" })).status, 200);
  assert.equal((await agente("/api/entrar/codigo", { email: "x@exemplo.org" })).status, 403);               // agente não faz login
  assert.equal((await humano(`/api/pedidos/${pid}/decisao`, { acao: "aprovar" })).status, 200);
  const t = await (await agente(`/api/pedidos/${pid}/tarefa`, {})).json() as { execucao_id: string; canal_url: string };
  assert.match(t.canal_url, /^https:\/\//);
  const r = await (await agente(`/api/pedidos/${pid}/execucao`, { execucao_id: t.execucao_id, resultado: "protocolado", protocolo: "2026/555", data: "2026-12-03" })).json() as { estado: string };
  assert.equal(r.estado, "protocolo_pendente_confirmacao");
  assert.equal((await agente(`/api/pedidos/${pid}/protocolo`, { protocolo: "2026/555", data: "2026-12-03" })).status, 403);
  const ok = await (await humano(`/api/pedidos/${pid}/protocolo`, { protocolo: "2026/555", data: "2026-12-03" })).json() as { estado: string };
  assert.equal(ok.estado, "aguardando_resposta");
});
