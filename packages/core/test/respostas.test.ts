import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste, semearFicticio } from "./ajuda.ts";
import {
  investigarGastos, decidirRascunho, registrarProtocolo, registrarResposta, corrigirItem, redigirRecurso, proporAcervo,
  revisarAcervo, listarAcervo, analisarResposta, sanearParaPublicacao, TransicaoInvalida, AcessoNegado, obterPedido,
} from "../src/index.ts";

async function pedidoAprovado() {
  const { db, banco } = bancoTeste();
  semearFicticio(db);
  const r = await investigarGastos(banco, { usuario_id: "u_alice", pergunta: "shows 2025", filtro: { municipio_ibge: 4204608, palavras: ["show", "banda"], anos: [2025] } });
  return { banco, id: r.pedido_id! };
}

test("fluxo 3: aprovar → protocolo do cidadão → resposta → análise → recurso → Acervo revisado", async () => {
  const { banco, id } = await pedidoAprovado();
  await assert.rejects(registrarResposta(banco, "u_alice", id, "x".repeat(50), "2026-12-01"), TransicaoInvalida); // sem protocolo
  await assert.rejects(registrarProtocolo(banco, "u_alice", id, "123", "2026-11-14"), TransicaoInvalida); // ainda rascunho
  await decidirRascunho(banco, "u_alice", id, "aprovar");
  const p = await registrarProtocolo(banco, "u_alice", id, "2026/000123", "2026-11-14") as any;
  assert.equal(p.estado, "aguardando_resposta");
  assert.equal(p.prazo_em, "2026-12-04");
  const n = p.itens.length;
  assert.ok(n >= 2);
  const resposta = "Prezado(a),\n1) Segue em anexo a cópia do contrato nº 45/2025. Contato: joao.silva@exemplo.com, (48) 99999-1234, CPF 123.456.789-09.\n" +
    "2) Informação sigilosa, indeferido nos termos do art. 13.\n";
  const r = await registrarResposta(banco, "u_alice", id, resposta, "2026-12-01");
  assert.equal(r.analise.itens[0]!.avaliacao, "atendido");
  assert.equal(r.analise.itens[1]!.avaliacao, "indeferido");
  assert.equal((r.pedido as any).estado, "respondido_parcialmente");
  // cidadão corrige
  const item2 = (r.pedido as any).itens[1].id;
  await corrigirItem(banco, "u_alice", id, item2, "nao_atendido");
  const rec = await redigirRecurso(banco, "u_alice", id);
  assert.match(rec.texto, /art\. 15 da Lei nº 12\.527\/2011/);
  assert.match(rec.texto, /1\.617\/2026/);
  assert.ok(rec.itens_pendentes >= 1);
  // IDOR: outro usuário não vê nem altera
  await assert.rejects(obterPedido(banco, "u_bob", id), AcessoNegado);
  await assert.rejects(registrarResposta(banco, "u_bob", id, resposta, "2026-12-01"), AcessoNegado);
  // Acervo: saneado e invisível até revisão
  const a = await proporAcervo(banco, "u_alice", id);
  assert.ok(!a.previa.resposta.includes("joao.silva@exemplo.com"));
  assert.ok(!a.previa.resposta.includes("99999-1234"));
  assert.ok(!a.previa.resposta.includes("123.456.789-09"));
  assert.ok(a.previa.resposta.includes("contrato nº 45/2025"));
  assert.equal((await listarAcervo(banco)).length, 0);
  await revisarAcervo(banco, "u_admin", a.id, "publicar");
  const pub = await listarAcervo(banco, 4204608) as any[];
  assert.equal(pub.length, 1);
  assert.ok(!JSON.stringify(pub).includes("joao.silva"));
  await assert.rejects(proporAcervo(banco, "u_alice", id), TransicaoInvalida);
});

test("análise: resposta sem marcadores usa semelhança; vazio = não atendido", () => {
  const r = analisarResposta(["Cópia dos contratos de shows artísticos de 2025", "Notas fiscais dos pagamentos"],
    "Informamos que os contratos de shows artísticos de 2025 estão disponíveis em https://exemplo.gov.br/contratos.");
  assert.equal(r.itens[0]!.avaliacao, "atendido");
  assert.equal(r.itens[1]!.avaliacao, "nao_atendido");
  assert.equal(r.geral, "respondido_parcialmente");
});

test("PublicationGateway mantém CNPJ e números de processo, remove dados de pessoa física", () => {
  const s = sanearParaPublicacao("Empresa 08.336.783/0001-90, empenho 2026225001, processo 1234/2025. Agência: 1234-5 conta: 98765-4. RG 1.234.567");
  assert.ok(s.texto.includes("08.336.783/0001-90"));
  assert.ok(s.texto.includes("2026225001"));
  assert.ok(s.texto.includes("1234/2025"));
  assert.ok(!s.texto.includes("98765-4"));
  assert.ok(!s.texto.includes("1.234.567"));
  assert.ok(s.remocoes.banco! >= 1);
});

test("plano Free: fluxos principais ficam abaixo de 50 consultas ao D1 por requisição", async () => {
  const { db, banco: base } = bancoTeste();
  semearFicticio(db);
  let n = 0;
  const banco = { todos: (s: string, p?: unknown[]) => { n++; return base.todos(s, p); }, executar: (s: string, p?: unknown[]) => { n++; return base.executar(s, p); } } as typeof base;
  const r = await investigarGastos(banco, { usuario_id: "u_a", pergunta: "shows 2025", filtro: { municipio_ibge: 4204608, palavras: ["show", "banda"], anos: [2025, 2019] } });
  assert.ok(n < 45, `investigarGastos usou ${n} consultas`);
  n = 0; await decidirRascunho(banco, "u_a", r.pedido_id!, "aprovar"); assert.ok(n < 45, `aprovar: ${n}`);
  n = 0; await registrarProtocolo(banco, "u_a", r.pedido_id!, "1", "2026-11-01"); assert.ok(n < 45, `protocolo: ${n}`);
  n = 0; await registrarResposta(banco, "u_a", r.pedido_id!, "1) segue em anexo.\n2) indeferido.", "2026-11-20"); assert.ok(n < 45, `resposta: ${n}`);
});

test("análise reconhece itens por letra (a), b)) como no rascunho do Sentinela", () => {
  const r = analisarResposta(["contratos", "notas fiscais"], "a) Segue em anexo.\nb) Não dispomos dessa informação.");
  assert.equal(r.itens[0]!.avaliacao, "atendido");
  assert.equal(r.itens[1]!.avaliacao, "indeferido");
});
