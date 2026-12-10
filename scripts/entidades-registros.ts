#!/usr/bin/env node
/** Gera SQL que preenche a entidade vazia dos registros com o nome do portal de origem (scripts/portais-betha.json). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sqlValor as q } from "../packages/core/src/conectores/sql.ts";
const cfg = JSON.parse(readFileSync(join(import.meta.dirname, "portais-betha.json"), "utf8")) as { portais: { nome: string; portal: string }[] };
console.log(readFileSync(join(import.meta.dirname, "entidades-acentos.sql"), "utf8").trim());
for (const p of cfg.portais) {
  const nome = p.nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  console.log(`UPDATE registros SET entidade = ${q(nome)} WHERE entidade IS NULL AND carga_id IN (SELECT id FROM cargas WHERE origem LIKE ${q(`betha:${p.portal}:%`)});`);
}
