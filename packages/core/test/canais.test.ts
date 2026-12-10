import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste, semearFicticio } from "./ajuda.ts";
import {
  investigarGastos, proporContato, prepararCobranca, editarCobranca, aprovarCobranca, pegarTarefa, registrarResultado, definirCanais,
  CobrancaInvalida, ContatoInvalido, decidirRascunho, pegarTarefaProtocolo, informarExecucaoProtocolo, registrarProtocolo,
  protocoloNaoRegistrado, TransicaoInvalida, obterPedido, linkManual, perfilRede,
} from "../src/index.ts";

const PAGINA = `<p>Ouvidoria: (48) 3431-0000 · WhatsApp (48) 99999-1234 · ouvidoria@criciuma.sc.gov.br</p>
  <a href="https://www.instagram.com/prefeituradecriciuma/">Instagram</a> <a href="https://ouvidoria.criciuma.sc.gov.br/manifestacao">Fale conosco</a>`;
const buscar = async () => PAGINA;
const F = "https://www.criciuma.sc.gov.br/ouvidoria";

async function cenario() {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const inv = await investigarGastos(banco, { usuario_id: "u_alice", pergunta: "shows 2025", filtro: { municipio_ibge: 4204608, palavras: ["show", "banda"], anos: [2025] } });
  const c = (tipo: "email" | "whatsapp" | "rede_social" | "formulario" | "telefone", valor: string) =>
    proporContato(banco, "u_alice", { orgao_id: "4204608:prefeitura", cargo: "ouvidoria", tipo, valor, fonte_url: F }, buscar);
  return { db, banco, inv, c };
}

test("canais: WhatsApp, perfil oficial e formulário verificados na página; rede só com perfil", async () => {
  const { c } = await cenario();
  assert.equal((await c("whatsapp", "+55 48 99999-1234")).estado, "verificado");
  assert.equal((await c("rede_social", "https://instagram.com/prefeituradecriciuma")).estado, "verificado");
  assert.equal((await c("formulario", "https://ouvidoria.criciuma.sc.gov.br/manifestacao")).estado, "verificado");
  assert.equal((await c("rede_social", "https://instagram.com/outroperfil")).estado, "proposto");
  await assert.rejects(c("rede_social", "https://tiktok.com/@x"), ContatoInvalido);
  assert.equal(perfilRede("https://www.instagram.com/"), false);
});

test("cobrança por vários canais: aprovação única, um envio por canal, telefone é manual", async () => {
  const { banco, inv, c } = await cenario();
  const email = await c("email", "ouvidoria@criciuma.sc.gov.br");
  const zap = await c("whatsapp", "(48) 99999-1234");
  const tel = await c("telefone", "(48) 3431-0000");
  const cob = await prepararCobranca(banco, "u_alice", "agente:x", {
    orgao_id: "4204608:prefeitura", cargo: "ouvidoria", motivo: "esclarecimento_gasto", investigacao_id: inv.investigacao_id, contato_ids: [email.id, zap.id, tel.id],
  });
  assert.equal(cob.envios.length, 3);
  assert.match(cob.texto_curto, /^Olá\. Sou \[seu nome\]/);
  assert.ok(cob.texto_curto.length < 600);
  // texto longo assinado, curto não: recusa
  await editarCobranca(banco, "u_alice", cob.id, cob.assunto, cob.texto.replace("[seu nome]", "Alice"));
  await assert.rejects(aprovarCobranca(banco, "u_alice", cob.id), /mensagem curta/);
  await editarCobranca(banco, "u_alice", cob.id, cob.assunto, cob.texto.replace("[seu nome]", "Alice"), null, cob.texto_curto.replace("[seu nome]", "Alice"));
  const ap = await aprovarCobranca(banco, "u_alice", cob.id);
  assert.match(ap.eventos.at(-1).nota, /WhatsApp oficial/);

  const t1 = await pegarTarefa(banco, "u_alice", cob.id, "agente:chrome");
  assert.equal(t1.canal, "email");
  assert.equal(t1.outros_canais_pendentes, 1); // whatsapp (telefone fica de fora)
  assert.equal((await pegarTarefa(banco, "u_alice", cob.id, "agente:chrome")).execucao_id, t1.execucao_id); // idempotente
  await registrarResultado(banco, "u_alice", cob.id, "agente:chrome", { resultado: "enviada", execucao_id: t1.execucao_id, comprovante: "Enviados 10:01", humano: false });
  const t2 = await pegarTarefa(banco, "u_alice", cob.id, "agente:chrome");
  assert.equal(t2.canal, "whatsapp");
  assert.equal(t2.abrir_url, "https://web.whatsapp.com/send?phone=5548999991234");
  assert.match(t2.corpo, /^Olá\. Sou Alice/);
  assert.ok(t2.passos.some((p) => /QR code/.test(p)));
  await registrarResultado(banco, "u_alice", cob.id, "agente:chrome", { resultado: "envio_incerto", execucao_id: t2.execucao_id, humano: false });
  await assert.rejects(pegarTarefa(banco, "u_alice", cob.id, "agente:chrome"), /Não há envio pendente/);
  const envTel = cob.envios.find((e: { tipo: string }) => e.tipo === "telefone")!;
  await assert.rejects(pegarTarefa(banco, "u_alice", cob.id, "agente:chrome", envTel.id), /manual/);
  let atual = await registrarResultado(banco, "u_alice", cob.id, "usuario:u_alice", { resultado: "enviada", envio_id: cob.envios.find((e: { tipo: string }) => e.tipo === "whatsapp")!.id, comprovante: "conferi no celular", humano: true });
  assert.equal(atual.estado, "enviada");
  atual = await registrarResultado(banco, "u_alice", cob.id, "usuario:u_alice", { resultado: "enviada", envio_id: envTel.id, comprovante: "liguei 14h", humano: true });
  assert.deepEqual(atual.envios.map((e: { estado: string }) => e.estado), ["enviada", "enviada", "enviada"]);
  // canais não mudam depois de enviar
  await assert.rejects(definirCanais(banco, "u_alice", cob.id, "u", [email.id]), CobrancaInvalida);
  assert.match(linkManual("whatsapp", "(48) 99999-1234", "a", "longo", "curto")!, /^https:\/\/wa\.me\/5548999991234\?text=curto$/);
});

test("protocolo LAI pelo agente: só depois de aprovado; número só vale com confirmação do cidadão", async () => {
  const { banco, inv } = await cenario();
  const pid = inv.pedido_id!;
  await assert.rejects(pegarTarefaProtocolo(banco, "u_alice", pid, "agente:chrome"), /não foi aprovado/);
  await decidirRascunho(banco, "u_alice", pid, "aprovar");
  const t = await pegarTarefaProtocolo(banco, "u_alice", pid, "agente:chrome");
  assert.match(t.canal_url, /criciuma\.sc\.gov\.br/);
  assert.ok(t.regras.some((r) => /captcha/.test(r)));
  assert.equal((await pegarTarefaProtocolo(banco, "u_alice", pid, "agente:chrome")).execucao_id, t.execucao_id);
  await assert.rejects(informarExecucaoProtocolo(banco, "u_alice", pid, "agente:chrome", { execucao_id: "exe_x", resultado: "protocolado", protocolo: "1", data: "2026-12-03" }), TransicaoInvalida);
  // precisa do cidadão (login gov.br) e depois retoma com o mesmo execucao_id
  await informarExecucaoProtocolo(banco, "u_alice", pid, "agente:chrome", { execucao_id: t.execucao_id, resultado: "intervencao", observacao: "login gov.br" });
  assert.equal(((await obterPedido(banco, "u_alice", pid)) as Record<string, unknown>).estado, "aguardando_intervencao_humana");
  assert.equal((await pegarTarefaProtocolo(banco, "u_alice", pid, "agente:chrome")).execucao_id, t.execucao_id);
  await informarExecucaoProtocolo(banco, "u_alice", pid, "agente:chrome", { execucao_id: t.execucao_id, resultado: "protocolado", protocolo: "2026/1234", data: "2026-12-03" });
  const pend = await obterPedido(banco, "u_alice", pid) as Record<string, unknown>;
  assert.equal(pend.estado, "protocolo_pendente_confirmacao");
  assert.equal(pend.protocolo, null);
  assert.equal(pend.protocolo_informado, "2026/1234");
  await assert.rejects(pegarTarefaProtocolo(banco, "u_alice", pid, "agente:chrome"), /não há o que protocolar/);
  const ok = await registrarProtocolo(banco, "u_alice", pid, "2026/1234", "2026-12-03") as Record<string, unknown>;
  assert.equal(ok.estado, "aguardando_resposta");
});

test("protocolo incerto: o cidadão diz que não foi; nova execução recebe outro execucao_id", async () => {
  const { banco, inv } = await cenario();
  const pid = inv.pedido_id!;
  await decidirRascunho(banco, "u_alice", pid, "aprovar");
  const t = await pegarTarefaProtocolo(banco, "u_alice", pid, "agente:a");
  await informarExecucaoProtocolo(banco, "u_alice", pid, "agente:a", { execucao_id: t.execucao_id, resultado: "incerto", observacao: "tela travou" });
  await protocoloNaoRegistrado(banco, "u_alice", pid);
  const t2 = await pegarTarefaProtocolo(banco, "u_alice", pid, "agente:a");
  assert.notEqual(t2.execucao_id, t.execucao_id);
});

test("formulário terceirizado só vale se o site oficial apontar para ele", async () => {
  const { c } = await cenario();
  const pag = async () => `<a href="https://criciuma.webbrain.app.br/sites/156Brain/">Ouvidoria</a>`;
  const { banco } = await cenario();
  const ok = await proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "ouvidoria", tipo: "formulario", valor: "https://criciuma.webbrain.app.br/sites/156Brain/", fonte_url: F }, pag);
  assert.equal(ok.estado, "verificado");
  const nao = await proporContato(banco, "u", { orgao_id: "4204608:prefeitura", cargo: "ouvidoria", tipo: "formulario", valor: "https://golpe.example.com/ouvidoria", fonte_url: F }, pag);
  assert.equal(nao.estado, "proposto");
  void c;
});
