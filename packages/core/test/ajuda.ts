import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Banco } from "../src/banco.ts";

const RAIZ = join(import.meta.dirname, "..", "..", "..");

export function bancoDe(db: DatabaseSync): Banco {
  return {
    async todos<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...(params as never[])) as T[];
    },
    async executar(sql: string, params: unknown[] = []) {
      db.prepare(sql).run(...(params as never[]));
    },
  };
}

/** Banco em memória com todas as migrations aplicadas. */
export function bancoTeste(): { db: DatabaseSync; banco: Banco } {
  const db = new DatabaseSync(":memory:");
  const dir = join(RAIZ, "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
  const dirReg = join(RAIZ, "migrations_registros");
  for (const f of readdirSync(dirReg).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dirReg, f), "utf8"));
  return { db, banco: bancoDe(db) };
}

/** Dados FICTÍCIOS (nenhum registro real) para testes determinísticos. */
export function semearFicticio(db: DatabaseSync, opts: { publicada?: number } = {}) {
  db.exec(`INSERT INTO sincronizacoes (id, conector_id, conector_versao, municipio_ibge, conjunto, origem, iniciado_em, concluido_em, linhas, total_esperado, completo, publicada)
           VALUES ('s1','betha','teste',4204608,'empenhos','betha:teste:1','2026-11-01','2026-11-01',4,4,1,${opts.publicada ?? 1})`);
  const ins = db.prepare(`INSERT INTO empenhos (id, sinc_id, municipio_ibge, entidade, ano, numero, data_empenho, credor_nome, historico, valor_empenhado, valor_liquidado, valor_pago, saldo_a_pagar, fonte_id)
                          VALUES (?, 's1', 4204608, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  ins.run("s1:1", "PREFEITURA", 2025, "10", "2025-03-01", "ALFA EVENTOS LTDA", "Contratação de show musical na festa do município", 5000000, 5000000, 5000000, 0, "f1");
  ins.run("s1:2", "PREFEITURA", 2025, "11", "2025-04-01", "BETA PRODUCOES", "Show de abertura (banda) - cachê", 2000000, 2000000, 1500000, 500000, "f2");
  ins.run("s1:3", "PREFEITURA", 2024, "12", "2024-05-01", "GAMA LTDA", "Aquisição de material de escritório", 100000, 100000, 100000, 0, "f3");
  ins.run("s1:4", "FUNDO SAUDE", 2025, "13", "2025-06-01", "ALFA EVENTOS LTDA", "Serviço", 300000, 0, 0, 300000, "f4");
  db.exec("INSERT INTO empenhos_fts(empenhos_fts) VALUES('rebuild')");
}
