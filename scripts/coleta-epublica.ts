#!/usr/bin/env node
/**
 * Coleta empenhos do e-Pública (Florianópolis) e gera SQL para o D1, com proveniência e validação.
 *
 *   node scripts/coleta-epublica.ts --ano 2026 --saida data/seed_florianopolis.sql [--entidades 2002,1018]
 *
 * - Pagina de 300 em 300 com pausa entre páginas (gentil com o portal) e até 3 tentativas por página.
 * - Guarda o bruto em data/bronze/epublica/ (vai para o R2 quando ele for ativado) com sha256.
 * - Só marca a sincronização como publicada se a contagem e os totais baterem ao centavo com o portal.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  ENTIDADES_EPUBLICA, EPUBLICA_VERSAO, corpoEmpenhos, mapearEmpenho, totaisDaResposta, urlEmpenhos, urlPortal, validarColeta,
  type EmpenhoNormalizado,
} from "../packages/core/src/conectores/epublica.ts";

const { values: a } = parseArgs({
  options: {
    ano: { type: "string", default: String(new Date().getFullYear()) },
    saida: { type: "string", default: "data/seed_florianopolis.sql" },
    entidades: { type: "string", default: "2002,1018" },
    pausa: { type: "string", default: "800" },
    "mapa-json": { type: "string", default: "{}" }, // reparo aprovado: {"campo.esperado":"campo.novo"}
  },
});
const ano = Number(a.ano);
const raiz = join(import.meta.dirname, "..");
const hoje = new Date().toLocaleDateString("sv-SE"); // data local AAAA-MM-DD
const fim = ano === new Date().getFullYear() ? hoje : `${ano}-12-31`;
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

const q = (v: unknown) => (v == null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

async function pagina(url: string, corpo: unknown): Promise<any> {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(url, {
        method: "POST", body: JSON.stringify(corpo), signal: AbortSignal.timeout(120_000),
        headers: { "Content-Type": "application/json;charset=UTF-8", Accept: "application/json", "User-Agent": "Mozilla/5.0 (sentinela-dados-abertos)" },
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (t >= 3) throw e;
      console.error(`  falha (${(e as Error).message}); nova tentativa ${t + 1}/3`);
      await dorme(5000 * t);
    }
  }
}

const sql: string[] = ["-- Gerado por scripts/coleta-epublica.ts em " + new Date().toISOString() + " (não editar à mão)"];
let falhou = false;

for (const ent of ENTIDADES_EPUBLICA.filter((e) => a.entidades!.split(",").map(Number).includes(e.entidade))) {
  const url = urlEmpenhos(ent, ano);
  const iniciado = new Date().toISOString();
  const brutas: any[] = [];
  const porId = new Map<string, EmpenhoNormalizado>();
  let esperado = 0, totais = null as ReturnType<typeof totaisDaResposta>, dup = 0;
  for (let p = 1; ; p++) {
    const r = await pagina(url, corpoEmpenhos(`${ano}-01-01`, fim, p));
    if (p === 1) { esperado = r.pagination?.size ?? 0; totais = totaisDaResposta(r); }
    const rows: any[] = r.rows ?? [];
    brutas.push(...rows);
    for (const row of rows) {
      const m = mapearEmpenho(row, ano, JSON.parse(a["mapa-json"]!));
      if (porId.has(m.fonte_id)) dup++;
      porId.set(m.fonte_id, m);
    }
    console.error(`entidade ${ent.entidade}: página ${p} → ${porId.size}/${esperado}`);
    if (rows.length < 300 || porId.size >= esperado) break;
    await dorme(Number(a.pausa));
  }
  const linhas = [...porId.values()];
  const v = validarColeta(linhas, esperado, totais, dup);
  const bruto = JSON.stringify(brutas);
  const hash = createHash("sha256").update(bruto).digest("hex");
  const bronze = join(raiz, "data", "bronze", "epublica", `${ent.municipio}-${ent.entidade}-empenhos-${ano}-${hoje}.json`);
  mkdirSync(dirname(bronze), { recursive: true });
  writeFileSync(bronze, bruto);

  const sid = `epublica-${ent.entidade}-empenhos-${ano}-${hoje}`;
  const origem = `epublica:${ent.municipio}:${ent.entidade}:empenhos:${ano}`;
  const obs = v.completo
    ? `validada: ${v.linhas} linhas e totais pago/empenhado/liquidado idênticos ao portal${dup ? `; ${dup} repetidas entre páginas descartadas` : ""}`
    : `NÃO publicada: ${v.divergencias.join("; ")}`;
  sql.push(
    `INSERT OR REPLACE INTO sincronizacoes (id, conector_id, conector_versao, municipio_ibge, conjunto, origem, iniciado_em, concluido_em,` +
      ` linhas, total_esperado, completo, publicada, hash_conteudo, bronze_r2_key, observacoes) VALUES (${[
        sid, "epublica", EPUBLICA_VERSAO, ent.municipio_ibge, "empenhos", origem, iniciado, new Date().toISOString(),
        v.linhas, v.esperado, v.completo ? 1 : 0, v.completo ? 1 : 0, `sha256=${hash}`,
        `bronze/epublica/${ent.municipio}-${ent.entidade}-empenhos-${ano}-${hoje}.json`, `${obs} | fonte: ${urlPortal(ent)}`,
      ].map(q).join(", ")});`,
  );
  if (v.completo) {
    sql.push(`UPDATE sincronizacoes SET publicada = 0 WHERE origem = ${q(origem)} AND id <> ${q(sid)};`);
    // Limite de 500 MB do D1 Free: linhas de cargas substituídas saem da prata (o bruto segue no bronze).
    sql.push(`DELETE FROM empenhos WHERE sinc_id IN (SELECT id FROM sincronizacoes WHERE origem = ${q(origem)} AND id <> ${q(sid)});`);
  }
  sql.push(`DELETE FROM empenhos WHERE sinc_id = ${q(sid)};`);
  for (const l of linhas) {
    sql.push(
      "INSERT INTO empenhos (id, sinc_id, municipio_ibge, entidade, ano, numero, data_empenho, credor_nome, credor_doc, historico, elemento," +
        " numero_licitacao, numero_contrato, valor_empenhado, valor_liquidado, valor_pago, saldo_a_pagar, fonte_id, fonte_url) VALUES (" +
        [
          `${sid}:${l.fonte_id}`, sid, ent.municipio_ibge, l.entidade, l.ano, l.numero, l.data_empenho, l.credor_nome, l.credor_doc,
          l.historico, l.elemento, l.numero_licitacao, l.numero_contrato, l.valor_empenhado, l.valor_liquidado, l.valor_pago,
          l.saldo_a_pagar, l.fonte_id, urlPortal(ent),
        ].map(q).join(", ") + ");",
    );
  }
  console.error(`entidade ${ent.entidade}: ${v.completo ? "OK" : "INCOMPLETA"} — ${obs}`);
  if (!v.completo) falhou = true;
}
sql.push("INSERT INTO empenhos_fts(empenhos_fts) VALUES('rebuild');");
const saida = join(raiz, a.saida!);
mkdirSync(dirname(saida), { recursive: true });
writeFileSync(saida, sql.join("\n") + "\n");
console.error(`SQL → ${saida}`);
process.exit(falhou ? 2 : 0);
