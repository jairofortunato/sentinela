import { mascararCpf } from "../seguranca.ts";
/** Geração de SQL para cargas no D1 (arquivos aplicados com `wrangler d1 execute --file`). */
export const sqlValor = (v: unknown): string =>
  v == null ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : `'${String(v).replace(/'/g, "''")}'`;

export interface LinhaEmpenho {
  fonte_id: string; entidade: string; ano: number; numero: string | null; data_empenho: string | null;
  credor_nome: string | null; credor_doc: string | null; historico: string | null; elemento: string | null;
  funcao?: string | null; subfuncao?: string | null; programa?: string | null; recurso?: string | null;
  numero_licitacao: string | null; numero_contrato: string | null;
  valor_empenhado: number; valor_liquidado: number; valor_pago: number; saldo_a_pagar: number;
}

/** CPF nunca sai do coletor: históricos citam CPF de pessoas (decisão judicial, acolhimento, diárias). */
const semCpf = (t: string | null | undefined) => (t == null ? t ?? null : mascararCpf(t));

export function sqlEmpenho(sid: string, ibge: number, l: LinhaEmpenho, fonteUrl: string | null): string {
  return "INSERT INTO empenhos (id, sinc_id, municipio_ibge, entidade, ano, numero, data_empenho, credor_nome, credor_doc, historico," +
    " elemento, funcao, subfuncao, programa, recurso, numero_licitacao, numero_contrato, valor_empenhado, valor_liquidado, valor_pago," +
    " saldo_a_pagar, fonte_id, fonte_url) VALUES (" + [
      `${sid}:${l.fonte_id}`, sid, ibge, l.entidade, l.ano, l.numero, l.data_empenho, semCpf(l.credor_nome), semCpf(l.credor_doc), semCpf(l.historico),
      l.elemento, l.funcao ?? null, l.subfuncao ?? null, l.programa ?? null, l.recurso ?? null, l.numero_licitacao, l.numero_contrato,
      l.valor_empenhado, l.valor_liquidado, l.valor_pago, l.saldo_a_pagar, l.fonte_id, fonteUrl,
    ].map(sqlValor).join(", ") + ");";
}

export interface Sinc {
  id: string; conector_id: string; conector_versao: string; municipio_ibge: number; conjunto: string; origem: string;
  iniciado_em: string; concluido_em: string; linhas: number; total_esperado: number; completo: boolean;
  hash_conteudo: string; bronze_r2_key: string | null; observacoes: string;
}

export function sqlSincronizacao(s: Sinc): string {
  return "INSERT OR REPLACE INTO sincronizacoes (id, conector_id, conector_versao, municipio_ibge, conjunto, origem, iniciado_em," +
    " concluido_em, linhas, total_esperado, completo, publicada, hash_conteudo, bronze_r2_key, observacoes) VALUES (" + [
      s.id, s.conector_id, s.conector_versao, s.municipio_ibge, s.conjunto, s.origem, s.iniciado_em, s.concluido_em, s.linhas,
      s.total_esperado, s.completo ? 1 : 0, s.completo ? 1 : 0, s.hash_conteudo, s.bronze_r2_key, s.observacoes,
    ].map(sqlValor).join(", ") + ");";
}
