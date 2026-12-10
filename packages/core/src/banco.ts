/**
 * Interface mínima de banco usada pelas ferramentas. O Worker implementa com D1;
 * os testes implementam com node:sqlite. Só leitura parametrizada: as ferramentas
 * nunca montam SQL com texto vindo do usuário ou do modelo.
 */
export interface Banco {
  todos<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  executar(sql: string, params?: unknown[]): Promise<void>;
}

/** Adaptador para o binding D1 da Cloudflare (tipado de forma estrutural para não acoplar o core ao runtime). */
export interface D1Like {
  prepare(sql: string): {
    bind(...v: unknown[]): { all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> };
  };
}

export function bancoD1(db: D1Like): Banco {
  return {
    async todos<T>(sql: string, params: unknown[] = []) {
      return (await db.prepare(sql).bind(...params).all<T>()).results;
    },
    async executar(sql: string, params: unknown[] = []) {
      await db.prepare(sql).bind(...params).run();
    },
  };
}
