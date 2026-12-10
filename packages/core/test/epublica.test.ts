import { test } from "node:test";
import assert from "node:assert/strict";
import { mapearEmpenho, validarColeta, documentoSeguro, centavos, totaisDaResposta } from "../src/conectores/epublica.ts";

const linha = (over: any = {}) => ({
  id: "2026225001",
  empenho: { numero: 1, numeroFormatado: "1/2026", emissao: "2026-01-02", objetoResumido: "Energia elétrica", contratoFormatado: "-", licitacaoFormatada: "-" },
  despesa: { naturezaDespesa: { detalhamento: { codigo: "3.3.90.39.43", denominacao: "Outros Serviços de Terceiros - PJ" } } },
  unidadeOrcamentaria: { unidadeGestora: { denominacao: "Câmara Municipal de Florianópolis" } },
  fornecedor: { nome: "CELESC DISTRIBUICAO S.A", pessoa: { cpfCnpj: "08.336.783/0001-90" } },
  valorEmpenhado: 370000, valorEmpenhadoLiquido: 360000, valorLiquidado: 248087.81, valorPago: 243402.62, valorSaldoAPagar: 0,
  ...over,
});

test("e-Pública: mapeia pago, empenhado líquido de anulação e campos '-' viram NULL", () => {
  const m = mapearEmpenho(linha(), 2026);
  assert.equal(m.valor_pago, 24340262);
  assert.equal(m.valor_empenhado, 36000000);
  assert.equal(m.numero_contrato, null);
  assert.equal(m.elemento, "3.3.90.39.43 Outros Serviços de Terceiros - PJ");
  assert.equal(m.ano, 2026);
  assert.equal(centavos(0.1 + 0.2), 30);
});

test("e-Pública: CPF de pessoa física é mascarado (doc e nome); CNPJ fica", () => {
  assert.equal(documentoSeguro("123.456.789-09"), "***.456.789-**");
  assert.equal(documentoSeguro("08.336.783/0001-90"), "08.336.783/0001-90");
  const m = mapearEmpenho(linha({ fornecedor: { nome: "FULANO 12345678909", pessoa: { cpfCnpj: "12345678909" } } }), 2026);
  assert.ok(!/\d{11}/.test(m.credor_nome!));
  assert.equal(m.credor_doc, "***.456.789-**");
});

test("e-Pública: coleta só é publicada se contagem e totais batem ao centavo", () => {
  const ls = [mapearEmpenho(linha(), 2026)];
  const t = totaisDaResposta({ totais: { "portal.despesa.title.totalizador.pago": 243402.62, "portal.despesa.title.totalizador.empenhado": 360000, "portal.despesa.title.totalizador.liquidado": 248087.81 } });
  assert.equal(validarColeta(ls, 1, t).completo, true);
  assert.equal(validarColeta(ls, 2, t).completo, false);
  const v = validarColeta(ls, 1, { ...t!, pago: t!.pago + 1 });
  assert.equal(v.completo, false);
  assert.match(v.divergencias.join(), /pago/);
});
