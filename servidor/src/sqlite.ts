/** Banco do Sentinela em SQLite local (node:sqlite, sem dependência nativa). Mesmo esquema do D1. */
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Banco } from "@sentinela/core";

export function abrirBanco(caminho: string): DatabaseSync {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return db;
}

export function bancoSqlite(db: DatabaseSync): Banco {
  return {
    async todos<T>(sql: string, params: unknown[] = []) { return db.prepare(sql).all(...(params as never[])) as T[]; },
    async executar(sql: string, params: unknown[] = []) { db.prepare(sql).run(...(params as never[])); },
  };
}

/** Aplica as migrations de ../migrations que ainda não rodaram (controle próprio em _migracoes). */
export function migrar(db: DatabaseSync, dir: string): string[] {
  db.exec("CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL DEFAULT (datetime('now')))");
  const feitas = new Set((db.prepare("SELECT nome FROM _migracoes").all() as { nome: string }[]).map((r) => r.nome));
  const novas: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    if (feitas.has(f)) continue;
    db.exec("BEGIN");
    try {
      db.exec(readFileSync(join(dir, f), "utf8"));
      db.prepare("INSERT INTO _migracoes (nome) VALUES (?)").run(f);
      db.exec("COMMIT");
      novas.push(f);
    } catch (e) { db.exec("ROLLBACK"); throw new Error(`migration ${f}: ${(e as Error).message}`); }
  }
  return novas;
}
