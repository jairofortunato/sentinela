import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste, semearFicticio } from "./ajuda.ts";
import {
  investigarGastos, decidirRascunho, registrarProtocolo, proporContato, prepararCobranca, editarCobranca, aprovarCobranca,
  pegarTarefa, registrarResultado, CobrancaInvalida, ContatoInvalido, AcessoNegado, emailInstitucional, criarTokenAgente,
  resolverTokenAgente, revogarToken, textoAdequado, obterCobranca,
} from "../src/index.ts";

const paginaOficial = async () => "<p>Gabinete do Prefeito: gabinete [at] criciuma.sc.gov.br</p>";

async function cenario() {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const inv = await investigarGastos(banco, { usuario_id: "u_alice", pergunta: "shows 2025", filtro: { municipio_ibge: 4204608, palavras: ["show", "banda"], anos: [2025] } });
  return { banco, inv };
}

test("contatos: só domínio oficial; verificado quando aparece na página oficial", async () => {
  const { banco } = await cenario();
  assert.equal(emailInstitucional("gabinete@criciuma.sc.gov.br"), true);
  assert.equal(emailInstitucional("prefeito@gmail.com"), false);
  await assert.rejects(proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "prefeito", tipo: "email", valor: "prefeito@gmail.com", fonte_url: "https://www.criciuma.sc.gov.br" }, paginaOficial), ContatoInvalido);
  await assert.rejects(proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "prefeito", tipo: "email", valor: "gabinete@criciuma.sc.gov.br", fonte_url: "https://blog.qualquer.com" }, paginaOficial), ContatoInvalido);
  const ok = await proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "gabinete", tipo: "email", valor: "gabinete@criciuma.sc.gov.br", fonte_url: "https://www.criciuma.sc.gov.br/contato" }, paginaOficial);
  assert.equal(ok.estado, "verificado");
  const nao = await proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "ouvidoria", tipo: "email", valor: "ouvidoria@criciuma.sc.gov.br", fonte_url: "https://www.criciuma.sc.gov.br/contato" }, paginaOficial);
  assert.equal(nao.estado, "proposto");
});

test("cobrança de esclarecimento: texto com fatos e fonte, aprovação humana, tarefa idempotente, resultado", async () => {
  const { banco, inv } = await cenario();
  const ct = await proporContato(banco, "u_alice", { orgao_id: "4204608:prefeitura", cargo: "gabinete", tipo: "email", valor: "gabinete@criciuma.sc.gov.br", fonte_url: "https://www.criciuma.sc.gov.br/contato" }, paginaOficial);
  const c = await prepararCobranca(banco, "u_alice", "agente:teste", { orgao_id: "4204608:prefeitura", cargo: "gabinete", motivo: "esclarecimento_gasto", investigacao_id: inv.investigacao_id, contato_id: ct.id });
  assert.equal(c.estado, "rascunho");
  assert.match(c.texto, /Não se trata de acusação/);
  assert.match(c.texto, /R\$ 65\.000,00/);
  assert.ok(c.fundamentos.length >= 1);
  // tarefa antes de aprovar: recusada
  await assert.rejects(pegarTarefa(banco, "u_alice", c.id, "agente:x"), CobrancaInvalida);
  // aprovar sem assinar: recusado
  await assert.rejects(aprovarCobranca(banco, "u_alice", c.id), /seu nome/);
  await assert.rejects(editarCobranca(banco, "u_alice", c.id, c.assunto, c.texto + "\nseu bando de ladrões"), CobrancaInvalida);
  await editarCobranca(banco, "u_alice", c.id, c.assunto, c.texto.replace("[seu nome]", "Alice Cidadã"));
  await aprovarCobranca(banco, "u_alice", c.id);
  const t1 = await pegarTarefa(banco, "u_alice", c.id, "agente:chrome");
  const t2 = await pegarTarefa(banco, "u_alice", c.id, "agente:chrome");
  assert.equal(t1.execucao_id, t2.execucao_id);
  assert.equal(t1.destino, "gabinete@criciuma.sc.gov.br");
  assert.ok(t1.regras.some((r) => r.includes("nunca reenvie")));
  await assert.rejects(registrarResultado(banco, "u_alice", c.id, "agente:chrome", { resultado: "enviada", execucao_id: "exe_errado", humano: false }), CobrancaInvalida);
  const fim = await registrarResultado(banco, "u_alice", c.id, "agente:chrome", { resultado: "enviada", execucao_id: t1.execucao_id, comprovante: "Enviados 10:42", humano: false });
  assert.equal(fim.estado, "enviada");
  await assert.rejects(pegarTarefa(banco, "u_alice", c.id, "agente:chrome"), CobrancaInvalida); // nunca envia duas vezes
  // IDOR
  await assert.rejects(obterCobranca(banco, "u_bob", c.id), AcessoNegado);
  await assert.rejects(prepararCobranca(banco, "u_bob", "u", { orgao_id: "4204608:prefeitura", cargo: "gabinete", motivo: "esclarecimento_gasto", investigacao_id: inv.investigacao_id }), AcessoNegado);
  // repetição da mesma cobrança em 7 dias: bloqueada
  await assert.rejects(prepararCobranca(banco, "u_alice", "u", { orgao_id: "4204608:prefeitura", cargo: "gabinete", motivo: "esclarecimento_gasto", investigacao_id: inv.investigacao_id }), /últimos 7 dias/);
});

test("envio incerto: só o humano decide", async () => {
  const { banco, inv } = await cenario();
  const ct = await proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "gabinete", tipo: "email", valor: "gabinete@criciuma.sc.gov.br", fonte_url: "https://www.criciuma.sc.gov.br/c" }, paginaOficial);
  const c = await prepararCobranca(banco, "u_alice", "u", { orgao_id: "4204608:prefeitura", cargo: "gabinete", motivo: "transparencia_ativa", investigacao_id: inv.investigacao_id, contato_id: ct.id });
  await editarCobranca(banco, "u_alice", c.id, c.assunto, c.texto.replace("[seu nome]", "Alice"));
  await aprovarCobranca(banco, "u_alice", c.id);
  const t = await pegarTarefa(banco, "u_alice", c.id, "agente:x");
  await registrarResultado(banco, "u_alice", c.id, "agente:x", { resultado: "envio_incerto", execucao_id: t.execucao_id, humano: false });
  await assert.rejects(registrarResultado(banco, "u_alice", c.id, "agente:x", { resultado: "enviada", execucao_id: t.execucao_id, humano: false }), /só o cidadão/);
  const r = await registrarResultado(banco, "u_alice", c.id, "usuario:u_alice", { resultado: "enviada", comprovante: "conferi em Enviados", humano: true });
  assert.equal(r.estado, "enviada");
});

test("cobrança de LAI sem resposta só depois do prazo vencido", async () => {
  const { banco, inv } = await cenario();
  await decidirRascunho(banco, "u_alice", inv.pedido_id!, "aprovar");
  await registrarProtocolo(banco, "u_alice", inv.pedido_id!, "2026/77", "2026-10-01");
  const c = await prepararCobranca(banco, "u_alice", "u", { orgao_id: "4204608:prefeitura", cargo: "ouvidoria", motivo: "lai_sem_resposta", pedido_id: inv.pedido_id! });
  assert.match(c.texto, /2026\/77/);
  assert.match(c.texto, /art\. 32, I/);
  assert.equal(textoAdequado("Prezados, solicito resposta."), null);
});

test("token de agente: resolve dono, só hash guardado, revogável", async () => {
  const { banco } = bancoTeste();
  const t = await criarTokenAgente(banco, "u_alice", "Claude in Chrome");
  const r = await resolverTokenAgente(banco, t.token);
  assert.equal(r!.usuario, "u_alice");
  assert.ok(!r!.escopos.includes("aprovar" as never));
  const [linha] = await banco.todos<{ hash: string }>("SELECT hash FROM tokens_agente");
  assert.notEqual(linha!.hash, t.token);
  await revogarToken(banco, "u_alice", t.id);
  assert.equal(await resolverTokenAgente(banco, t.token), null);
});
