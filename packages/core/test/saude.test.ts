import { test } from "node:test";
import assert from "node:assert/strict";
import { bancoTeste } from "./ajuda.ts";
import { CONTRATOS, conferirContrato, proporReparo, registrarVerificacao, decidirReparo, mapaAprovado, mapearEmpenho } from "../src/index.ts";

const linhaOk = () => ({
  id: "2026225001",
  empenho: { emissao: "2026-01-02", objetoResumido: "Energia", numeroFormatado: "1/2026" },
  unidadeOrcamentaria: { unidadeGestora: { denominacao: "Câmara Municipal de Florianópolis" } },
  fornecedor: { nome: "CELESC", pessoa: { cpfCnpj: "08.336.783/0001-90" } },
  valorPago: 100.5, valorEmpenhadoLiquido: 200, valorLiquidado: 150,
});
// A fonte renomeou valorPago → valorPagoTotal (deriva simulada)
const linhaDeriva = () => { const l: any = linhaOk(); l.valorPagoTotal = l.valorPago; delete l.valorPago; return l; };

test("contrato: amostra atual passa; campo renomeado é detectado", () => {
  assert.equal(conferirContrato(CONTRATOS.epublica!, [linhaOk()]).ok, true);
  const r = conferirContrato(CONTRATOS.epublica!, [linhaDeriva()]);
  assert.deepEqual(r.ausentes, ["valorPago"]);
});

test("Engenheiro propõe mapa declarativo e valida contra a amostra", () => {
  const p = proporReparo(CONTRATOS.epublica!, [linhaDeriva(), linhaDeriva()]);
  assert.deepEqual(p.mapa, { valorPago: "valorPagoTotal" });
  assert.equal(p.resolve, true);
  // sem substituto parecido: não inventa
  const l: any = linhaOk(); delete l.valorPago;
  assert.equal(proporReparo(CONTRATOS.epublica!, [l]).resolve, false);
});

test("fluxo 4: deriva → conector degradado → reparo aprovado → mapeamento correto → rollback", async () => {
  const { banco } = bancoTeste();
  const v = await registrarVerificacao(banco, "epublica", "florianopolis:1018", [linhaDeriva()]);
  assert.equal(v.estado, "deriva");
  const [c1] = await banco.todos<{ estado: string }>("SELECT estado FROM conectores WHERE id = 'epublica'");
  assert.equal(c1!.estado, "degradado");
  assert.ok(v.reparo);
  await decidirReparo(banco, v.reparo!.id, "aprovar", "usuario:admin");
  const mapa = await mapaAprovado(banco, "epublica");
  assert.equal(mapearEmpenho(linhaDeriva(), 2026, mapa).valor_pago, 10050);
  const v2 = await registrarVerificacao(banco, "epublica", "florianopolis:1018", [linhaDeriva()]);
  assert.equal(v2.estado, "ok");
  await decidirReparo(banco, v.reparo!.id, "reverter", "usuario:admin");
  assert.deepEqual(await mapaAprovado(banco, "epublica"), {});
  await assert.rejects(decidirReparo(banco, v.reparo!.id, "aprovar", "usuario:admin"));
  const f = await registrarVerificacao(banco, "epublica", "florianopolis:1018", new Error("HTTP 503"));
  assert.equal(f.estado, "falha");
});

test("contrato lê registros achatados (formato Betha) e reparo grava no mesmo formato", () => {
  const b = { _id: "26:1", dataEmpenho: "2026-01-02", numeroEmpenho: 1, historicoEmpenho: "x", "credor.nomeCredor": "ACME",
    valorPagoEmpenho: 1, valorEmpenho: 2, valorLiquidadoEmpenho: 1 };
  assert.equal(conferirContrato(CONTRATOS.betha!, [b]).ok, true);
  const d: any = { ...b, "credor.nomeDoCredor": "ACME" }; delete d["credor.nomeCredor"];
  const p = proporReparo(CONTRATOS.betha!, [d]);
  assert.deepEqual(p.mapa, { "credor.nomeCredor": "credor.nomeDoCredor" });
  assert.equal(p.resolve, true);
});
