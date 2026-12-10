/**
 * Cobrança — o "C" do Sentinela.
 *
 * Fluxo: o cidadão escolhe QUEM cobrar (cargo de um órgão) e POR QUÊ (pedido LAI sem resposta, esclarecimento de um
 * gasto investigado, dado que deveria estar no portal). O texto é montado só com fatos registrados e com fonte;
 * nada de adjetivo, acusação ou número inventado. O cidadão revisa e APROVA na interface (nunca o agente).
 * Depois, quem executa o envio é um EXECUTOR externo:
 *   - manual: o próprio cidadão (mailto / copiar) e informa o comprovante;
 *   - agente: qualquer agente com token do cidadão (Claude in Chrome, outro modelo, automação) pega a "tarefa",
 *     abre o e-mail/formulário do próprio cidadão, pede confirmação final a ele e informa o resultado.
 * O servidor nunca envia e-mail sozinho. Em dúvida se foi enviado → 'envio_incerto' até um humano confirmar.
 */
import type { Banco } from "./banco.ts";
import { AcessoNegado } from "./investigacao.ts";
import { novoId } from "./seguranca.ts";
import { ROTULO_CARGO, ROTULO_TIPO, numeroInternacional, type Cargo, type TipoContato, CARGOS } from "./contatos.ts";

export class CobrancaInvalida extends Error {}

export const MOTIVOS = ["lai_sem_resposta", "esclarecimento_gasto", "transparencia_ativa"] as const;
export type Motivo = (typeof MOTIVOS)[number];
export const ROTULO_MOTIVO: Record<Motivo, string> = {
  lai_sem_resposta: "Pedido de acesso à informação sem resposta no prazo",
  esclarecimento_gasto: "Pedido de esclarecimento sobre um gasto",
  transparencia_ativa: "Informação que deveria estar publicada no portal",
};

export type EstadoCobranca = "rascunho" | "aprovada" | "em_execucao" | "enviada" | "envio_incerto" | "falhou" | "cancelada" | "respondida" | "sem_resposta";

const TRANSICOES: Record<EstadoCobranca, EstadoCobranca[]> = {
  rascunho: ["aprovada", "cancelada"],
  aprovada: ["em_execucao", "enviada", "rascunho", "cancelada"],
  em_execucao: ["enviada", "falhou", "envio_incerto"],
  envio_incerto: ["enviada", "falhou"],            // só humano decide; nunca reenviar às cegas
  falhou: ["aprovada", "cancelada"],
  enviada: ["respondida", "sem_resposta"],
  respondida: [], sem_resposta: [], cancelada: [],
};
export const podeTransitarCobranca = (de: EstadoCobranca, para: EstadoCobranca) => TRANSICOES[de].includes(para);

/** Palavras que não cabem numa cobrança cidadã (ofensa, ameaça). A cobrança é firme, nunca agressiva. */
const INADEQUADO = /\b(ladr[ãa]o|ladr[õo]es|corrupt[oa]s?|safad[oa]s?|vagabund[oa]s?|bandid[oa]s?|canalha|lixo humano|vou te|vamos te|matar|morte a|quebrar|pegar voc[eê]|idiota|imbecil|otári[oa])\b/i;

export function textoAdequado(texto: string): string | null {
  const m = INADEQUADO.exec(texto);
  return m ? `O texto contém "${m[0]}". Cobranças do Sentinela são firmes e respeitosas: sem ofensa, acusação ou ameaça.` : null;
}

interface Fundamento { fato: string; fonte: string }

async function nomeOrgao(banco: Banco, orgaoId: string) {
  const [o] = await banco.todos<{ nome: string; municipio_ibge: number; canal_lai_url: string | null }>(
    "SELECT nome, municipio_ibge, canal_lai_url FROM orgaos WHERE id = ?", [orgaoId]);
  if (!o) throw new CobrancaInvalida("Órgão desconhecido.");
  return o;
}

function vocativo(cargo: Cargo, orgao: string, titular: string | null): string {
  const base: Record<Cargo, string> = {
    prefeito: `Ao(À) Senhor(a) Prefeito(a) — ${orgao}`, gabinete: `Ao Gabinete do(a) Prefeito(a) — ${orgao}`,
    ouvidoria: `À Ouvidoria — ${orgao}`, controle_interno: `À Controladoria / Controle Interno — ${orgao}`,
    sic: `Ao Serviço de Informação ao Cidadão — ${orgao}`, presidente_camara: `Ao(À) Senhor(a) Presidente — ${orgao}`,
    vereador: `Ao(À) Senhor(a) Vereador(a) — ${orgao}`, camara: `À ${orgao}`, outro: `A ${orgao}`,
  };
  return titular ? `${base[cargo]}\nA/C ${titular}` : base[cargo];
}

const primeiraFrase = (t: string) => { const i = t.indexOf(". "); return i > 0 ? t.slice(0, i + 1) : t; };

/** Monta assunto, texto e fundamentos a partir dos dados do próprio cidadão (dono). */
export async function redigirCobranca(banco: Banco, usuarioId: string, p: {
  motivo: Motivo; orgao_id: string; cargo: Cargo; investigacao_id?: string; pedido_id?: string; titular?: string | null;
}): Promise<{ assunto: string; texto: string; texto_curto: string; fundamentos: Fundamento[] }> {
  const o = await nomeOrgao(banco, p.orgao_id);
  const cab = vocativo(p.cargo, o.nome, p.titular ?? null);
  const fund: Fundamento[] = [];

  if (p.motivo === "lai_sem_resposta") {
    if (!p.pedido_id) throw new CobrancaInvalida("Escolha o pedido de acesso à informação que ficou sem resposta.");
    const [ped] = await banco.todos<{ assunto: string; protocolo: string | null; protocolado_em: string | null; prazo_em: string | null; estado: string }>(
      "SELECT assunto, protocolo, protocolado_em, prazo_em, estado FROM pedidos_lai WHERE id = ? AND dono_id = ?", [p.pedido_id, usuarioId]);
    if (!ped) throw new AcessoNegado("Pedido não encontrado.");
    if (!ped.protocolo || !ped.prazo_em) throw new CobrancaInvalida("Esse pedido ainda não tem protocolo registrado.");
    if (!["aguardando_resposta", "prazo_prorrogado", "prazo_vencido", "recurso_protocolado"].includes(ped.estado)) {
      throw new CobrancaInvalida(`O pedido está em "${ped.estado}": só cabe cobrar resposta de pedido em aberto.`);
    }
    if (ped.prazo_em >= new Date().toISOString().slice(0, 10)) {
      throw new CobrancaInvalida(`O prazo legal ainda não venceu (vence em ${ped.prazo_em}). A cobrança fica disponível depois disso.`);
    }
    fund.push({ fato: `Pedido protocolado sob nº ${ped.protocolo} em ${ped.protocolado_em}`, fonte: "registro do cidadão no Sentinela" });
    fund.push({ fato: `Prazo legal de resposta: ${ped.prazo_em} (art. 11 da Lei 12.527/2011)`, fonte: "cálculo do Sentinela" });
    return {
      fundamentos: fund,
      assunto: `Cobrança de resposta — pedido de acesso à informação nº ${ped.protocolo}`,
      texto_curto: `Olá. Sou [seu nome], cidadão(ã). Meu pedido de acesso à informação nº ${ped.protocolo} ("${ped.assunto.slice(0, 120)}"), ` +
        `protocolado em ${ped.protocolado_em}, passou do prazo legal (${ped.prazo_em}, art. 11 da Lei 12.527/2011) sem resposta. ` +
        `Peço a resposta ou a indicação do fundamento legal de eventual negativa. Obrigado(a).`,
      texto: [
        cab, "",
        `Prezados(as),`, "",
        `Em ${ped.protocolado_em} apresentei pedido de acesso à informação, protocolado sob nº ${ped.protocolo}, com o assunto "${ped.assunto}".`,
        `O prazo de resposta previsto no art. 11 da Lei nº 12.527/2011 (Lei de Acesso à Informação) encerrou-se em ${ped.prazo_em}, sem que eu tenha recebido a resposta.`, "",
        `Solicito, por gentileza: (1) a resposta integral ao pedido; ou (2) a indicação formal do fundamento legal para eventual negativa, com informação sobre prazo e autoridade para recurso (art. 11, §4º).`,
        `Lembro que a LAI trata como conduta ilícita recusar ou retardar deliberadamente o fornecimento de informações (art. 32, I) e prevê autoridade responsável pelo seu cumprimento (art. 40).`, "",
        `Agradeço a atenção e aguardo retorno.`, "",
        `Atenciosamente,`, `[seu nome]`,
      ].join("\n"),
    };
  }

  if (!p.investigacao_id) throw new CobrancaInvalida("Escolha a investigação que fundamenta a cobrança.");
  const [inv] = await banco.todos<{ pergunta: string; conclusao: string | null; municipio_ibge: number }>(
    "SELECT pergunta, conclusao, municipio_ibge FROM investigacoes WHERE id = ? AND dono_id = ?", [p.investigacao_id, usuarioId]);
  if (!inv) throw new AcessoNegado("Investigação não encontrada.");
  if (inv.municipio_ibge !== o.municipio_ibge) throw new CobrancaInvalida("A investigação é de outro município.");
  const evs = await banco.todos<{ classificacao: string; afirmacao: string; fonte: string; consultado_em: string }>(
    "SELECT classificacao, afirmacao, fonte, consultado_em FROM evidencias WHERE investigacao_id = ? ORDER BY criado_em", [p.investigacao_id]);
  const fatos = evs.filter((e) => e.classificacao === "fato_documentado");
  const lacunas = evs.filter((e) => e.classificacao === "nao_disponivel" && !/Nenhum empenho/.test(e.afirmacao));
  for (const f of fatos) fund.push({ fato: f.afirmacao, fonte: `${f.fonte} (consultado em ${f.consultado_em.slice(0, 10)})` });
  for (const l of lacunas) fund.push({ fato: `Não localizado nos dados públicos: ${l.afirmacao}`, fonte: l.fonte });

  if (p.motivo === "esclarecimento_gasto") {
    if (!fatos.length) throw new CobrancaInvalida("A investigação não tem gasto documentado para pedir esclarecimento.");
    return {
      fundamentos: fund,
      assunto: `Pedido de esclarecimento sobre despesas — ${inv.pergunta.slice(0, 120)}`,
      texto_curto: `Olá. Sou [seu nome], cidadão(ã). Consultei o portal de transparência sobre "${inv.pergunta.slice(0, 120)}": ` +
        `${primeiraFrase(fatos[0]!.afirmacao)} ` +
        `Peço esclarecimento sobre a finalidade dessas despesas e onde estão publicados contratos e comprovantes de execução. ` +
        `Não é acusação: quero entender os números. Obrigado(a).`,
      texto: [
        cab, "",
        `Prezados(as),`, "",
        `Como cidadão(ã), consultei os dados públicos de execução da despesa do município e encontrei o seguinte:`, "",
        ...fatos.map((f) => `• ${f.afirmacao} (fonte: ${f.fonte})`), "",
        ...(lacunas.length ? [`Não localizei nos dados públicos:`, ...lacunas.map((l) => `• ${l.afirmacao}`), ""] : []),
        `Solicito esclarecimentos sobre a finalidade e o interesse público dessas despesas, bem como a indicação de onde estão publicados os contratos, os documentos de liquidação e os comprovantes de execução.`,
        `Não se trata de acusação: os números acima são os registrados no portal de transparência e podem ter explicação que não consta nos dados.`, "",
        `Atenciosamente,`, `[seu nome]`,
      ].join("\n"),
    };
  }

  // transparencia_ativa
  if (!lacunas.length) throw new CobrancaInvalida("A investigação não apontou informação faltando no portal.");
  return {
    fundamentos: fund,
    assunto: `Solicitação de publicação de informações no portal de transparência`,
    texto_curto: `Olá. Sou [seu nome], cidadão(ã). Não encontrei no portal de transparência: ${lacunas[0]!.afirmacao.replace(/\.$/, "")}` +
      `${lacunas.length > 1 ? ` (e mais ${lacunas.length - 1} item(ns))` : ""}. O art. 8º da LAI e a LC 131/2009 exigem a publicação. ` +
      `Peço que publiquem ou indiquem onde está. Obrigado(a).`,
    texto: [
      cab, "",
      `Prezados(as),`, "",
      `Ao consultar o portal de transparência do município sobre "${inv.pergunta.slice(0, 200)}", não localizei as seguintes informações:`, "",
      ...lacunas.map((l) => `• ${l.afirmacao}`), "",
      `O art. 8º da Lei nº 12.527/2011 determina a divulgação, independentemente de requerimento, de registros de despesas, procedimentos licitatórios e contratos celebrados (§1º, III e IV), e a LC nº 131/2009 exige a publicação em tempo real da execução orçamentária.`,
      `Solicito a publicação dessas informações no portal ou a indicação de onde já estão disponíveis.`, "",
      `Atenciosamente,`, `[seu nome]`,
    ].join("\n"),
  };
}

async function limites(banco: Banco, usuarioId: string, orgaoId: string, cargo: string, motivo: string, ref: string | null) {
  const cfg = Object.fromEntries((await banco.todos<{ chave: string; valor: string }>(
    "SELECT chave, valor FROM configuracoes WHERE chave IN ('cobrancas_por_dia_por_usuario','cobranca_intervalo_dias_mesmo_alvo')")).map((r) => [r.chave, Number(r.valor)]));
  const [d] = await banco.todos<{ n: number }>(
    "SELECT COUNT(*) n FROM cobrancas WHERE dono_id = ? AND criado_em >= datetime('now','-1 day') AND estado <> 'cancelada'", [usuarioId]);
  if (d!.n >= (cfg.cobrancas_por_dia_por_usuario ?? 5)) throw new CobrancaInvalida("Limite diário de cobranças atingido. Isso evita envio em massa.");
  const dias = cfg.cobranca_intervalo_dias_mesmo_alvo ?? 7;
  const [r] = await banco.todos<{ n: number }>(
    `SELECT COUNT(*) n FROM cobrancas WHERE dono_id = ? AND orgao_id = ? AND cargo = ? AND motivo = ?
       AND COALESCE(pedido_id, investigacao_id, '') = COALESCE(?, '') AND estado NOT IN ('cancelada','falhou')
       AND criado_em >= datetime('now', ?)`,
    [usuarioId, orgaoId, cargo, motivo, ref, `-${dias} days`]);
  if (r!.n > 0) throw new CobrancaInvalida(`Você já preparou essa mesma cobrança nos últimos ${dias} dias. Aguarde a resposta antes de insistir.`);
}

async function evento(banco: Banco, id: string, de: string | null, para: string, ator: string, nota?: string) {
  await banco.executar("INSERT INTO cobranca_eventos (id, cobranca_id, de_estado, para_estado, ator, nota) VALUES (?, ?, ?, ?, ?, ?)",
    [novoId("cev"), id, de, para, ator, nota ?? null]);
}


// ---------------------------------------------------------------------------------------------
// Canais (envios). Uma cobrança pode sair por vários canais oficiais do mesmo órgão; o cidadão aprova o conjunto
// e cada envio é executado e registrado separadamente.
// ---------------------------------------------------------------------------------------------

export type EstadoEnvio = "pendente" | "em_execucao" | "enviada" | "envio_incerto" | "falhou" | "cancelado";

interface ContatoDoOrgao { id: string; orgao_id: string; estado: string; nome_titular: string | null; tipo: TipoContato }

async function contatosValidos(banco: Banco, orgaoId: string, ids: string[]): Promise<ContatoDoOrgao[]> {
  const unicos = [...new Set(ids.filter(Boolean))].slice(0, 10);
  const out: ContatoDoOrgao[] = [];
  for (const id of unicos) {
    const [c] = await banco.todos<ContatoDoOrgao>("SELECT id, orgao_id, estado, nome_titular, tipo FROM contatos_oficiais WHERE id = ?", [id]);
    if (!c || c.orgao_id !== orgaoId) throw new CobrancaInvalida("Contato não pertence a esse órgão.");
    if (c.estado === "invalido") throw new CobrancaInvalida("Esse contato foi marcado como inválido.");
    out.push(c);
  }
  return out;
}

async function gravarCanais(banco: Banco, cobrancaId: string, contatos: ContatoDoOrgao[]) {
  // mantém envios já concluídos; troca só os pendentes
  await banco.executar("DELETE FROM cobranca_envios WHERE cobranca_id = ? AND estado = 'pendente'", [cobrancaId]);
  for (const c of contatos) {
    await banco.executar("INSERT OR IGNORE INTO cobranca_envios (id, cobranca_id, contato_id) VALUES (?, ?, ?)", [novoId("env"), cobrancaId, c.id]);
  }
  await banco.executar("UPDATE cobrancas SET contato_id = ? WHERE id = ?", [contatos[0]?.id ?? null, cobrancaId]);
}

/** Cria o rascunho. Pode ser chamado pelo cidadão ou pelo agente dele (escopo "preparar"). */
export async function prepararCobranca(banco: Banco, usuarioId: string, ator: string, p: {
  orgao_id: string; cargo: Cargo; motivo: Motivo; investigacao_id?: string; pedido_id?: string; contato_id?: string; contato_ids?: string[];
}) {
  if (!CARGOS.includes(p.cargo)) throw new CobrancaInvalida("Cargo inválido.");
  if (!MOTIVOS.includes(p.motivo)) throw new CobrancaInvalida("Motivo inválido.");
  const o = await nomeOrgao(banco, p.orgao_id);
  await banco.executar("INSERT OR IGNORE INTO usuarios (id, municipio_ibge) VALUES (?, ?)", [usuarioId, o.municipio_ibge]);
  const contatos = await contatosValidos(banco, p.orgao_id, [...(p.contato_ids ?? []), ...(p.contato_id ? [p.contato_id] : [])]);
  const titular = contatos.find((c) => c.nome_titular)?.nome_titular ?? null;
  const ref = p.pedido_id ?? p.investigacao_id ?? null;
  await limites(banco, usuarioId, p.orgao_id, p.cargo, p.motivo, ref);
  const r = await redigirCobranca(banco, usuarioId, { ...p, titular });
  const id = novoId("cob");
  await banco.executar(
    `INSERT INTO cobrancas (id, dono_id, municipio_ibge, orgao_id, cargo, motivo, investigacao_id, pedido_id, contato_id, assunto, texto, texto_curto, fundamentos, chave_idempotencia)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, usuarioId, o.municipio_ibge, p.orgao_id, p.cargo, p.motivo, p.investigacao_id ?? null, p.pedido_id ?? null, contatos[0]?.id ?? null,
      r.assunto, r.texto, r.texto_curto, JSON.stringify(r.fundamentos), novoId("idem")],
  );
  await gravarCanais(banco, id, contatos);
  await evento(banco, id, null, "rascunho", ator, "rascunho gerado a partir de dados com fonte");
  return obterCobranca(banco, usuarioId, id);
}

export async function obterCobranca(banco: Banco, usuarioId: string, id: string): Promise<Record<string, any>> {
  const [c] = await banco.todos<Record<string, any>>(
    `SELECT c.*, o.nome AS orgao, ct.tipo AS contato_tipo, ct.valor AS contato_valor, ct.estado AS contato_estado, ct.fonte_url AS contato_fonte
       FROM cobrancas c JOIN orgaos o ON o.id = c.orgao_id LEFT JOIN contatos_oficiais ct ON ct.id = c.contato_id
      WHERE c.id = ? AND c.dono_id = ?`, [id, usuarioId]);
  if (!c) throw new AcessoNegado("Cobrança não encontrada.");
  const eventos = await banco.todos("SELECT de_estado, para_estado, ator, nota, criado_em FROM cobranca_eventos WHERE cobranca_id = ? ORDER BY criado_em, rowid", [id]);
  const envios = await banco.todos<Record<string, any>>(
    `SELECT e.id, e.estado, e.executor, e.execucao_id, e.comprovante, e.enviado_em, e.contato_id, ct.tipo, ct.valor, ct.cargo, ct.fonte_url,
            ct.estado AS contato_estado, ct.nome_titular
       FROM cobranca_envios e JOIN contatos_oficiais ct ON ct.id = e.contato_id WHERE e.cobranca_id = ? ORDER BY e.criado_em, e.rowid`, [id]);
  return {
    ...c, fundamentos: JSON.parse(c.fundamentos), eventos,
    envios: envios.map((e) => ({ ...e, rotulo_tipo: ROTULO_TIPO[e.tipo as TipoContato], rotulo_cargo: ROTULO_CARGO[e.cargo as Cargo] })),
    rotulo_cargo: ROTULO_CARGO[c.cargo as Cargo], rotulo_motivo: ROTULO_MOTIVO[c.motivo as Motivo],
  };
}

export async function listarCobrancas(banco: Banco, usuarioId: string) {
  return banco.todos(
    `SELECT c.id, c.estado, c.assunto, c.cargo, c.motivo, c.atualizado_em, o.nome AS orgao,
            (SELECT COUNT(*) FROM cobranca_envios e WHERE e.cobranca_id = c.id) AS canais,
            (SELECT COUNT(*) FROM cobranca_envios e WHERE e.cobranca_id = c.id AND e.estado = 'enviada') AS enviados
       FROM cobrancas c JOIN orgaos o ON o.id = c.orgao_id
      WHERE c.dono_id = ? ORDER BY c.atualizado_em DESC LIMIT 200`, [usuarioId]);
}

async function transitar(banco: Banco, usuarioId: string, id: string, para: EstadoCobranca, ator: string, nota?: string, extra: Record<string, unknown> = {}) {
  const [c] = await banco.todos<{ estado: EstadoCobranca }>("SELECT estado FROM cobrancas WHERE id = ? AND dono_id = ?", [id, usuarioId]);
  if (!c) throw new AcessoNegado("Cobrança não encontrada.");
  if (!podeTransitarCobranca(c.estado, para)) throw new CobrancaInvalida(`Não é possível ir de "${c.estado}" para "${para}".`);
  const sets = Object.keys(extra).map((k) => `, ${k} = ?`).join("");
  await banco.executar(`UPDATE cobrancas SET estado = ?, atualizado_em = datetime('now')${sets} WHERE id = ? AND dono_id = ? AND estado = ?`,
    [para, ...Object.values(extra), id, usuarioId, c.estado]);
  await evento(banco, id, c.estado, para, ator, nota);
}

/**
 * Estado da cobrança a partir dos envios (depois de aprovada): algum em execução → em_execucao; algum incerto →
 * envio_incerto; algum enviado → enviada (outros canais ainda podem sair); todos falharam → falhou; senão aprovada.
 */
async function recalcular(banco: Banco, usuarioId: string, id: string, ator: string, nota?: string) {
  const [c] = await banco.todos<{ estado: EstadoCobranca; enviada_em: string | null }>("SELECT estado, enviada_em FROM cobrancas WHERE id = ? AND dono_id = ?", [id, usuarioId]);
  if (!c || ["rascunho", "cancelada", "respondida", "sem_resposta"].includes(c.estado)) return;
  const es = (await banco.todos<{ estado: EstadoEnvio; comprovante: string | null; enviado_em: string | null }>(
    "SELECT estado, comprovante, enviado_em FROM cobranca_envios WHERE cobranca_id = ? AND estado <> 'cancelado'", [id]));
  const tem = (x: EstadoEnvio) => es.some((e) => e.estado === x);
  const novo: EstadoCobranca = tem("em_execucao") ? "em_execucao" : tem("envio_incerto") ? "envio_incerto" : tem("enviada") ? "enviada"
    : es.length && es.every((e) => e.estado === "falhou") ? "falhou" : "aprovada";
  if (novo === c.estado) return;
  const primeiro = es.find((e) => e.estado === "enviada");
  await banco.executar("UPDATE cobrancas SET estado = ?, atualizado_em = datetime('now'), enviada_em = COALESCE(enviada_em, ?), comprovante = COALESCE(comprovante, ?) WHERE id = ? AND dono_id = ?",
    [novo, primeiro?.enviado_em ?? null, primeiro?.comprovante ?? null, id, usuarioId]);
  await evento(banco, id, c.estado, novo, ator, nota);
}

/** Troca os canais (só antes do envio). Pode ser feito pelo agente ("preparar"); se já estava aprovada, volta a rascunho. */
export async function definirCanais(banco: Banco, usuarioId: string, id: string, ator: string, contatoIds: string[]) {
  const c = await obterCobranca(banco, usuarioId, id);
  if (!["rascunho", "aprovada"].includes(c.estado) || c.envios.some((e: { estado: string }) => e.estado !== "pendente")) {
    throw new CobrancaInvalida("Os canais só podem mudar antes de qualquer envio.");
  }
  const contatos = await contatosValidos(banco, c.orgao_id, contatoIds);
  if (c.estado === "aprovada") await transitar(banco, usuarioId, id, "rascunho", ator, "canais alterados: precisa aprovar de novo");
  await gravarCanais(banco, id, contatos);
  if (!c.texto_curto) {
    // cobranças antigas (antes dos canais) não tinham a versão curta: gera a partir dos mesmos fatos
    const r = await redigirCobranca(banco, usuarioId, { motivo: c.motivo, orgao_id: c.orgao_id, cargo: c.cargo, investigacao_id: c.investigacao_id ?? undefined, pedido_id: c.pedido_id ?? undefined });
    await banco.executar("UPDATE cobrancas SET texto_curto = ? WHERE id = ? AND dono_id = ?", [r.texto_curto, id, usuarioId]);
  }
  return obterCobranca(banco, usuarioId, id);
}

/** Edição do texto (volta a rascunho se estava aprovada). */
export async function editarCobranca(banco: Banco, usuarioId: string, id: string, assunto: string, texto: string, contatoId?: string | null, textoCurto?: string) {
  const c = await obterCobranca(banco, usuarioId, id);
  if (!["rascunho", "aprovada"].includes(c.estado)) throw new CobrancaInvalida("Só é possível editar antes do envio.");
  const ruim = textoAdequado(`${assunto}\n${texto}\n${textoCurto ?? ""}`);
  if (ruim) throw new CobrancaInvalida(ruim);
  if (c.estado === "aprovada") await transitar(banco, usuarioId, id, "rascunho", `usuario:${usuarioId}`, "editada após aprovação");
  await banco.executar("UPDATE cobrancas SET assunto = ?, texto = ?, texto_curto = COALESCE(?, texto_curto), atualizado_em = datetime('now') WHERE id = ? AND dono_id = ?",
    [assunto.slice(0, 300), texto.slice(0, 20_000), textoCurto?.slice(0, 1500) ?? null, id, usuarioId]);
  if (contatoId) {
    const ids = [...new Set([contatoId, ...c.envios.map((e: { contato_id: string }) => e.contato_id)])];
    await gravarCanais(banco, id, await contatosValidos(banco, c.orgao_id, ids));
  }
  return obterCobranca(banco, usuarioId, id);
}

const PRECISA_CURTO: TipoContato[] = ["whatsapp", "rede_social", "telefone", "formulario"];

/**
 * Aprovação: SÓ o humano, pela interface (a API recusa token de agente). Exige ao menos um canal, todos verificados,
 * e mensagens assinadas (sem "[seu nome]"). A aprovação vale para os canais listados, e só para eles.
 */
export async function aprovarCobranca(banco: Banco, usuarioId: string, id: string) {
  const c = await obterCobranca(banco, usuarioId, id);
  const envios = c.envios.filter((e: { estado: string }) => e.estado === "pendente") as { valor: string; contato_estado: string; tipo: TipoContato }[];
  if (!envios.length) throw new CobrancaInvalida("Escolha o destino (ao menos um contato oficial) antes de aprovar.");
  const naoVerificado = envios.find((e) => e.contato_estado !== "verificado");
  if (naoVerificado) throw new CobrancaInvalida(`O contato ${naoVerificado.valor} ainda não foi verificado numa página oficial.`);
  if (/\[seu nome\]/i.test(c.texto)) throw new CobrancaInvalida("Assine a mensagem: troque [seu nome] pelo seu nome antes de aprovar.");
  if (envios.some((e) => PRECISA_CURTO.includes(e.tipo)) && !c.texto_curto?.trim()) throw new CobrancaInvalida("Escreva o texto curto (usado no WhatsApp, mensagem direta e telefone).");
  if (envios.some((e) => PRECISA_CURTO.includes(e.tipo)) && /\[seu nome\]/i.test(c.texto_curto ?? "")) {
    throw new CobrancaInvalida("Assine também a mensagem curta (WhatsApp/formulário): troque [seu nome] pelo seu nome.");
  }
  const ruim = textoAdequado(`${c.assunto}\n${c.texto}\n${c.texto_curto ?? ""}`);
  if (ruim) throw new CobrancaInvalida(ruim);
  await transitar(banco, usuarioId, id, "aprovada", `usuario:${usuarioId}`,
    `aprovada pelo cidadão para: ${envios.map((e) => `${ROTULO_TIPO[e.tipo]} ${e.valor}`).join("; ")}`, { aprovada_em: new Date().toISOString() });
  return obterCobranca(banco, usuarioId, id);
}

export async function cancelarCobranca(banco: Banco, usuarioId: string, id: string) {
  const c = await obterCobranca(banco, usuarioId, id);
  if (c.envios.some((e: { estado: string }) => ["em_execucao", "envio_incerto"].includes(e.estado))) {
    throw new CobrancaInvalida("Há um envio em andamento ou incerto: confirme o resultado antes de cancelar.");
  }
  await transitar(banco, usuarioId, id, "cancelada", `usuario:${usuarioId}`);
  await banco.executar("UPDATE cobranca_envios SET estado = 'cancelado', atualizado_em = datetime('now') WHERE cobranca_id = ? AND estado = 'pendente'", [id]);
  return obterCobranca(banco, usuarioId, id);
}

export interface TarefaAgente {
  cobranca_id: string;
  envio_id: string;
  execucao_id: string;
  canal: Exclude<TipoContato, "telefone">;
  destino: string;
  abrir_url: string;
  fonte_do_destino: string;
  assunto: string;
  corpo: string;
  /** Versão curta, para formulários com limite de caracteres. */
  texto_curto?: string | null;
  passos: string[];
  regras: string[];
  outros_canais_pendentes: number;
  informar_resultado: { metodo: "POST"; caminho: string; corpo: { execucao_id: string; resultado: "enviada | falhou | envio_incerto"; comprovante: string } };
}

const REGRAS_GERAIS = [
  "Não altere o texto nem o destinatário. Se algo precisar mudar, pare e peça ao cidadão para editar no Sentinela.",
  "Use só as contas do PRÓPRIO cidadão, já abertas no navegador dele. Nunca digite senha, CPF, código de verificação nem resolva captcha: peça ao cidadão.",
  "Mostre a mensagem pronta e peça confirmação explícita (\"posso enviar?\"). Só envie depois de um SIM.",
  "Se não tiver certeza de que foi enviado (tela travou, erro ambíguo), informe 'envio_incerto' — nunca reenvie por conta própria.",
  "Nada de comentário ou post público: só mensagem direta ou canal oficial de atendimento.",
];

function passosDoCanal(tipo: TipoContato, destino: string): { abrir: string; passos: string[]; usarCurto: boolean } {
  switch (tipo) {
    case "email": return { abrir: "https://mail.google.com/mail/u/0/#inbox?compose=new", usarCurto: false, passos: [
      "Abra o e-mail do PRÓPRIO cidadão (a conta que ele já usa; ex.: Gmail) e comece uma mensagem nova.",
      `Preencha "Para" com ${destino}, o assunto e o corpo EXATAMENTE como na tarefa, digitando nos campos (não use links com o texto na URL).`,
      "Mostre a mensagem ao cidadão e espere o SIM. Então clique em Enviar.",
      "Comprovante: horário e destinatário da mensagem na pasta Enviados.",
    ] };
    case "formulario": return { abrir: destino, usarCurto: false, passos: [
      `Abra o formulário oficial ${destino}.`,
      "Se pedir login (ex.: gov.br), peça ao cidadão para entrar ele mesmo.",
      "Preencha assunto/tipo de manifestação e o campo de mensagem com o CORPO. Se o campo tiver limite de caracteres menor que o corpo, use o TEXTO CURTO.",
      "Nome, CPF, e-mail, endereço e captcha: o cidadão preenche/resolve. Você não digita dados pessoais.",
      "Mostre o formulário preenchido e espere o SIM antes de clicar em Enviar/Registrar.",
      "Comprovante: o número de protocolo/manifestação exibido pelo site (copie exatamente).",
    ] };
    case "whatsapp": return { abrir: `https://web.whatsapp.com/send?phone=${numeroInternacional(destino)}`, usarCurto: true, passos: [
      `Abra https://web.whatsapp.com/send?phone=${numeroInternacional(destino)} (sem texto na URL).`,
      "Se aparecer o QR code, peça ao cidadão para ler com o celular dele (é o WhatsApp DELE).",
      "Digite o TEXTO CURTO na caixa de mensagem, sem enviar.",
      "Mostre ao cidadão e espere o SIM. Então pressione Enter.",
      "Comprovante: horário da mensagem e o tique de enviada.",
    ] };
    case "rede_social": return { abrir: destino, usarCurto: true, passos: [
      `Abra o perfil oficial ${destino} com a conta do cidadão (se não estiver logado, ele entra).`,
      "Use o botão de MENSAGEM DIRETA (Mensagem/Message). Nunca comente em post nem publique nada.",
      "Digite o TEXTO CURTO, mostre ao cidadão e espere o SIM antes de enviar.",
      "Comprovante: horário da mensagem enviada.",
    ] };
    default: throw new CobrancaInvalida("Telefone é canal manual: o cidadão liga e usa o roteiro (texto curto) da tela da cobrança.");
  }
}

/**
 * O agente "pega" um envio aprovado para executar (o indicado ou o próximo pendente). Idempotente: se o envio já está
 * com uma execução em andamento, devolve o mesmo execucao_id; envio concluído nunca é executado de novo.
 */
export async function pegarTarefa(banco: Banco, usuarioId: string, id: string, executor: string, envioId?: string): Promise<TarefaAgente> {
  const c = await obterCobranca(banco, usuarioId, id);
  if (c.estado === "rascunho") throw new CobrancaInvalida("A cobrança ainda não foi aprovada pelo cidadão na interface.");
  if (["cancelada", "respondida", "sem_resposta"].includes(c.estado)) throw new CobrancaInvalida(`Cobrança em "${c.estado}": não há o que executar.`);
  const envios = c.envios as { id: string; estado: EstadoEnvio; tipo: TipoContato; valor: string; fonte_url: string; execucao_id: string | null }[];
  const automaticos = envios.filter((e) => e.tipo !== "telefone");
  const e = envioId
    ? envios.find((x) => x.id === envioId)
    : automaticos.find((x) => x.estado === "em_execucao") ?? automaticos.find((x) => x.estado === "pendente");
  if (!e) throw new CobrancaInvalida(envioId ? "Envio não encontrado nessa cobrança." : "Não há envio pendente para o agente nessa cobrança.");
  const canal = passosDoCanal(e.tipo, e.valor); // recusa telefone
  let execucao = e.execucao_id;
  if (e.estado === "pendente") {
    execucao = novoId("exe");
    await banco.executar("UPDATE cobranca_envios SET estado = 'em_execucao', executor = ?, execucao_id = ?, atualizado_em = datetime('now') WHERE id = ? AND estado = 'pendente'",
      [executor, execucao, e.id]);
    await banco.executar("UPDATE cobrancas SET executor = ?, execucao_id = ? WHERE id = ?", [executor, execucao, id]);
    await recalcular(banco, usuarioId, id, executor, `${ROTULO_TIPO[e.tipo]} ${e.valor}: tarefa entregue ao executor`);
  } else if (e.estado !== "em_execucao") {
    throw new CobrancaInvalida(`Esse envio está "${e.estado}": não há o que executar.`);
  }
  return {
    cobranca_id: id, envio_id: e.id, execucao_id: execucao!, canal: e.tipo as TarefaAgente["canal"], destino: e.valor, abrir_url: canal.abrir,
    fonte_do_destino: e.fonte_url, assunto: c.assunto, corpo: canal.usarCurto ? (c.texto_curto ?? c.texto) : c.texto,
    ...(canal.usarCurto ? {} : { texto_curto: c.texto_curto }),
    passos: canal.passos, regras: REGRAS_GERAIS,
    outros_canais_pendentes: automaticos.filter((x) => x.id !== e.id && x.estado === "pendente").length,
    informar_resultado: { metodo: "POST", caminho: `/api/cobrancas/${id}/resultado`, corpo: { execucao_id: execucao!, resultado: "enviada | falhou | envio_incerto", comprovante: "texto curto" } },
  };
}

/**
 * Resultado de um envio (agente: pelo execucao_id; cidadão: pelo envio_id ou o único em aberto), ou
 * resposta à cobrança inteira (só cidadão: respondida / sem_resposta). "repetir" (só cidadão) devolve um envio que
 * falhou para a fila.
 */
export async function registrarResultado(banco: Banco, usuarioId: string, id: string, ator: string, r: {
  resultado: "enviada" | "falhou" | "envio_incerto" | "respondida" | "sem_resposta" | "repetir"; comprovante?: string; execucao_id?: string; envio_id?: string; humano: boolean;
}) {
  const c = await obterCobranca(banco, usuarioId, id);
  if (r.resultado === "respondida" || r.resultado === "sem_resposta") {
    if (!r.humano) throw new CobrancaInvalida("Só o cidadão marca se houve resposta.");
    await transitar(banco, usuarioId, id, r.resultado, ator, r.comprovante?.slice(0, 1000));
    return obterCobranca(banco, usuarioId, id);
  }
  if (c.estado === "rascunho" || c.estado === "cancelada") throw new CobrancaInvalida("A cobrança não está aprovada.");
  const envios = c.envios as { id: string; estado: EstadoEnvio; execucao_id: string | null; tipo: TipoContato; valor: string }[];
  let e: (typeof envios)[number] | undefined;
  if (!r.humano) {
    e = envios.find((x) => r.execucao_id && x.execucao_id === r.execucao_id);
    if (!e) {
      const emAndamento = envios.find((x) => x.estado === "em_execucao");
      throw new CobrancaInvalida(emAndamento ? "execucao_id não confere com a tarefa em andamento." : "Pegue a tarefa antes de informar o envio.");
    }
    if (e.estado === "envio_incerto") throw new CobrancaInvalida("Envio incerto: só o cidadão pode confirmar se foi enviado.");
    if (e.estado !== "em_execucao") throw new CobrancaInvalida(`Esse envio já está "${e.estado}".`);
    if (r.resultado === "repetir") throw new CobrancaInvalida("Só o cidadão decide repetir um envio.");
  } else {
    const abertos = envios.filter((x) => ["pendente", "em_execucao", "envio_incerto", "falhou"].includes(x.estado));
    e = r.envio_id ? envios.find((x) => x.id === r.envio_id)
      : abertos.filter((x) => x.estado !== "pendente").length === 1 ? abertos.find((x) => x.estado !== "pendente") : abertos.length === 1 ? abertos[0] : undefined;
    if (!e) throw new CobrancaInvalida("Diga qual canal (envio_id).");
    if (r.resultado === "repetir") {
      if (e.estado !== "falhou") throw new CobrancaInvalida("Só um envio que falhou pode ser repetido.");
    } else if (!["pendente", "em_execucao", "envio_incerto", "falhou"].includes(e.estado)) {
      throw new CobrancaInvalida(`Esse envio já está "${e.estado}".`);
    }
    if (r.resultado === "envio_incerto") throw new CobrancaInvalida("Confirme se foi enviada ou não.");
  }
  const novo: EstadoEnvio = r.resultado === "repetir" ? "pendente" : r.resultado;
  const comp = r.comprovante?.slice(0, 1000) ?? null;
  await banco.executar(
    `UPDATE cobranca_envios SET estado = ?, comprovante = COALESCE(?, comprovante), atualizado_em = datetime('now'),
       enviado_em = CASE WHEN ? = 'enviada' THEN datetime('now') ELSE enviado_em END,
       executor = COALESCE(executor, ?), execucao_id = CASE WHEN ? = 'pendente' THEN NULL ELSE execucao_id END
     WHERE id = ?`,
    [novo, comp, novo, r.humano ? "manual" : ator, novo, e.id]);
  await evento(banco, id, c.estado, c.estado, ator, `${ROTULO_TIPO[e.tipo]} ${e.valor}: ${e.estado} → ${novo}${comp ? ` (${comp})` : ""}`);
  await recalcular(banco, usuarioId, id, ator);
  return obterCobranca(banco, usuarioId, id);
}

/** Links para o envio manual pelo próprio cidadão (abertos no navegador DELE). */
export function linkMailto(destino: string, assunto: string, corpo: string): string {
  return `mailto:${encodeURIComponent(destino)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}
export function linkManual(tipo: TipoContato, destino: string, assunto: string, texto: string, textoCurto: string | null): string | null {
  if (tipo === "email") return linkMailto(destino, assunto, texto);
  if (tipo === "whatsapp") return `https://wa.me/${numeroInternacional(destino)}?text=${encodeURIComponent(textoCurto ?? texto)}`;
  if (tipo === "telefone") return `tel:+${numeroInternacional(destino)}`;
  return destino; // formulário / perfil oficial: abre a página; o texto é copiado
}
