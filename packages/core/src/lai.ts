import type { Lacuna } from "./lacunas.ts";
import type { ResultadoGastos } from "./gastos.ts";
import { formatarReais } from "./dinheiro.ts";

/** Estados do pedido de acesso à informação (máquina de estados do docs/lai-workflow.md). */
export const ESTADOS_LAI = [
  "rascunho", "aguardando_revisao", "aprovado", "preenchendo_formulario", "aguardando_intervencao_humana",
  "aguardando_envio", "protocolo_pendente_confirmacao", "protocolado", "aguardando_resposta", "prazo_prorrogado",
  "respondido_integralmente", "respondido_parcialmente", "indeferido", "prazo_vencido", "recurso_em_preparacao",
  "recurso_protocolado", "encerrado",
] as const;
export type EstadoLai = (typeof ESTADOS_LAI)[number];

const TRANSICOES: Record<EstadoLai, EstadoLai[]> = {
  rascunho: ["aguardando_revisao", "encerrado"],
  aguardando_revisao: ["rascunho", "aprovado", "encerrado"],
  aprovado: ["preenchendo_formulario", "aguardando_envio", "rascunho", "encerrado"],
  preenchendo_formulario: ["aguardando_intervencao_humana", "aguardando_envio", "protocolo_pendente_confirmacao"],
  aguardando_intervencao_humana: ["preenchendo_formulario", "protocolo_pendente_confirmacao", "aguardando_envio"],
  aguardando_envio: ["preenchendo_formulario", "protocolo_pendente_confirmacao", "protocolado"],
  // Na dúvida se foi enviado, o pedido fica aqui até alguém CONFIRMAR: nunca reenviar sozinho.
  protocolo_pendente_confirmacao: ["protocolado", "aguardando_envio"],
  protocolado: ["aguardando_resposta"],
  aguardando_resposta: ["prazo_prorrogado", "respondido_integralmente", "respondido_parcialmente", "indeferido", "prazo_vencido"],
  prazo_prorrogado: ["respondido_integralmente", "respondido_parcialmente", "indeferido", "prazo_vencido"],
  respondido_integralmente: ["encerrado", "recurso_em_preparacao"],
  respondido_parcialmente: ["recurso_em_preparacao", "encerrado"],
  indeferido: ["recurso_em_preparacao", "encerrado"],
  prazo_vencido: ["recurso_em_preparacao", "respondido_integralmente", "respondido_parcialmente", "encerrado"],
  recurso_em_preparacao: ["recurso_protocolado", "encerrado"],
  recurso_protocolado: ["respondido_integralmente", "respondido_parcialmente", "indeferido", "encerrado"],
  encerrado: [],
};

export function podeTransitar(de: EstadoLai, para: EstadoLai): boolean {
  return TRANSICOES[de].includes(para);
}

/** Estados que só um humano (o cidadão) pode autorizar. */
export const EXIGE_HUMANO: ReadonlySet<EstadoLai> = new Set(["aprovado", "protocolado", "recurso_protocolado"]);

/**
 * Prazos da Lei 12.527/2011: resposta em até 20 dias (art. 11 §1º), prorrogáveis por mais 10
 * com justificativa (art. 11 §2º); recurso em 10 dias da ciência (art. 15). Contagem em dias
 * corridos. ATENÇÃO: regulamentos municipais podem fixar regras próprias; conferir antes de cobrar.
 */
export function prazoResposta(protocoladoEm: Date, prorrogado = false): Date {
  const d = new Date(protocoladoEm.getTime());
  d.setUTCDate(d.getUTCDate() + 20 + (prorrogado ? 10 : 0));
  return d;
}
export function prazoRecurso(ciencia: Date): Date {
  const d = new Date(ciencia.getTime());
  d.setUTCDate(d.getUTCDate() + 10);
  return d;
}

export interface RascunhoLai {
  assunto: string;
  itens: string[];
  texto: string;
  fundamentacao: string;
}

/**
 * Redige um pedido específico a partir das lacunas e dos registros encontrados.
 * Determinístico: o modelo de linguagem pode revisar a redação, mas os números de empenho,
 * valores e itens vêm daqui, para não haver invenção.
 */
export function redigirPedidoLai(params: {
  orgao: string;
  pergunta: string;
  resultado: ResultadoGastos;
  lacunas: Lacuna[];
  maxEmpenhos?: number;
}): RascunhoLai {
  const { orgao, pergunta, resultado, lacunas } = params;
  const max = params.maxEmpenhos ?? 10;
  const top = resultado.registros.filter((r) => r.pago > 0).slice(0, max);
  const lista = top
    .map((r) => `empenho nº ${r.numero ?? "?"}/${r.ano} (${r.entidade}; credor: ${r.credor_nome ?? "não informado"}; pago ${formatarReais(r.pago)})`)
    .join("; ");
  const anos = resultado.filtro.anos?.length ? resultado.filtro.anos.join(", ") : "período disponível";

  const itens: string[] = [];
  for (const l of lacunas) {
    if (l.registros.length) itens.push(`${l.documento_sugerido}: ${lista}.`);
    else itens.push(`${l.documento_sugerido} (${anos}).`);
  }
  itens.push(
    "Caso alguma informação seja classificada como sigilosa, solicito a indicação do fundamento legal, " +
      "da autoridade classificadora e o acesso à parte não sigilosa (art. 7º, §2º, da Lei 12.527/2011).",
  );
  itens.push("Solicito o envio em formato digital, preferencialmente aberto (PDF pesquisável, planilha .csv ou .xlsx), conforme art. 11, §5º, da Lei 12.527/2011.");

  const assunto = `Documentos de despesas — ${pergunta.slice(0, 80)}`;
  const fundamentacao =
    "Com fundamento no art. 5º, XXXIII, da Constituição Federal e nos arts. 10 a 12 da Lei nº 12.527/2011 " +
    "(Lei de Acesso à Informação).";
  const texto = [
    `Ao(À) ${orgao}.`,
    "",
    `${fundamentacao} Solicito as informações a seguir, referentes a despesas identificadas nos dados públicos do Portal da Transparência (${anos}):`,
    "",
    ...itens.map((it, i) => `${String.fromCharCode(97 + i)}) ${it}`),
    "",
    "Agradeço a atenção.",
  ].join("\n");
  return { assunto, itens, texto, fundamentacao };
}
