#!/usr/bin/env node
/**
 * Lista as consultas de um portal Betha e aponta as que parecem ser a lista de empenhos.
 *
 *   node scripts/descobrir-betha.ts --portal "9W-1qcRgfIHLV6eWLQzpCQ=="
 *
 * O hash do portal é o pedaço depois de "#/" no endereço transparencia.betha.cloud/#/<hash>/... da sua prefeitura.
 * Acesso anônimo, igual ao de qualquer visitante. Poucas chamadas, com pausa.
 */
import { parseArgs } from "node:util";
import { ClienteBetha } from "../packages/core/src/conectores/betha.ts";

const { values: a } = parseArgs({ options: { portal: { type: "string" }, todas: { type: "boolean", default: false } } });
if (!a.portal) { console.error('uso: node scripts/descobrir-betha.ts --portal "<hash>" [--todas]'); process.exit(1); }
const cli = new ClienteBetha(a.portal, 400);
const cat = await cli.catalogo();
const candidatas = cat.filter((c) => (/^execução detalhada de despesas$/i.test(c.titulo.trim()) || /empenh/i.test(c.titulo)) && !/cronol|a pagar|restos/i.test(c.titulo));
console.log(`${cat.length} consultas no portal. Prováveis listas de empenhos (em geral "Execução Detalhada de Despesas"):`);
for (const c of candidatas) {
  const campos = (await cli.campos(c.id)).map((x) => x.key);
  const ok = ["credor", "valorPago", "anoExercicio"].filter((k) => campos.some((f) => f.toLowerCase().includes(k.toLowerCase())));
  console.log(`  ${c.id}\t${c.titulo}  [${c.caminho}]  campos-chave: ${ok.join(", ") || "nenhum"}`);
}
if (a.todas || !candidatas.length) for (const c of cat) console.log(`  ${c.id}\t${c.titulo}  [${c.caminho}]`);
console.log("\nUse o número da consulta que tiver credor, valorPago e anoExercicio em:\n  node scripts/coleta-betha.ts --portal \"" + a.portal + "\" --ibge <código IBGE> --consulta <nº> --anos 2025,2026");
