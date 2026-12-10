/**
 * Conector e-Pública (Pública Tecnologia) — portal de transparência de Florianópolis.
 *
 * API aberta (sem login):
 *   POST https://transparencia.e-publica.net/epublica-portal/rest/<municipio>/despesa/avancado/empenhos/listAll?ano=AAAA&entidade=NNNN
 * Paginação começa em 1, até 300 linhas por página. A resposta traz `pagination.size` (total de linhas)
 * e `totais` (pago, empenhado, liquidado, retido) — usados para validar a coleta.
 * Pegadinha conhecida: fora do navegador a API devolve só o exercício corrente do portal.
 *
 * Este módulo é puro (sem rede): monta o corpo, mapeia linhas e valida. A coleta fica em scripts/.
 */
import { mascararCpf } from "../seguranca.ts";
import { aplicarMapa, type MapaCampos } from "../saude.ts";

export const EPUBLICA_VERSAO = "0.2.0";
export const EPUBLICA_BASE = "https://transparencia.e-publica.net/epublica-portal/rest/";

export interface EntidadeEpublica {
  municipio: string;        // segmento da URL, ex.: florianopolis
  municipio_ibge: number;
  entidade: number;         // 2002 = Prefeitura (com fundos/autarquias), 1018 = Câmara
  orgao_id: string;
}

export const ENTIDADES_EPUBLICA: readonly EntidadeEpublica[] = [
  { municipio: "florianopolis", municipio_ibge: 4205407, entidade: 2002, orgao_id: "4205407:prefeitura" },
  { municipio: "florianopolis", municipio_ibge: 4205407, entidade: 1018, orgao_id: "4205407:camara" },
];

export function urlEmpenhos(e: EntidadeEpublica, ano: number): string {
  return `${EPUBLICA_BASE}${e.municipio}/despesa/avancado/empenhos/listAll?ano=${ano}&entidade=${e.entidade}`;
}

export function urlPortal(e: EntidadeEpublica): string {
  return `https://transparencia.e-publica.net/epublica-portal/#/${e.municipio}/portal?entidade=${e.entidade}`;
}

export function corpoEmpenhos(inicio: string, fim: string, pagina: number, tamanho = 300): unknown {
  const comps = [
    {
      searchType: "ADVANCED", searchRestrictionType: "PERIODO", property: "empenho.emissao",
      condition: { value: "ENTRE" }, value: inicio, valueCompare: fim,
      defaultValue: inicio, defaultValueCompare: fim, searchDefault: true, allowAddChildren: true,
      params: { defaultValue: inicio, defaultValueCompare: fim, acceptEmpty: true, hideCondition: true, filterCurrentYear: false },
    },
    {
      searchType: "ADVANCED", searchRestrictionType: "ENUM_POJO_STRING", property: "pesquisaEm",
      condition: { value: "IGUAL" }, value: { id: "Todos" },
    },
  ];
  return {
    searchBean: { searchAdvanced: [{ name: "Filtrar por", components: comps }], searchProperties: {}, advancedSearch: true },
    pagination: { page: pagina, count: tamanho, paginate: true },
  };
}

export interface TotaisEpublica { pago: number; empenhado: number; liquidado: number; }

/** Converte reais (número da API) em centavos inteiros, sem acumular erro de ponto flutuante. */
export function centavos(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : 0;
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function totaisDaResposta(r: any): TotaisEpublica | null {
  const t = r?.totais;
  if (!t) return null;
  return {
    pago: centavos(t["portal.despesa.title.totalizador.pago"]),
    empenhado: centavos(t["portal.despesa.title.totalizador.empenhado"]),
    liquidado: centavos(t["portal.despesa.title.totalizador.liquidado"]),
  };
}

/** Documento do credor: CNPJ fica completo (pessoa jurídica é pública); CPF é mascarado (LGPD). */
export function documentoSeguro(doc: unknown): string | null {
  if (typeof doc !== "string" || !doc.trim()) return null;
  const dig = doc.replace(/\D/g, "");
  if (dig.length === 14) return doc.trim();
  if (dig.length === 11) return `***.${dig.slice(3, 6)}.${dig.slice(6, 9)}-**`;
  return mascararCpf(doc.trim());
}

const limpo = (s: unknown): string | null => (typeof s === "string" && s.trim() && s.trim() !== "-" ? s.trim() : null);

export interface EmpenhoNormalizado {
  fonte_id: string;
  entidade: string;
  ano: number;
  numero: string | null;
  data_empenho: string | null;
  credor_nome: string | null;
  credor_doc: string | null;
  historico: string | null;
  elemento: string | null;
  numero_licitacao: string | null;
  numero_contrato: string | null;
  valor_empenhado: number;
  valor_liquidado: number;
  valor_pago: number;
  saldo_a_pagar: number;
}

/** Mapeia uma linha da API para o modelo prata. Campos ausentes viram NULL; nada é inventado. */
export function mapearEmpenho(bruta: any, anoPadrao: number, mapa?: MapaCampos): EmpenhoNormalizado {
  const row = aplicarMapa(bruta, mapa); // reparo aprovado (fluxo 4), se houver
  const emp = row?.empenho ?? {};
  const det = row?.despesa?.naturezaDespesa?.detalhamento ?? {};
  const forn = row?.fornecedor ?? {};
  const data = limpo(emp.emissao);
  const nome = limpo(forn.nome) ?? limpo(forn.pessoa?.nome);
  const elemento = limpo(det.codigo) && limpo(det.denominacao) ? `${det.codigo} ${det.denominacao}` : limpo(det.denominacao);
  return {
    fonte_id: String(row?.id ?? emp.id),
    entidade: limpo(row?.unidadeOrcamentaria?.unidadeGestora?.denominacao) ?? "(não informada na fonte)",
    ano: data ? Number(data.slice(0, 4)) : anoPadrao,
    numero: limpo(emp.numeroFormatado) ?? (emp.numero != null ? String(emp.numero) : null),
    data_empenho: data,
    credor_nome: nome ? mascararCpf(nome) : null,
    credor_doc: documentoSeguro(forn.pessoa?.cpfCnpj),
    historico: limpo(emp.objetoResumido),
    elemento,
    numero_licitacao: limpo(emp.licitacaoFormatada),
    numero_contrato: limpo(emp.contratoFormatado),
    // empenhado líquido de anulações (mesmo critério do total do portal)
    valor_empenhado: centavos(row?.valorEmpenhadoLiquido ?? row?.valorEmpenhado),
    valor_liquidado: centavos(row?.valorLiquidado),
    valor_pago: centavos(row?.valorPago),
    saldo_a_pagar: centavos(row?.valorSaldoAPagar),
  };
}

export interface ValidacaoColeta {
  completo: boolean;
  linhas: number;
  esperado: number;
  duplicadas: number;
  soma: TotaisEpublica;
  totais_fonte: TotaisEpublica | null;
  divergencias: string[];
}

/**
 * Aceita a coleta só se: nº de linhas únicas = pagination.size E a soma do pago/empenhado/liquidado bate
 * exatamente (ao centavo) com os totais que o próprio portal informa. Do contrário a sincronização é
 * gravada, mas NÃO publicada (as consultas continuam lendo a última válida).
 */
export function validarColeta(linhas: EmpenhoNormalizado[], esperado: number, totais: TotaisEpublica | null, duplicadas = 0): ValidacaoColeta {
  const soma = linhas.reduce(
    (a, l) => ({ pago: a.pago + l.valor_pago, empenhado: a.empenhado + l.valor_empenhado, liquidado: a.liquidado + l.valor_liquidado }),
    { pago: 0, empenhado: 0, liquidado: 0 },
  );
  const div: string[] = [];
  if (linhas.length !== esperado) div.push(`linhas ${linhas.length} ≠ total da fonte ${esperado}`);
  if (!totais) div.push("fonte não informou totais");
  else for (const k of ["pago", "empenhado", "liquidado"] as const) {
    if (soma[k] !== totais[k]) div.push(`${k}: soma ${soma[k]} ≠ total da fonte ${totais[k]} (centavos)`);
  }
  return { completo: div.length === 0, linhas: linhas.length, esperado, duplicadas, soma, totais_fonte: totais, divergencias: div };
}
