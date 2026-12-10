import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { agruparRegistros, buscarRegistros, mapearRegistro, pontosFolha, sqlRegistros, sobreOsDados } from "../src/index.ts";
import { bancoTeste } from "./ajuda.ts";

// Dados FICTÍCIOS.
test("mapeamento nunca guarda CPF nem matrícula; CNPJ fica", () => {
  const f = mapearRegistro("folha", { _id: "1", nomeServidor: "FULANO DE TAL", cpfServidor: "123.456.789-09", matriculaServidor: "999",
    competencia: "03/2025", cargoAtual: "PROFESSOR", valorRemuneracaoBruta: 4000.5, valorRemuneracaoLiquida: 3500, dataAdmissao: "2020-01-01" });
  assert.equal(f.data, "2025-03"); assert.equal(f.ano, 2025); assert.equal(f.valor, 400050); assert.equal(f.valor2, 350000);
  assert.ok(!JSON.stringify(f).includes("123.456") && !JSON.stringify(f).includes("999"));
  const c = mapearRegistro("contratos", { _id: "2", nomeContratado: "ALFA LTDA", cnpjCpfContratado: "12.345.678/0001-90", objeto: "Show", valorFinal: 100, ano: 2025,
    emailContato: "x@y.z", "socios.cnpjCpf": "12345678909" });
  assert.ok(c.extra?.includes("12.345.678/0001-90"));
  assert.ok(!c.extra?.includes("x@y.z") && !c.extra?.includes("12345678909"));
  const d = mapearRegistro("diarias", { _id: "3", credor: "CICLANO", finalidade: "Viagem a Florianópolis", valorTotal: 90, ano: 2023, periodoDiarias: "01-06-2023 a 01-06-2023" });
  assert.equal(d.data, "2023-06-01");
});

test("busca, agrupa e aponta pontos da folha só em cargas publicadas", async () => {
  const { db, banco } = bancoTeste();
  const carga = (id: string, conj: string, pub: number) => db.exec(`INSERT INTO cargas (id, municipio_ibge, conjunto, recorte, origem, linhas, completa, publicada, concluida_em)
    VALUES ('${id}', 4204608, '${conj}', 'x', 'betha:t:${conj}', 1, 1, ${pub}, '2026-12-10')`);
  carga("f1", "folha", 1); carga("f0", "folha", 0); carga("c1", "contratos", 1);
  const folha = [
    { fonte_id: "a", entidade: "PREFEITURA", ano: 2025, data: "2025-03", pessoa: "PREFEITO FICTICIO", cargo: "PREFEITO MUNICIPAL", descricao: "GABINETE", situacao: "Trabalhando", numero: null, valor: 2000000, valor2: 1500000, extra: null },
    { fonte_id: "b", entidade: "PREFEITURA", ano: 2025, data: "2025-03", pessoa: "MEDICA FICTICIA", cargo: "MEDICO", descricao: "SAUDE", situacao: "Trabalhando", numero: null, valor: 3000000, valor2: 2000000, extra: null },
    { fonte_id: "c", entidade: "PREFEITURA", ano: 2025, data: "2025-03", pessoa: "PROF FICTICIO", cargo: "PROFESSOR", descricao: "EDUCACAO", situacao: "Trabalhando", numero: null, valor: 500000, valor2: 400000, extra: null },
  ];
  for (const s of sqlRegistros("f1", 4204608, "folha", folha)) db.exec(s);
  for (const s of sqlRegistros("f0", 4204608, "folha", [{ ...folha[2]!, pessoa: "NAO PUBLICADO" }])) db.exec(s);
  for (const s of sqlRegistros("c1", 4204608, "contratos", [{ fonte_id: "k", entidade: "PREFEITURA", ano: 2025, data: "2025-02-01", pessoa: "ALFA EVENTOS LTDA",
    cargo: "Compras e Serviços", descricao: "Contratação de show musical", situacao: "EXECUCAO", numero: "1/2025", valor: 5000000, valor2: 5000000, extra: null }])) db.exec(s);
  db.exec("INSERT INTO registros_fts(registros_fts) VALUES('rebuild')");

  const b = await buscarRegistros(banco, { municipio_ibge: 4204608, conjunto: "folha" });
  assert.equal(b.total.registros, 3);
  assert.ok(!b.linhas.some((l) => l.pessoa === "NAO PUBLICADO"));
  const s = await buscarRegistros(banco, { municipio_ibge: 4204608, conjunto: "contratos", palavras: ["show"] });
  assert.equal(s.total.valor, 5000000);
  const g = await agruparRegistros(banco, { municipio_ibge: 4204608, conjunto: "folha", por: "cargo" });
  assert.equal(g.linhas[0]!.grupo, "MEDICO");
  const p: any = await pontosFolha(banco, 4204608);
  assert.equal(p.competencia, "2025-03");
  assert.deepEqual(p.acima_do_prefeito.map((x: any) => x.pessoa), ["MEDICA FICTICIA"]);
  const sobre = await sobreOsDados(banco, 4204608, banco);
  assert.deepEqual(sobre.outros_conjuntos.map((o) => o.conjunto), ["contratos", "folha"]);
  await assert.rejects(buscarRegistros(banco, { municipio_ibge: 4204608, conjunto: "x" as never }));
  void DatabaseSync;
});
