#!/usr/bin/env node
/**
 * Atualiza os empenhos de Criciúma direto da API Betha (substitui a importação do legado).
 *
 *   node scripts/coleta-betha.ts --anos 2024,2025,2026 --saida data/seed_criciuma_betha.sql
 *   node scripts/coleta-betha.ts --portal <hash> --ibge <código> --consulta <nº> --anos 2025,2026   (outra cidade)
 *
 * Para achar o hash e o nº da consulta de empenhos de outra cidade: node scripts/descobrir-betha.ts --portal <hash>
 *
 * Uma sincronização por ano (origem betha:<portal>:34845:<ano>). Cada ano só é publicado se o nº de
 * linhas únicas for igual ao total que a API informa. Se TODOS os anos pedidos fecharem, as cargas
 * anteriores de empenhos DO MESMO PORTAL deixam de ser publicadas — por
 * isso rode sempre com todos os anos que devem ficar visíveis.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { BETHA_VERSAO, CONSULTA_EMPENHOS, ClienteBetha, mapearEmpenhoBetha } from "../packages/core/src/conectores/betha.ts";
import { sqlEmpenho, sqlSincronizacao, sqlValor as q } from "../packages/core/src/conectores/sql.ts";

const { values: a } = parseArgs({
  options: {
    // padrão: Prefeitura de Criciúma (inclui Fundos, FMS, Hospital Materno Infantil...)
    portal: { type: "string", default: "n4W91vnHptoBkiHKAxioOA==" },
    ibge: { type: "string", default: "4204608" },
    consulta: { type: "string", default: String(CONSULTA_EMPENHOS) },
    anos: { type: "string", default: "2024,2025,2026" },
    saida: { type: "string" },
    entidade: { type: "string" }, // nome usado quando o portal não devolve a entidade (padrão: nome oficial do portal)
  },
});
const PORTAL = a.portal!;
const IBGE = Number(a.ibge);
const CONSULTA = Number(a.consulta);
if (!/^\d{7}$/.test(a.ibge!) || !CONSULTA) throw new Error("--ibge precisa ter 7 dígitos e --consulta um número");
const SLUG = PORTAL.replace(/[^A-Za-z0-9]/g, "").slice(0, 8);
a.saida ??= PORTAL === "n4W91vnHptoBkiHKAxioOA==" ? "data/seed_criciuma_betha.sql" : `data/seed_${IBGE}_${SLUG}_betha.sql`;
const FONTE = `https://transparencia.betha.cloud/#/${PORTAL}/consulta/${CONSULTA}`;
const NOME_PORTAL = a.entidade ?? (JSON.parse(readFileSync(join(import.meta.dirname, "portais-betha-sc.json"), "utf8")).portais as { portal: string; nome: string }[])
  .find((p) => p.portal === PORTAL)?.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const raiz = join(import.meta.dirname, "..");
const hoje = new Date().toLocaleDateString("sv-SE");
const cli = new ClienteBetha(PORTAL, 300, (s) => console.error(s));
const atualizado = await cli.atualizadoEm(CONSULTA);
const sql: string[] = [`-- Gerado por scripts/coleta-betha.ts em ${new Date().toISOString()} (fonte atualizada em ${atualizado?.dataHoraAtualizacaoConsulta ?? "?"})`];
const ids: string[] = [];
let todosOk = true;

for (const ano of a.anos!.split(",").map(Number)) {
  const iniciado = new Date().toISOString();
  const { linhas, esperado, avisos } = await cli.registrosDoAno(CONSULTA, ano);
  const bruto = JSON.stringify(linhas);
  const chaveBronze = `bronze/betha/${IBGE}-${CONSULTA}-${ano}-${hoje}.json`;
  mkdirSync(join(raiz, "data", "bronze", "betha"), { recursive: true });
  writeFileSync(join(raiz, "data", chaveBronze), bruto);
  // Critério: ids únicos (sem repetição) = total que a API informa (sem perda). Avisos de paginação ficam registrados.
  const ok = linhas.length === esperado && esperado > 0;
  todosOk &&= ok;
  // Prefeitura e Câmara da mesma cidade têm o mesmo IBGE: o portal entra no id (a prefeitura de Criciúma mantém o formato antigo).
  const sid = PORTAL === "n4W91vnHptoBkiHKAxioOA==" ? `betha-${IBGE}-empenhos-${ano}-${hoje}` : `betha-${IBGE}-${SLUG}-empenhos-${ano}-${hoje}`;
  ids.push(sid);
  const ms = linhas.map(mapearEmpenhoBetha).map((m) => (m.entidade.startsWith("(não informada") && NOME_PORTAL ? { ...m, entidade: NOME_PORTAL } : m));
  const pago = ms.reduce((s, m) => s + m.valor_pago, 0);
  sql.push(sqlSincronizacao({
    id: sid, conector_id: "betha", conector_versao: BETHA_VERSAO, municipio_ibge: IBGE, conjunto: "empenhos",
    origem: `betha:${PORTAL}:${CONSULTA}:${ano}`, iniciado_em: iniciado, concluido_em: new Date().toISOString(),
    linhas: linhas.length, total_esperado: esperado, completo: ok, hash_conteudo: `sha256=${createHash("sha256").update(bruto).digest("hex")}`,
    bronze_r2_key: chaveBronze,
    observacoes: (ok ? `validada: ${linhas.length} linhas únicas = total da API` : `NÃO publicada: ${linhas.length}/${esperado}`) + (avisos.length ? `; ${avisos.join("; ")}` : "") +
      ` | fonte atualizada em ${atualizado?.dataHoraAtualizacaoConsulta ?? "?"} | ${FONTE}`,
  }));
  sql.push(`DELETE FROM empenhos WHERE sinc_id = ${q(sid)};`);
  for (const m of ms) sql.push(sqlEmpenho(sid, IBGE, m, FONTE));
  console.error(`${ano}: ${ok ? "OK" : "INCOMPLETO"} ${linhas.length}/${esperado}, pago ${pago} centavos, ${cli.chamadas} chamadas até aqui`);
}
if (todosOk) {
  sql.push(`UPDATE sincronizacoes SET publicada = 0 WHERE conector_id = 'betha' AND conjunto = 'empenhos' AND municipio_ibge = ${IBGE}` +
    ` AND origem LIKE ${q(`betha:${PORTAL}:%`)} AND id NOT IN (${ids.map(q).join(", ")});`);
  // Limite de 500 MB do D1 Free: linhas de cargas substituídas saem da prata (o bruto segue no bronze).
  sql.push(`DELETE FROM empenhos WHERE sinc_id IN (SELECT id FROM sincronizacoes WHERE publicada = 0 AND conector_id = 'betha'` +
    ` AND conjunto = 'empenhos' AND municipio_ibge = ${IBGE});`);
} else console.error("Algum ano não fechou: as cargas anteriores continuam publicadas.");
sql.push("INSERT INTO empenhos_fts(empenhos_fts) VALUES('rebuild');");
writeFileSync(join(raiz, a.saida!), sql.join("\n") + "\n");
console.error(`SQL → ${a.saida}`);
process.exit(todosOk ? 0 : 2);
