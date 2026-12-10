import type { ResultadoGastos } from "./gastos.ts";

/**
 * Identificação determinística de informações faltantes num conjunto de empenhos.
 * Cada lacuna é um item que pode virar pedido de acesso à informação (LAI).
 */
export interface Lacuna {
  codigo: string;
  descricao: string;
  registros: string[];   // fonte_id dos empenhos envolvidos
  documento_sugerido: string;
}

const HISTORICO_VAGO = /^(ref\.?|referente)?\s*(a\s+)?(despesa|pagamento|servi[cç]os?|material)\s*\.?$/i;

export function identificarLacunas(r: ResultadoGastos, maxPorTipo = 10): Lacuna[] {
  const lacunas: Lacuna[] = [];
  const regs = r.registros;

  // Os registros importados da Betha de Criciúma não trazem nº de contrato/licitação no empenho
  // (são só filtros na API). Por isso a lacuna é "documento de contratação", não "irregularidade".
  const semContrato = regs.filter((x) => x.pago > 0).slice(0, maxPorTipo);
  if (semContrato.length) {
    lacunas.push({
      codigo: "contratacao",
      descricao: "Os empenhos de maior valor não vêm ligados ao contrato ou ao processo de contratação nos dados públicos coletados.",
      registros: semContrato.map((x) => x.fonte_id),
      documento_sugerido: "Cópia do contrato (ou ato de dispensa/inexigibilidade), termos aditivos e processo de contratação de cada empenho listado",
    });
  }
  const comPagamento = regs.filter((x) => x.pago > 0).slice(0, maxPorTipo);
  if (comPagamento.length) {
    lacunas.push({
      codigo: "comprovacao",
      descricao: "Os dados mostram o pagamento, mas não a comprovação da entrega do serviço ou bem.",
      registros: comPagamento.map((x) => x.fonte_id),
      documento_sugerido: "Notas fiscais, atestados de recebimento e relatórios de execução vinculados a cada empenho listado",
    });
  }
  const vagos = regs.filter((x) => !x.historico || x.historico.trim().length < 15 || HISTORICO_VAGO.test(x.historico.trim()));
  if (vagos.length) {
    lacunas.push({
      codigo: "objeto_vago",
      descricao: "Há empenhos com descrição (histórico) insuficiente para entender o que foi contratado.",
      registros: vagos.slice(0, maxPorTipo).map((x) => x.fonte_id),
      documento_sugerido: "Descrição detalhada do objeto e justificativa da despesa de cada empenho listado",
    });
  }
  if (r.totais.saldo_a_pagar > 0) {
    lacunas.push({
      codigo: "saldo",
      descricao: "Existe saldo empenhado ainda não pago no período.",
      registros: [],
      documento_sugerido: "Cronograma previsto de pagamento do saldo e eventuais anulações",
    });
  }
  return lacunas;
}
