/**
 * Fluxo 3 — ciclo de vida do pedido LAI depois do rascunho:
 *   revisão/aprovação pelo cidadão → registro do protocolo (feito por ele, fora do sistema, enquanto o
 *   envio automático não é liberado) → resposta importada → análise item a item → recurso ou Acervo.
 *
 * Tudo filtra por dono no servidor. A análise é determinística e explicável (trechos e sinais); ela
 * PROPÕE uma avaliação e o cidadão pode corrigir cada item. Nada é publicado sem revisão humana.
 */
import type { Banco } from "./banco.ts";
import { AcessoNegado } from "./investigacao.ts";
import { podeTransitar, EXIGE_HUMANO, prazoResposta, prazoRecurso, type EstadoLai } from "./lai.ts";
import { novoId } from "./seguranca.ts";
import { sanearParaPublicacao } from "./publicacao.ts";

export class TransicaoInvalida extends Error {}

export type Avaliacao = "atendido" | "parcial" | "nao_atendido" | "indeferido" | "ilegivel" | "contraditorio" | "revisar";
export const AVALIACOES: readonly Avaliacao[] = ["atendido", "parcial", "nao_atendido", "indeferido", "ilegivel", "contraditorio", "revisar"];

interface Pedido { id: string; dono_id: string; estado: EstadoLai; orgao_id: string; assunto: string; texto: string; protocolo: string | null; prazo_em: string | null }

async function pedidoDoDono(banco: Banco, usuarioId: string, pedidoId: string): Promise<Pedido> {
  const [p] = await banco.todos<Pedido>(
    "SELECT id, dono_id, estado, orgao_id, assunto, texto, protocolo, prazo_em FROM pedidos_lai WHERE id = ? AND dono_id = ?",
    [pedidoId, usuarioId],
  );
  if (!p) throw new AcessoNegado("Pedido não encontrado.");
  return p;
}

async function transitar(banco: Banco, p: Pedido, para: EstadoLai, ator: string, nota: string, extra: Record<string, unknown> = {}) {
  if (!podeTransitar(p.estado, para)) throw new TransicaoInvalida(`Não é possível ir de "${p.estado}" para "${para}".`);
  if (EXIGE_HUMANO.has(para) && !ator.startsWith("usuario:")) throw new TransicaoInvalida(`"${para}" exige ação do cidadão.`);
  const sets = Object.keys(extra).map((k) => `, ${k} = ?`).join("");
  await banco.executar(`UPDATE pedidos_lai SET estado = ?, atualizado_em = datetime('now')${sets} WHERE id = ? AND dono_id = ?`,
    [para, ...Object.values(extra), p.id, p.dono_id]);
  await banco.executar("INSERT INTO pedido_eventos (id, pedido_id, de_estado, para_estado, ator, nota) VALUES (?, ?, ?, ?, ?, ?)",
    [novoId("evt"), p.id, p.estado, para, ator, nota]);
  p.estado = para;
}

export async function listarPedidos(banco: Banco, usuarioId: string) {
  return banco.todos(
    `SELECT p.id, p.estado, p.assunto, p.protocolo, p.prazo_em, p.atualizado_em, p.importado_legado, o.nome AS orgao, o.canal_lai_url
       FROM pedidos_lai p JOIN orgaos o ON o.id = p.orgao_id WHERE p.dono_id = ? ORDER BY p.atualizado_em DESC LIMIT 200`,
    [usuarioId],
  );
}

export async function obterPedido(banco: Banco, usuarioId: string, pedidoId: string) {
  const [p] = await banco.todos<Record<string, unknown>>(
    `SELECT p.*, o.nome AS orgao, o.canal_lai_url FROM pedidos_lai p JOIN orgaos o ON o.id = p.orgao_id WHERE p.id = ? AND p.dono_id = ?`,
    [pedidoId, usuarioId],
  );
  if (!p) throw new AcessoNegado("Pedido não encontrado.");
  const itens = await banco.todos("SELECT id, ordem, texto, avaliacao, referencia_resposta FROM pedido_itens WHERE pedido_id = ? ORDER BY ordem", [pedidoId]);
  const eventos = await banco.todos("SELECT de_estado, para_estado, ator, nota, criado_em FROM pedido_eventos WHERE pedido_id = ? ORDER BY criado_em, rowid", [pedidoId]);
  const respostas = await banco.todos(
    "SELECT id, recebida_em, origem, texto, analise_json, criado_em FROM respostas_lai WHERE pedido_id = ? AND dono_id = ? ORDER BY criado_em",
    [pedidoId, usuarioId],
  );
  const acervo = await banco.todos("SELECT id, estado, motivo_revisao FROM acervo WHERE pedido_id = ? AND proposto_por = ?", [pedidoId, usuarioId]);
  return { ...p, itens, eventos, respostas, acervo };
}

/** Ações do cidadão sobre o rascunho: enviar para revisão, aprovar, voltar a rascunho, descartar. */
export async function decidirRascunho(banco: Banco, usuarioId: string, pedidoId: string, acao: "aprovar" | "editar" | "descartar", textoEditado?: string) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  const ator = `usuario:${usuarioId}`;
  if (acao === "editar") {
    if (!textoEditado?.trim()) throw new TransicaoInvalida("Texto vazio.");
    if (!["rascunho", "aguardando_revisao", "aprovado"].includes(p.estado)) throw new TransicaoInvalida("Só é possível editar antes do protocolo.");
    if (p.estado !== "rascunho") await transitar(banco, p, "rascunho", ator, "editado pelo cidadão");
    await banco.executar("UPDATE pedidos_lai SET texto = ?, atualizado_em = datetime('now') WHERE id = ? AND dono_id = ?", [textoEditado.slice(0, 20_000), p.id, usuarioId]);
  } else if (acao === "aprovar") {
    if (p.estado === "rascunho") await transitar(banco, p, "aguardando_revisao", ator, "revisado pelo cidadão");
    await transitar(banco, p, "aprovado", ator, "aprovado pelo cidadão para envio (o envio continua sendo feito por ele)");
  } else {
    await transitar(banco, p, "encerrado", ator, "descartado pelo cidadão");
  }
  return obterPedido(banco, usuarioId, pedidoId);
}

/**
 * O cidadão protocolou o pedido no canal oficial (Fala.BR, e-SIC...) e informa o número.
 * O sistema NUNCA marca como protocolado sozinho.
 */
export async function registrarProtocolo(banco: Banco, usuarioId: string, pedidoId: string, protocolo: string, protocoladoEm: string) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  const data = new Date(`${protocoladoEm.slice(0, 10)}T12:00:00Z`);
  if (!protocolo.trim() || Number.isNaN(data.getTime()) || data.getTime() > Date.now() + 86_400_000) {
    throw new TransicaoInvalida("Informe o número do protocolo e uma data válida (não futura).");
  }
  const ator = `usuario:${usuarioId}`;
  if (p.estado === "aprovado") await transitar(banco, p, "aguardando_envio", ator, "envio manual pelo cidadão");
  if (p.estado === "preenchendo_formulario" || p.estado === "aguardando_intervencao_humana") {
    await transitar(banco, p, "protocolo_pendente_confirmacao", ator, "o cidadão informou o protocolo durante a execução do agente");
  }
  const prazo = prazoResposta(data).toISOString().slice(0, 10);
  await transitar(banco, p, "protocolado", ator, `protocolo ${protocolo.trim()} informado pelo cidadão`,
    { protocolo: protocolo.trim().slice(0, 100), protocolado_em: data.toISOString().slice(0, 10), prazo_em: prazo });
  await transitar(banco, p, "aguardando_resposta", "sistema", `prazo legal de resposta: ${prazo} (20 dias, art. 11 da LAI; conferir regulamento local)`);
  return obterPedido(banco, usuarioId, pedidoId);
}

// ---------- protocolo feito pelo agente do cidadão (Claude in Chrome, outro agente) ----------

/** Canal oficial para protocolar: o do cadastro do órgão ou um formulário SIC verificado. */
export async function canalLai(banco: Banco, orgaoId: string): Promise<{ url: string; fonte: string } | null> {
  const [o] = await banco.todos<{ canal_lai_url: string | null }>("SELECT canal_lai_url FROM orgaos WHERE id = ?", [orgaoId]);
  if (o?.canal_lai_url) return { url: o.canal_lai_url, fonte: "cadastro do órgão no Sentinela" };
  const [c] = await banco.todos<{ valor: string; fonte_url: string }>(
    "SELECT valor, fonte_url FROM contatos_oficiais WHERE orgao_id = ? AND cargo = 'sic' AND tipo = 'formulario' AND estado = 'verificado' ORDER BY verificado_em DESC LIMIT 1", [orgaoId]);
  return c ? { url: c.valor, fonte: c.fonte_url } : null;
}

export interface TarefaProtocolo {
  pedido_id: string; execucao_id: string; canal_url: string; fonte_do_canal: string; orgao: string;
  assunto: string; texto: string; passos: string[]; regras: string[];
  informar_resultado: { metodo: "POST"; caminho: string; corpo: Record<string, string> };
}

/**
 * Entrega ao agente a tarefa de protocolar um pedido JÁ APROVADO pelo cidadão no formulário oficial.
 * Idempotente (mesmo execucao_id enquanto a execução estiver aberta). O agente nunca marca "protocolado":
 * ele informa o número lido na tela e o cidadão confirma.
 */
export async function pegarTarefaProtocolo(banco: Banco, usuarioId: string, pedidoId: string, executor: string): Promise<TarefaProtocolo> {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  const [extra] = await banco.todos<{ execucao_id: string | null; orgao: string }>(
    "SELECT p.execucao_id, o.nome AS orgao FROM pedidos_lai p JOIN orgaos o ON o.id = p.orgao_id WHERE p.id = ?", [pedidoId]);
  const canal = await canalLai(banco, p.orgao_id);
  if (!canal) throw new TransicaoInvalida("Não há canal oficial de pedido LAI cadastrado para esse órgão. Ache o formulário e-SIC no site oficial e cadastre (propor_contato com cargo 'sic' e tipo 'formulario').");
  let execucao = extra!.execucao_id;
  if (p.estado === "aprovado" || p.estado === "aguardando_envio") {
    execucao = novoId("exe");
    await transitar(banco, p, "preenchendo_formulario", executor, `tarefa de protocolo entregue ao executor (${canal.url})`,
      { execucao_id: execucao, executor, canal_usado: canal.url, protocolo_informado: null, data_informada: null });
  } else if (p.estado === "aguardando_intervencao_humana") {
    await transitar(banco, p, "preenchendo_formulario", executor, "execução retomada depois da ação do cidadão");
  } else if (p.estado !== "preenchendo_formulario") {
    throw new TransicaoInvalida(p.estado === "rascunho" || p.estado === "aguardando_revisao"
      ? "O pedido ainda não foi aprovado pelo cidadão na interface." : `Pedido em "${p.estado}": não há o que protocolar.`);
  }
  return {
    pedido_id: p.id, execucao_id: execucao!, canal_url: canal.url, fonte_do_canal: canal.fonte, orgao: extra!.orgao, assunto: p.assunto, texto: p.texto,
    passos: [
      `Abra ${canal.url} no navegador do cidadão.`,
      "Se o site pedir login (gov.br, cadastro do e-SIC), peça ao cidadão para entrar ele mesmo. Enquanto espera, informe resultado 'intervencao' com o que falta.",
      "Escolha o tipo 'Pedido de acesso à informação' (ou equivalente) e o órgão/secretaria mais próximo do assunto.",
      "Preencha o campo de assunto com ASSUNTO e o campo do pedido com TEXTO, exatamente. Se o campo tiver limite de caracteres, pare e avise o cidadão.",
      "Dados pessoais (nome, CPF, e-mail, endereço), forma de resposta e captcha: o cidadão preenche e resolve.",
      "Mostre o formulário completo ao cidadão e espere um SIM explícito antes de clicar em Enviar/Registrar.",
      "Copie EXATAMENTE o número de protocolo e a data exibidos e informe 'protocolado'. Se puder, peça ao cidadão para salvar o comprovante (PDF/print).",
    ],
    regras: [
      "Nunca digite senha, CPF ou código de verificação, nem resolva captcha.",
      "Não altere o texto do pedido. Mudança = o cidadão edita no Sentinela e aprova de novo.",
      "Se não tiver certeza de que foi registrado, informe 'incerto' — nunca protocole duas vezes.",
    ],
    informar_resultado: { metodo: "POST", caminho: `/api/pedidos/${p.id}/execucao`,
      corpo: { execucao_id: execucao!, resultado: "protocolado | intervencao | falhou | incerto", protocolo: "nº exibido", data: "AAAA-MM-DD", observacao: "texto curto" } },
  };
}

/** Resultado informado pelo agente. "protocolado" fica pendente até o cidadão confirmar o número. */
export async function informarExecucaoProtocolo(banco: Banco, usuarioId: string, pedidoId: string, ator: string, r: {
  execucao_id: string; resultado: "protocolado" | "intervencao" | "falhou" | "incerto"; protocolo?: string; data?: string; observacao?: string;
}) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  const [x] = await banco.todos<{ execucao_id: string | null }>("SELECT execucao_id FROM pedidos_lai WHERE id = ?", [pedidoId]);
  if (!["preenchendo_formulario", "aguardando_intervencao_humana"].includes(p.estado)) throw new TransicaoInvalida(`Pedido em "${p.estado}": não há execução aberta.`);
  if (!r.execucao_id || r.execucao_id !== x!.execucao_id) throw new TransicaoInvalida("execucao_id não confere com a tarefa em andamento.");
  const obs = r.observacao?.slice(0, 500) ?? "";
  if (r.resultado === "protocolado") {
    if (!r.protocolo?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(r.data ?? "")) throw new TransicaoInvalida("Informe o número do protocolo e a data (AAAA-MM-DD) exibidos pelo site.");
    await transitar(banco, p, "protocolo_pendente_confirmacao", ator, `protocolo ${r.protocolo.trim()} informado pelo agente; aguardando confirmação do cidadão. ${obs}`.trim(),
      { protocolo_informado: r.protocolo.trim().slice(0, 100), data_informada: r.data });
  } else if (r.resultado === "intervencao") {
    if (p.estado === "preenchendo_formulario") await transitar(banco, p, "aguardando_intervencao_humana", ator, obs || "o agente precisa do cidadão (login, dados pessoais ou captcha)");
  } else if (r.resultado === "falhou") {
    await transitar(banco, p, "aguardando_envio", ator, `falhou: ${obs || "sem detalhe"}`);
  } else {
    await transitar(banco, p, "protocolo_pendente_confirmacao", ator, `envio incerto: ${obs || "o agente não teve certeza"}. Confira antes de tentar de novo.`);
  }
  return obterPedido(banco, usuarioId, pedidoId);
}

/** O cidadão diz que o pedido NÃO foi registrado (volta para aguardando envio). */
export async function protocoloNaoRegistrado(banco: Banco, usuarioId: string, pedidoId: string) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  if (!["protocolo_pendente_confirmacao", "aguardando_intervencao_humana", "preenchendo_formulario"].includes(p.estado)) {
    throw new TransicaoInvalida(`Pedido em "${p.estado}".`);
  }
  if (p.estado === "preenchendo_formulario") await transitar(banco, p, "aguardando_intervencao_humana", `usuario:${usuarioId}`, "interrompido pelo cidadão");
  await transitar(banco, p, "aguardando_envio", `usuario:${usuarioId}`, "o cidadão informou que o pedido não foi registrado",
    { execucao_id: null, protocolo_informado: null, data_informada: null });
  return obterPedido(banco, usuarioId, pedidoId);
}

// ---------- análise item a item ----------

const NEGATIVA = /\b(indefer\w*|sigil\w*|classificad[ao]|n[ãa]o (?:dispo(?:mos|nibiliza\w*)|possu[ií]\w*|exist\w*|h[áa] registro\w*)|inexist\w*|trabalhos? adiciona\w*|art(?:igo)?\.?\s*13|desproporcional|gen[ée]ric[oa])\b/i;
const ENTREGA = /\b(segue[m]?\s+(?:em\s+)?anex\w*|em anexo|anexo|planilha|link|https?:\/\/|dispon[ií]vel em|encaminha\w*|conforme (?:tabela|quadro|relat[óo]rio))\b/i;
const DADO = /(R\$\s?[\d.]+,\d{2}|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\bn[º°o]\.?\s*\d+)/i;

export interface AnaliseItem { ordem: number; avaliacao: Avaliacao; trecho: string | null; sinais: string[] }

function palavras(s: string): Set<string> {
  return new Set(s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z]{5,}/g) ?? []);
}

/** Divide a resposta pelos marcadores "1)", "1.", "Item 1", "1 -" no começo da linha. */
export function trechosPorItem(resposta: string, n: number): (string | null)[] {
  const marcas: { ordem: number; pos: number }[] = [];
  // aceita "1)", "1.", "Item 1", "a)", "b -" (o rascunho do Sentinela numera os itens com letras)
  const re = /(?:^|\n)\s*(?:item\s*)?(\d{1,2}|[a-z])\s*(?:[).:\-–]|º)\s*/gi;
  for (let m; (m = re.exec(resposta)); ) {
    const ordem = /\d/.test(m[1]!) ? Number(m[1]) : m[1]!.toLowerCase().charCodeAt(0) - 96;
    if (ordem >= 1 && ordem <= n && !marcas.some((x) => x.ordem === ordem)) marcas.push({ ordem, pos: m.index });
  }
  marcas.sort((a, b) => a.pos - b.pos);
  const out: (string | null)[] = Array(n).fill(null);
  marcas.forEach((m, i) => { out[m.ordem - 1] = resposta.slice(m.pos, marcas[i + 1]?.pos ?? resposta.length).trim().slice(0, 4000); });
  return out;
}

export function analisarResposta(itens: string[], resposta: string): { itens: AnaliseItem[]; geral: "respondido_integralmente" | "respondido_parcialmente" | "indeferido" } {
  const texto = resposta.trim();
  const trechos = trechosPorItem(texto, itens.length);
  const semMarcas = trechos.every((t) => t === null);
  const res: AnaliseItem[] = itens.map((item, i) => {
    const sinais: string[] = [];
    let trecho = trechos[i] ?? null;
    if (!trecho && semMarcas) {
      // resposta corrida: procura parágrafo que compartilhe palavras com o item
      const alvo = palavras(item);
      const paras = texto.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      const melhor = paras.map((p) => ({ p, n: [...palavras(p)].filter((w) => alvo.has(w)).length })).sort((a, b) => b.n - a.n)[0];
      if (melhor && melhor.n >= 2) { trecho = melhor.p.slice(0, 4000); sinais.push(`trecho por semelhança (${melhor.n} palavras em comum)`); }
    }
    if (!texto) return { ordem: i + 1, avaliacao: "ilegivel", trecho: null, sinais: ["resposta vazia"] };
    if (!trecho) {
      if (semMarcas && NEGATIVA.test(texto)) return { ordem: i + 1, avaliacao: "indeferido", trecho: null, sinais: ["negativa geral na resposta"] };
      return { ordem: i + 1, avaliacao: "nao_atendido", trecho: null, sinais: ["nenhum trecho da resposta trata deste item"] };
    }
    const neg = NEGATIVA.exec(trecho);
    const ent = ENTREGA.exec(trecho);
    const dado = DADO.exec(trecho);
    if (neg) sinais.push(`negativa: "${neg[0]}"`);
    if (ent) sinais.push(`entrega: "${ent[0]}"`);
    if (dado) sinais.push(`dado concreto: "${dado[0]}"`);
    let avaliacao: Avaliacao;
    if (neg && (ent || dado)) avaliacao = "contraditorio";
    else if (neg) avaliacao = "indeferido";
    else if (ent || dado) avaliacao = "atendido";
    else avaliacao = "parcial";
    return { ordem: i + 1, avaliacao, trecho, sinais };
  });
  const ok = res.filter((r) => r.avaliacao === "atendido").length;
  const neg = res.filter((r) => r.avaliacao === "indeferido").length;
  const geral = ok === res.length ? "respondido_integralmente" : neg === res.length ? "indeferido" : "respondido_parcialmente";
  return { itens: res, geral };
}

export async function registrarResposta(banco: Banco, usuarioId: string, pedidoId: string, texto: string, recebidaEm: string) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  if (!["aguardando_resposta", "prazo_prorrogado", "prazo_vencido", "recurso_protocolado"].includes(p.estado)) {
    throw new TransicaoInvalida(`O pedido está em "${p.estado}": registre o protocolo antes de importar a resposta.`);
  }
  const corpo = texto.trim().slice(0, 200_000);
  if (corpo.length < 20) throw new TransicaoInvalida("Cole o texto da resposta (mínimo 20 caracteres).");
  const itens = await banco.todos<{ id: string; ordem: number; texto: string }>("SELECT id, ordem, texto FROM pedido_itens WHERE pedido_id = ? ORDER BY ordem", [pedidoId]);
  const analise = analisarResposta(itens.map((i) => i.texto), corpo);
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(corpo)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const rid = novoId("resp");
  await banco.executar(
    "INSERT INTO respostas_lai (id, pedido_id, dono_id, recebida_em, origem, texto, hash_conteudo, analise_json) VALUES (?, ?, ?, ?, 'colado', ?, ?, ?)",
    [rid, pedidoId, usuarioId, recebidaEm.slice(0, 10), corpo, hash, JSON.stringify(analise)],
  );
  for (const a of analise.itens) {
    const it = itens[a.ordem - 1]!;
    await banco.executar("UPDATE pedido_itens SET avaliacao = ?, referencia_resposta = ? WHERE id = ?", [a.avaliacao, a.trecho?.slice(0, 500) ?? null, it.id]);
  }
  await transitar(banco, p, analise.geral, "sistema:analise-deterministica", `resposta ${rid} recebida em ${recebidaEm.slice(0, 10)}; avaliação proposta, confirmar item a item`);
  return { resposta_id: rid, analise, pedido: await obterPedido(banco, usuarioId, pedidoId) };
}

/** O cidadão corrige a avaliação de um item (a análise automática é só uma proposta). */
export async function corrigirItem(banco: Banco, usuarioId: string, pedidoId: string, itemId: string, avaliacao: Avaliacao) {
  await pedidoDoDono(banco, usuarioId, pedidoId);
  if (!AVALIACOES.includes(avaliacao)) throw new TransicaoInvalida("Avaliação inválida.");
  await banco.executar("UPDATE pedido_itens SET avaliacao = ? WHERE id = ? AND pedido_id = ?", [avaliacao, itemId, pedidoId]);
  return obterPedido(banco, usuarioId, pedidoId);
}

const BASE_RECURSO: Record<string, string> = {
  "4204608": "Decreto SG nº 1.617/2026 do Município de Criciúma (art. 21: recurso em 10 dias à autoridade hierarquicamente superior)",
  "4205407": "Decreto Municipal nº 27.073/2024 de Florianópolis (recurso em 10 dias)",
};

/** Rascunho de recurso para os itens não atendidos. Não é enviado: o cidadão revisa e protocola. */
export async function redigirRecurso(banco: Banco, usuarioId: string, pedidoId: string) {
  const p = await pedidoDoDono(banco, usuarioId, pedidoId);
  if (!["respondido_parcialmente", "indeferido", "prazo_vencido", "respondido_integralmente"].includes(p.estado)) {
    throw new TransicaoInvalida(`Recurso não se aplica ao estado "${p.estado}".`);
  }
  const itens = await banco.todos<{ ordem: number; texto: string; avaliacao: string | null }>(
    "SELECT ordem, texto, avaliacao FROM pedido_itens WHERE pedido_id = ? ORDER BY ordem", [pedidoId]);
  const pend = itens.filter((i) => i.avaliacao !== "atendido");
  if (!pend.length) throw new TransicaoInvalida("Todos os itens estão marcados como atendidos.");
  const [o] = await banco.todos<{ nome: string; municipio_ibge: number }>("SELECT nome, municipio_ibge FROM orgaos WHERE id = ?", [p.orgao_id]);
  const vencido = p.estado === "prazo_vencido";
  const rotulo: Record<string, string> = { parcial: "respondido de forma incompleta", nao_atendido: "não respondido", indeferido: "negado",
    contraditorio: "resposta contraditória", ilegivel: "resposta ilegível", revisar: "pendente de conferência" };
  const texto = [
    `À autoridade hierarquicamente superior — ${o?.nome ?? "órgão"}`,
    "",
    `Assunto: RECURSO referente ao pedido de acesso à informação${p.protocolo ? ` protocolo nº ${p.protocolo}` : ""} — ${p.assunto}`,
    "",
    `Com fundamento no art. 15 da Lei nº 12.527/2011 (LAI)${o ? ` e no ${BASE_RECURSO[String(o.municipio_ibge)] ?? "regulamento municipal da LAI"}` : ""}, ` +
      (vencido ? "apresento recurso diante da ausência de resposta no prazo legal (art. 11 da LAI)." : "apresento recurso contra a resposta recebida, que não atendeu aos itens abaixo:"),
    "",
    ...pend.map((i) => `${i.ordem}. ${i.texto}\n   Situação: ${rotulo[i.avaliacao ?? "revisar"] ?? i.avaliacao}.`),
    "",
    "Lembro que o acesso à informação é a regra e o sigilo, exceção (art. 3º, I); que a negativa deve indicar o fundamento legal " +
      "e a possibilidade de recurso (art. 11, §4º); e que, sendo parcialmente sigilosa, deve ser fornecida a parte não sigilosa (art. 7º, §2º).",
    "",
    "Requeiro o fornecimento integral das informações acima no prazo de 5 (cinco) dias.",
  ].join("\n");
  await banco.executar("UPDATE pedidos_lai SET recurso_texto = ?, atualizado_em = datetime('now') WHERE id = ? AND dono_id = ?", [texto, pedidoId, usuarioId]);
  const prazo = p.estado === "prazo_vencido" ? null : prazoRecurso(new Date()).toISOString().slice(0, 10);
  return { texto, itens_pendentes: pend.length, prazo_recurso_estimado: prazo, aviso: "Rascunho: revise e protocole você mesmo no canal oficial. O prazo conta da ciência da resposta." };
}

// ---------- Acervo (PublicationGateway + revisão humana) ----------

export async function proporAcervo(banco: Banco, usuarioId: string, pedidoId: string) {
  const p = await obterPedido(banco, usuarioId, pedidoId) as any;
  const resp = p.respostas.at(-1);
  if (!resp) throw new TransicaoInvalida("Importe a resposta antes de propor ao Acervo.");
  if (p.acervo.some((a: any) => a.estado === "pendente_revisao" || a.estado === "publicado")) throw new TransicaoInvalida("Este pedido já está no Acervo ou em revisão.");
  const pergunta = sanearParaPublicacao(p.itens.map((i: any) => `${i.ordem}. ${i.texto}`).join("\n"));
  const resposta = sanearParaPublicacao(resp.texto);
  const remocoes: Record<string, number> = { ...pergunta.remocoes };
  for (const [k, v] of Object.entries(resposta.remocoes)) remocoes[k] = (remocoes[k] ?? 0) + v;
  const contagem = p.itens.reduce((a: Record<string, number>, i: any) => ({ ...a, [i.avaliacao ?? "revisar"]: (a[i.avaliacao ?? "revisar"] ?? 0) + 1 }), {});
  const [o] = await banco.todos<{ municipio_ibge: number }>("SELECT municipio_ibge FROM orgaos WHERE id = ?", [p.orgao_id]);
  const id = novoId("acv");
  await banco.executar(
    `INSERT INTO acervo (id, municipio_ibge, orgao_id, pedido_id, resposta_id, titulo, pergunta_publica, resposta_publica, avaliacao, remocoes_json, proposto_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, o!.municipio_ibge, p.orgao_id, pedidoId, resp.id, sanearParaPublicacao(p.assunto).texto, pergunta.texto, resposta.texto,
      Object.entries(contagem).map(([k, v]) => `${v} ${k}`).join(", "), JSON.stringify(remocoes), usuarioId],
  );
  return { id, estado: "pendente_revisao", remocoes, previa: { pergunta: pergunta.texto, resposta: resposta.texto.slice(0, 3000) } };
}

export async function filaAcervo(banco: Banco) {
  return banco.todos(`SELECT a.id, a.titulo, a.pergunta_publica, a.resposta_publica, a.avaliacao, a.remocoes_json, a.criado_em, o.nome AS orgao
    FROM acervo a JOIN orgaos o ON o.id = a.orgao_id WHERE a.estado = 'pendente_revisao' ORDER BY a.criado_em LIMIT 100`);
}

export async function revisarAcervo(banco: Banco, revisor: string, id: string, decisao: "publicar" | "rejeitar", motivo?: string) {
  const estado = decisao === "publicar" ? "publicado" : "rejeitado";
  await banco.executar(
    `UPDATE acervo SET estado = ?, revisado_por = ?, motivo_revisao = ?, publicado_em = CASE WHEN ? = 'publicado' THEN datetime('now') END
     WHERE id = ? AND estado = 'pendente_revisao'`,
    [estado, revisor, motivo ?? null, estado, id],
  );
  await banco.executar("INSERT INTO auditoria (id, ator, acao, alvo, detalhes) VALUES (?, ?, ?, ?, ?)",
    [novoId("aud"), revisor, `acervo.${decisao}`, id, motivo ?? null]);
  const [a] = await banco.todos<{ estado: string }>("SELECT estado FROM acervo WHERE id = ?", [id]);
  if (!a) throw new AcessoNegado("Item não encontrado.");
  return a;
}

/** Leitura pública: só o que foi aprovado na revisão. */
export async function listarAcervo(banco: Banco, municipio?: number) {
  return banco.todos(
    `SELECT a.id, a.titulo, a.pergunta_publica, a.resposta_publica, a.avaliacao, a.publicado_em, o.nome AS orgao, m.nome AS municipio
       FROM acervo a JOIN orgaos o ON o.id = a.orgao_id JOIN municipios m ON m.ibge = a.municipio_ibge
      WHERE a.estado = 'publicado'${municipio ? " AND a.municipio_ibge = ?" : ""} ORDER BY a.publicado_em DESC LIMIT 100`,
    municipio ? [municipio] : [],
  );
}
