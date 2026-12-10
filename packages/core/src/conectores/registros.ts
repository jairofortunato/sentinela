/**
 * Registros que não são empenho (folha, contratos, licitações, dispensas, inexigibilidades, diárias, obras)
 * → uma tabela só, com colunas comuns. Ver migrations_registros/0001_registros.sql.
 * Nunca guarda CPF, matrícula, e-mail, telefone, endereço ou placa.
 */
import { mascararCpf } from "../seguranca.ts";
import { centavos, documentoSeguro } from "./epublica.ts";
import { sqlValor } from "./sql.ts";

export const CONJUNTOS = ["folha", "contratos", "licitacoes", "dispensas", "inexigibilidades", "diarias", "obras"] as const;
export type Conjunto = (typeof CONJUNTOS)[number];

export interface Registro {
  fonte_id: string;
  entidade: string | null;
  ano: number | null;
  data: string | null;
  pessoa: string | null;
  cargo: string | null;
  descricao: string | null;
  situacao: string | null;
  numero: string | null;
  valor: number | null;
  valor2: number | null;
  extra: string | null;
}

const PROIBIDO = /cpf|matricula|email|telefone|contato|endereco|placa|rg\b|nascimento/i;
const txt = (v: unknown): string | null => (v == null || v === "" ? null : String(v).trim() || null);
const nome = (v: unknown): string | null => { const t = txt(v); return t ? mascararCpf(t) : null; };
const num = (v: unknown): number | null => (v == null || v === "" ? null : centavos(v));
const data10 = (v: unknown): string | null => { const t = txt(v); return t ? t.slice(0, 10) : null; };
const anoDe = (...vs: unknown[]): number | null => {
  for (const v of vs) { const n = Number(String(v ?? "").slice(0, 4)); if (n >= 1990 && n <= 2100) return n; }
  return null;
};
/** "03/2025" → "2025-03" */
export const competenciaIso = (c: string): string => { const m = c.match(/^(\d{2})\/(\d{4})$/); return m ? `${m[2]}-${m[1]}` : c; };

function extra(r: Record<string, unknown>, usados: string[], so?: string[]): string | null {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === "_id" || usados.includes(k) || v == null || v === "" || (PROIBIDO.test(k) && !/cnpj/i.test(k))) continue;
    if (so && !so.includes(k)) continue;
    o[k] = /cnpj/i.test(k) ? documentoSeguro(v) : typeof v === "string" ? mascararCpf(v).slice(0, 400) : v;
  }
  const s = JSON.stringify(o);
  return s === "{}" ? null : s.slice(0, 2000);
}

export function mapearRegistro(conjunto: Conjunto, r: Record<string, unknown>): Registro {
  const ent = txt(r["nomeEntidade"]);
  const base = { fonte_id: String(r["_id"] ?? ""), entidade: ent ? ent.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase() : null };
  switch (conjunto) {
    case "folha": {
      const comp = txt(r["competencia"]);
      const usados = ["competencia", "nomeServidor", "cargoAtual", "organograma", "lotacao", "orgao", "situacao", "valorRemuneracaoBruta", "valorRemuneracaoLiquida", "nomeEntidade"];
      return { ...base, ano: anoDe(comp?.slice(3)), data: comp ? competenciaIso(comp) : null, pessoa: nome(r["nomeServidor"]), cargo: txt(r["cargoAtual"]),
        descricao: txt(r["organograma"]) ?? txt(r["lotacao"]) ?? txt(r["orgao"]), situacao: txt(r["situacao"]), numero: null,
        valor: num(r["valorRemuneracaoBruta"]), valor2: num(r["valorRemuneracaoLiquida"]),
        extra: extra(r, usados, ["vinculoEmpregaticio", "dataAdmissao", "tipoMatricula"]) };
    }
    case "contratos": {
      const usados = ["nomeContratado", "tipo", "objeto", "situacao", "numero", "ano", "dataAssinatura", "valorFinal", "valorInicial", "nomeEntidade", "socios.nome"];
      return { ...base, ano: anoDe(r["ano"], r["dataAssinatura"]), data: data10(r["dataAssinatura"]), pessoa: nome(r["nomeContratado"]), cargo: txt(r["tipo"]),
        descricao: txt(r["objeto"]), situacao: txt(r["situacao"]), numero: txt(r["numero"]) ? `${txt(r["numero"])}/${txt(r["ano"]) ?? ""}` : null,
        valor: num(r["valorFinal"]), valor2: num(r["valorInicial"]), extra: extra(r, usados) };
    }
    case "licitacoes": case "dispensas": case "inexigibilidades": {
      const usados = ["modalidade", "tipoObjeto", "objeto", "situacao", "numeroLicitacao", "anoLicitacao", "anoProcesso", "dataHomologacao", "dataPublicacao",
        "dataAberturaEnvelopes", "valorHomologado", "valorEstimado", "nomeEntidade"];
      const d = data10(r["dataHomologacao"]) ?? data10(r["dataPublicacao"]) ?? data10(r["dataAberturaEnvelopes"]);
      return { ...base, ano: anoDe(r["anoProcesso"], r["anoLicitacao"], d), data: d, pessoa: nome(r["fornecedores.nome"] ?? r["vencedor"] ?? null),
        cargo: txt(r["modalidade"]) ?? (conjunto === "dispensas" ? "Dispensa" : conjunto === "inexigibilidades" ? "Inexigibilidade" : null),
        descricao: txt(r["objeto"]), situacao: txt(r["situacao"]),
        numero: txt(r["numeroLicitacao"]) ? `${txt(r["numeroLicitacao"])}/${txt(r["anoLicitacao"]) ?? txt(r["anoProcesso"]) ?? ""}` : null,
        valor: num(r["valorHomologado"]), valor2: num(r["valorEstimado"]), extra: extra(r, usados) };
    }
    case "diarias": {
      const usados = ["credor", "cargoCredor", "finalidade", "numeroDiaria", "ano", "dataInicial", "valorTotal", "nomeEntidade"];
      const ini = data10(r["dataInicial"]) ?? (txt(r["periodoDiarias"])?.match(/^(\d{2})-(\d{2})-(\d{4})/)?.slice(1).reverse().join("-") ?? null);
      return { ...base, ano: anoDe(r["ano"], ini), data: ini, pessoa: nome(r["credor"]), cargo: txt(r["cargoCredor"]), descricao: txt(r["finalidade"]),
        situacao: null, numero: txt(r["numeroDiaria"]) ? `${txt(r["numeroDiaria"])}/${txt(r["ano"]) ?? ""}` : null,
        valor: num(r["valorTotal"]), valor2: null, extra: extra(r, usados) };
    }
    case "obras": {
      const usados = ["nomeFornecedor", "tipoObra", "categoria", "descricaoObra", "situacaoAtual", "dataInicio", "valorAtualizado", "valorPrevisto", "nomeEntidade"];
      return { ...base, ano: anoDe(r["dataInicio"], r["contratos.ano"]), data: data10(r["dataInicio"]), pessoa: nome(r["nomeFornecedor"]),
        cargo: txt(r["tipoObra"]) ?? txt(r["categoria"]), descricao: txt(r["descricaoObra"]), situacao: txt(r["situacaoAtual"]), numero: null,
        valor: num(r["valorAtualizado"]), valor2: num(r["valorPrevisto"]), extra: extra(r, usados) };
    }
  }
}

/** INSERTs em lotes (o D1 limita o tamanho de cada comando). */
export function sqlRegistros(cargaId: string, ibge: number, conjunto: Conjunto, regs: Registro[], lote = 40): string[] {
  const out: string[] = [];
  const cols = "carga_id, fonte_id, municipio_ibge, conjunto, entidade, ano, data, pessoa, cargo, descricao, situacao, numero, valor, valor2, extra";
  for (let i = 0; i < regs.length; i += lote) {
    const vals = regs.slice(i, i + lote).map((g) => "(" + [cargaId, g.fonte_id, ibge, conjunto, g.entidade, g.ano, g.data, g.pessoa, g.cargo, g.descricao,
      g.situacao, g.numero, g.valor, g.valor2, g.extra].map(sqlValor).join(", ") + ")");
    out.push(`INSERT INTO registros (${cols}) VALUES\n${vals.join(",\n")};`);
  }
  return out;
}
