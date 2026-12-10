/**
 * Contatos oficiais para cobrança. Regra: o contato só serve para envio se for INSTITUCIONAL (domínio público)
 * e se aparecer numa página de domínio oficial. Nada de e-mail pessoal, rede social ou contato vindo de busca
 * sem fonte. Quem acha o contato pode ser qualquer agente (Claude in Chrome, outro modelo, o próprio cidadão):
 * o servidor confere sozinho baixando a página citada.
 */
import type { Banco } from "./banco.ts";
import { novoId } from "./seguranca.ts";

export const CARGOS = ["prefeito", "gabinete", "ouvidoria", "controle_interno", "sic", "presidente_camara", "vereador", "camara", "outro"] as const;
export type Cargo = (typeof CARGOS)[number];
export const ROTULO_CARGO: Record<Cargo, string> = {
  prefeito: "Prefeito(a)", gabinete: "Gabinete do(a) Prefeito(a)", ouvidoria: "Ouvidoria", controle_interno: "Controladoria / Controle Interno",
  sic: "Serviço de Informação ao Cidadão (SIC)", presidente_camara: "Presidência da Câmara", vereador: "Vereador(a)", camara: "Câmara Municipal", outro: "Outro",
};

/** Sufixos de domínio público no Brasil (governo, legislativo, MP, judiciário, defensoria, tribunais de contas). */
const SUFIXOS_OFICIAIS = [".gov.br", ".leg.br", ".mp.br", ".jus.br", ".def.br", ".tc.br"];

export function dominioOficial(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return SUFIXOS_OFICIAIS.some((s) => h.endsWith(s));
}

export function urlOficial(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && dominioOficial(u.hostname);
  } catch { return false; }
}

export function emailInstitucional(email: string): boolean {
  const m = /^[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})$/.exec(email.trim());
  return !!m && dominioOficial(m[1]!);
}

export class ContatoInvalido extends Error {}

export const TIPOS_CONTATO = ["email", "formulario", "whatsapp", "rede_social", "telefone"] as const;
export type TipoContato = (typeof TIPOS_CONTATO)[number];
export const ROTULO_TIPO: Record<TipoContato, string> = {
  email: "E-mail", formulario: "Formulário (ouvidoria, fale conosco, e-SIC)", whatsapp: "WhatsApp oficial",
  rede_social: "Mensagem direta ao perfil oficial", telefone: "Telefone",
};

/** Redes em que aceitamos MENSAGEM DIRETA ao perfil oficial (nunca comentário ou post público). */
const REDES = ["instagram.com", "facebook.com", "x.com", "twitter.com", "threads.net", "linkedin.com", "youtube.com"];
export function perfilRede(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    return u.protocol === "https:" && REDES.includes(h) && u.pathname.replace(/\/+$/, "").length > 1;
  } catch { return false; }
}
/** "instagram.com/prefeituradecriciuma" — como o link costuma aparecer no HTML da página oficial. */
const semProtocolo = (url: string) => {
  const u = new URL(url);
  return (u.hostname.replace(/^(www|m)\./, "") + u.pathname.replace(/\/+$/, "")).toLowerCase();
};

/** Telefone/WhatsApp: só dígitos, com DDI 55 quando faltar (formato do link do WhatsApp). */
export function numeroInternacional(v: string): string {
  const d = v.replace(/\D/g, "");
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

/** Páginas onde um agente deve procurar contatos (portal do órgão). Nunca inventa e-mail. */
export async function ondeProcurar(banco: Banco, municipio: number) {
  return banco.todos<{ id: string; nome: string; site_oficial: string | null; canal_lai_url: string | null }>(
    "SELECT id, nome, site_oficial, canal_lai_url FROM orgaos WHERE municipio_ibge = ? ORDER BY id", [municipio]);
}

export async function listarContatos(banco: Banco, municipio: number, cargo?: string) {
  return banco.todos(
    `SELECT c.id, c.orgao_id, o.nome AS orgao, c.cargo, c.nome_titular, c.tipo, c.valor, c.fonte_url, c.estado, c.verificado_por, c.verificado_em
       FROM contatos_oficiais c JOIN orgaos o ON o.id = c.orgao_id
      WHERE o.municipio_ibge = ? AND c.estado <> 'invalido'${cargo ? " AND c.cargo = ?" : ""}
      ORDER BY c.estado = 'verificado' DESC, c.cargo`,
    cargo ? [municipio, cargo] : [municipio],
  );
}

/** Normaliza texto de página para achar o contato mesmo com ofuscação comum ("[at]", "(arroba)"). */
function normalizarPagina(html: string): string {
  return html
    .replace(/&#64;|&commat;|\s*\[\s*(?:at|arroba)\s*\]\s*|\s*\(\s*(?:at|arroba)\s*\)\s*/gi, "@")
    .replace(/&#46;|\s*\[\s*(?:dot|ponto)\s*\]\s*/gi, ".")
    .toLowerCase();
}

export type BuscarPagina = (url: string) => Promise<string>;
export const buscarPaginaPadrao: BuscarPagina = async (url) => {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (sentinela-dados-abertos)" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!urlOficial(r.url || url)) throw new Error("a página redirecionou para fora de um domínio oficial");
  return (await r.text()).slice(0, 2_000_000);
};

export interface PropostaContato { orgao_id: string; cargo: Cargo; tipo: TipoContato; valor: string; fonte_url: string; nome_titular?: string }

/**
 * Registra um contato achado por pessoa ou agente. Se a página oficial citada contém o valor, o contato fica
 * 'verificado' automaticamente; se não der para conferir (página dinâmica, fora do ar), fica 'proposto' e um
 * admin confere. Contato fora de domínio oficial é recusado.
 */
export async function proporContato(banco: Banco, quem: string, p: PropostaContato, buscar: BuscarPagina = buscarPaginaPadrao) {
  if (!CARGOS.includes(p.cargo)) throw new ContatoInvalido("Cargo inválido.");
  if (!TIPOS_CONTATO.includes(p.tipo)) throw new ContatoInvalido("Tipo de contato inválido.");
  const valor = p.valor.trim();
  if (!urlOficial(p.fonte_url)) throw new ContatoInvalido("A fonte precisa ser uma página de domínio oficial (.gov.br, .leg.br, .mp.br, .jus.br...).");
  if (p.tipo === "email" && !emailInstitucional(valor)) throw new ContatoInvalido("Só e-mails institucionais (domínio oficial) podem ser usados para cobrança.");
  // Formulário pode estar num sistema terceirizado (ex.: ouvidoria hospedada por fornecedor), DESDE QUE o site oficial
  // aponte para ele: a página oficial citada precisa conter o link. Sem isso, nunca fica verificado.
  if (p.tipo === "formulario" && !/^https:\/\/[^\s]+$/i.test(valor)) throw new ContatoInvalido("Informe o endereço (https://…) do formulário.");
  if ((p.tipo === "telefone" || p.tipo === "whatsapp") && !/^[\d\s()+-]{8,20}$/.test(valor)) throw new ContatoInvalido("Número inválido.");
  if (p.tipo === "rede_social" && !perfilRede(valor)) {
    throw new ContatoInvalido("Informe o endereço do perfil oficial (Instagram, Facebook, X, Threads, LinkedIn ou YouTube), copiado do site oficial.");
  }
  const [o] = await banco.todos<{ id: string }>("SELECT id FROM orgaos WHERE id = ?", [p.orgao_id]);
  if (!o) throw new ContatoInvalido("Órgão desconhecido.");

  let estado: "verificado" | "proposto" = "proposto";
  let nota = "";
  try {
    const pagina = normalizarPagina(await buscar(p.fonte_url));
    let achou: boolean;
    if (p.tipo === "telefone" || p.tipo === "whatsapp") {
      // compara só dígitos; aceita o número com ou sem o DDI 55
      const digitos = pagina.replace(/\D/g, "");
      const n = valor.replace(/\D/g, "");
      achou = digitos.includes(n) || (n.startsWith("55") && digitos.includes(n.slice(2)));
    } else if (p.tipo === "rede_social" || p.tipo === "formulario") {
      achou = pagina.includes(valor.toLowerCase()) || pagina.includes(semProtocolo(valor));
    } else {
      achou = pagina.includes(valor.toLowerCase());
    }
    if (achou) estado = "verificado"; else nota = "o valor não aparece no conteúdo baixado da página";
  } catch (e) {
    nota = `não foi possível baixar a página: ${(e as Error).message}`;
  }
  const id = novoId("ctt");
  await banco.executar(
    `INSERT INTO contatos_oficiais (id, orgao_id, cargo, nome_titular, tipo, valor, fonte_url, estado, verificado_por, verificado_em, proposto_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (orgao_id, cargo, tipo, valor) DO UPDATE SET fonte_url = excluded.fonte_url,
       estado = CASE WHEN contatos_oficiais.estado = 'verificado' THEN 'verificado' ELSE excluded.estado END,
       verificado_por = COALESCE(contatos_oficiais.verificado_por, excluded.verificado_por),
       verificado_em = COALESCE(contatos_oficiais.verificado_em, excluded.verificado_em)`,
    [id, p.orgao_id, p.cargo, p.nome_titular?.slice(0, 200) ?? null, p.tipo, valor, p.fonte_url, estado,
      estado === "verificado" ? "sistema:pagina-oficial" : null, estado === "verificado" ? new Date().toISOString() : null, quem],
  );
  const [c] = await banco.todos<{ id: string; estado: string }>(
    "SELECT id, estado FROM contatos_oficiais WHERE orgao_id = ? AND cargo = ? AND tipo = ? AND valor = ?", [p.orgao_id, p.cargo, p.tipo, valor]);
  return { ...c!, nota: nota || (c!.estado === "verificado" ? "conferido na página oficial" : "aguardando conferência de um admin") };
}

/** Admin confere manualmente (ex.: página que só renderiza com JavaScript). */
export async function decidirContato(banco: Banco, id: string, decisao: "verificar" | "invalidar", quem: string) {
  await banco.executar("UPDATE contatos_oficiais SET estado = ?, verificado_por = ?, verificado_em = datetime('now') WHERE id = ?",
    [decisao === "verificar" ? "verificado" : "invalido", quem, id]);
  await banco.executar("INSERT INTO auditoria (id, ator, acao, alvo) VALUES (?, ?, ?, ?)", [novoId("aud"), quem, `contato.${decisao}`, id]);
}

export async function contatosPendentes(banco: Banco) {
  return banco.todos(`SELECT c.*, o.nome AS orgao FROM contatos_oficiais c JOIN orgaos o ON o.id = c.orgao_id WHERE c.estado = 'proposto' ORDER BY c.criado_em LIMIT 100`);
}
