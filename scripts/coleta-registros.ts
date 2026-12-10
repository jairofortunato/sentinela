#!/usr/bin/env node
/**
 * Coleta folha, contratos, licitações, dispensas, inexigibilidades, diárias e obras dos portais Betha
 * listados em scripts/portais-betha.json e gera SQL para o banco "registros" (migrations_registros/).
 *
 *   node scripts/coleta-registros.ts                                  (tudo, folha desde 2025-01)
 *   node scripts/coleta-registros.ts --ibge 4205456 --conjuntos contratos,diarias
 *   node scripts/coleta-registros.ts --desde 2024-01 --anos 2023,2024,2025,2026
 *
 * Saída: data/registros/<ibge>-<conjunto>-<portal>.sql. Carregar no D1 com
 *   scripts/wr d1 execute sentinela-registros --remote --file <arquivo>
 * Cada recorte (competência ou ano) vira uma carga; só é publicada se as linhas únicas = total da API.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ClienteBetha } from "../packages/core/src/conectores/betha.ts";
import { CONJUNTOS, competenciaIso, mapearRegistro, sqlRegistros, type Conjunto } from "../packages/core/src/conectores/registros.ts";
import { sqlValor as q } from "../packages/core/src/conectores/sql.ts";

const { values: a } = parseArgs({
  options: {
    ibge: { type: "string" }, portal: { type: "string" },
    conjuntos: { type: "string", default: CONJUNTOS.join(",") },
    desde: { type: "string", default: "2025-01" }, // folha: primeira competência (AAAA-MM)
    anos: { type: "string" },                       // demais: só esses anos (padrão: todos)
    saida: { type: "string", default: "data/registros" },
  },
});
const raiz = join(import.meta.dirname, "..");
const cfg = JSON.parse(readFileSync(join(import.meta.dirname, "portais-betha.json"), "utf8")) as
  { portais: { nome: string; ibge: number; portal: string; consultas: Partial<Record<Conjunto, number | number[]>> }[] };
const conjuntos = a.conjuntos!.split(",") as Conjunto[];
const anos = a.anos?.split(",");
const hoje = new Date().toLocaleDateString("sv-SE");
mkdirSync(join(raiz, a.saida!), { recursive: true });
const CAMPOS_ANO = ["ano", "anoProcesso", "anoLicitacao", "anoExercicio", "contratos.ano"];
const PARTICAO: Record<string, string[]> = {
  folha: ["nomeEntidade", "vinculoEmpregaticio", "situacao", "orgao", "lotacao"],
  outros: ["nomeEntidade", "situacao", "modalidade", "tipo", "modalidadeLicitacao"],
};
const resumo: string[] = [];

for (const p of cfg.portais) {
  if (a.ibge && String(p.ibge) !== a.ibge) continue;
  if (a.portal && p.portal !== a.portal) continue;
  const slug = p.portal.replace(/[^A-Za-z0-9]/g, "").slice(0, 8);
  const cli = new ClienteBetha(p.portal, 250, (s) => process.env.VERBOSO && console.error(s));
  for (const conj of conjuntos) for (const consulta of ([] as number[]).concat(p.consultas[conj] ?? [])) {
    const fonte = `https://transparencia.betha.cloud/#/${p.portal}/consulta/${consulta}`;
    let keys: string[];
    try { keys = (await cli.campos(consulta)).map((c) => c.key); }
    catch (e) { const l = `${p.nome} · ${conj}: consulta ${consulta} indisponível (${(e as Error).message.slice(0, 100)})`; resumo.push(l); console.error(l); continue; }
    let campo: string | null; let recortes: string[];
    if (conj === "folha") {
      campo = "competencia";
      recortes = ((await cli.valores(consulta, campo)) ?? []).filter((c) => /^\d{2}\/\d{4}$/.test(c) && competenciaIso(c) >= a.desde!);
    } else {
      campo = CAMPOS_ANO.find((k) => keys.includes(k)) ?? null;
      recortes = campo ? ((await cli.valores(consulta, campo)) ?? []).filter((v) => !anos || anos.includes(v)) : ["todos"];
      if (!recortes.length && !anos) recortes = ["todos"]; // lista de anos vazia no portal: baixa tudo de uma vez
    }
    const sql: string[] = [`-- ${p.nome} · ${conj} · consulta ${consulta} · gerado em ${new Date().toISOString()}`];
    const ids: string[] = [];
    let todas = true, total = 0;
    for (const rec of recortes) {
      const base = campo && rec !== "todos" ? { [campo]: [rec] } : {};
      let r;
      try { r = await cli.registros(consulta, base, PARTICAO[conj === "folha" ? "folha" : "outros"]!, campo && rec !== "todos" ? campo : keys[0]); }
      catch (e) { console.error(`  ${p.nome} ${conj} ${rec}: ERRO ${(e as Error).message.slice(0, 150)}`); todas = false; continue; }
      const ok = r.linhas.length === r.esperado;
      todas &&= ok;
      const recIso = conj === "folha" ? competenciaIso(rec) : rec;
      const cid = `${p.ibge}-${conj}-${slug}-${consulta}-${recIso}-${hoje}`;
      ids.push(cid);
      const regs = r.linhas.map((l) => mapearRegistro(conj, l)).map((g) => (g.entidade ? g : { ...g, entidade: p.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase() }));
      total += regs.length;
      sql.push(`DELETE FROM registros WHERE carga_id = ${q(cid)};`, `DELETE FROM cargas WHERE id = ${q(cid)};`);
      sql.push(`INSERT INTO cargas (id, municipio_ibge, conjunto, recorte, origem, fonte_url, linhas, total_esperado, completa, publicada, concluida_em, observacoes) VALUES (${[
        cid, p.ibge, conj, recIso, `betha:${p.portal}:${consulta}`, fonte, regs.length, r.esperado, ok ? 1 : 0, ok ? 1 : 0, new Date().toISOString(),
        `${p.nome}; sha256=${createHash("sha256").update(JSON.stringify(r.linhas)).digest("hex").slice(0, 16)}${r.avisos.length ? "; " + r.avisos.join("; ") : ""}`,
      ].map(q).join(", ")});`);
      if (ok) sql.push(...sqlRegistros(cid, p.ibge, conj, regs));
      if (!ok) console.error(`  ${p.nome} ${conj} ${rec}: INCOMPLETO ${r.linhas.length}/${r.esperado}`);
    }
    // Cargas antigas do mesmo portal/consulta saem só quando todos os recortes novos fecharam.
    if (todas && ids.length) {
      const velhas = `SELECT id FROM cargas WHERE origem = ${q(`betha:${p.portal}:${consulta}`)} AND id NOT IN (${ids.map(q).join(", ")})`;
      sql.push(`DELETE FROM registros WHERE carga_id IN (${velhas});`, `DELETE FROM cargas WHERE id IN (${velhas});`);
    }
    const arq = join(a.saida!, `${p.ibge}-${conj}-${slug}-${consulta}.sql`);
    writeFileSync(join(raiz, arq), sql.join("\n") + "\n");
    const linha = `${p.nome} · ${conj}: ${total} linhas em ${recortes.length} recortes${todas ? "" : " (ALGUM INCOMPLETO)"} → ${arq}`;
    resumo.push(linha); console.error(linha);
  }
}
console.error("\n" + resumo.join("\n"));
