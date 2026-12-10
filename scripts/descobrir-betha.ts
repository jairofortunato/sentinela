#!/usr/bin/env node
/**
 * Lista as consultas de um portal Betha e sugere quais usar para cada conjunto de dados.
 *
 *   node scripts/descobrir-betha.ts --portal "9W-1qcRgfIHLV6eWLQzpCQ=="
 *   node scripts/descobrir-betha.ts --cidade "Tubarão"        (procura em scripts/portais-betha-sc.json)
 *
 * O hash do portal é o pedaço depois de "#/" no endereço transparencia.betha.cloud/#/<hash>/...
 * Prefeitura, Câmara, previdência e consórcios costumam ter portais separados.
 * Acesso anônimo, igual ao de qualquer visitante. Poucas chamadas, com pausa.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ClienteBetha } from "../packages/core/src/conectores/betha.ts";

const { values: a } = parseArgs({ options: { portal: { type: "string" }, cidade: { type: "string" }, todas: { type: "boolean", default: false } } });
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
if (a.cidade) {
  const lista = JSON.parse(readFileSync(join(import.meta.dirname, "portais-betha-sc.json"), "utf8")).portais as { municipio: string; ibge: number; nome: string; portal: string }[];
  const achados = lista.filter((p) => sem(p.municipio ?? "") === sem(a.cidade!));
  if (!achados.length) { console.log("Nenhum portal Betha de SC com esse município. Confira a grafia ou o site oficial da prefeitura."); process.exit(1); }
  for (const p of achados) console.log(`${p.ibge}\t${p.portal}\t${p.nome}`);
  console.log('\nRode de novo com --portal "<hash>" para ver as consultas de cada um.');
  process.exit(0);
}
if (!a.portal) { console.error('uso: node scripts/descobrir-betha.ts --portal "<hash>" [--todas]  |  --cidade "<nome>"'); process.exit(1); }
const PADROES: [string, RegExp][] = [
  ["empenhos", /^execu[çc][ãa]o detalhada (de|das) despesas\.?$/i], ["folha", /^(rela[çc][ãa]o de )?servidores e +remunera[çc][õo]es\.?$/i],
  ["contratos", /^(rela[çc][ãa]o de |lista de )?contratos( \+)?\.?$/i], ["licitacoes", /^(01 - todos os )?processos licitat[óo]rios\.?$|^licita[çc][õo]es finalizadas$/i],
  ["dispensas", /dispensa de +licita/i], ["inexigibilidades", /inexigibilidade de +licita/i], ["diarias", /^di[áa]rias\.?$/i], ["obras", /^obras p[úu]blicas( \+)?\.?$/i],
];
const cli = new ClienteBetha(a.portal, 400);
const cat = await cli.catalogo();
const sugestao: Record<string, number> = {};
console.log(`${cat.length} consultas no portal. Sugestão por conjunto:`);
for (const [k, re] of PADROES) {
  const c = cat.find((x) => re.test(x.titulo.trim()) && !/educa|covid/i.test(x.titulo));
  if (c) sugestao[k] = c.id;
  console.log(`  ${k.padEnd(17)} ${c ? `${c.id}\t${c.titulo}  [${c.caminho}]` : "— não achei; veja a lista com --todas"}`);
}
if (a.todas) for (const c of cat) console.log(`  ${c.id}\t${c.titulo}  [${c.caminho}]`);
const { empenhos, ...outros } = sugestao;
console.log("\nDespesas (empenhos):");
console.log(empenhos ? `  node scripts/coleta-betha.ts --portal "${a.portal}" --ibge <código IBGE> --consulta ${empenhos} --anos 2025,2026` : "  (sem consulta de empenhos sugerida)");
console.log("\nFolha, contratos, licitações, diárias, obras: acrescente em scripts/portais-betha.json:");
console.log(`  { "nome": "<Prefeitura/Câmara de ...>", "ibge": <código IBGE>, "portal": "${a.portal}", "consultas": ${JSON.stringify(outros)} }`);
console.log(`e rode: node scripts/coleta-registros.ts --portal "${a.portal}"`);
