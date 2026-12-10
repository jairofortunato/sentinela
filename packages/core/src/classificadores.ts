/**
 * Classificadores determinísticos de empenhos por histórico.
 * `shows` é um porte fiel do classificador do levantamento de shows da AMREC (levantamento AMREC, 2026-12-01):
 * SHOW = cachê de artista/atração; ESTRUTURA = palco/som/luz de evento; DUVIDA = conferir à mão; FORA = não é show.
 * As correções manuais do legado (ajustes.csv) ainda não foram importadas: casos DUVIDA ficam separados.
 */
export type ClasseShow = "SHOW" | "ESTRUTURA" | "DUVIDA" | "FORA";
export const VERSAO_CLASSIFICADOR_SHOWS = "shows-1.0 (porte de shows_amrec/classifica.py)";

const nz = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\x00-\x7f]/g, "");

const ART = String.raw`(banda|bandas|dupla|grupo musical|grupo|cantor|cantora|artista|artistas|musico|musicos|trio|orquestra|dj|humorista|atracao|atracoes|coral|gaiteiro|sanfoneir\w+)`;
const SHOW = new RegExp(
  String.raw`\bshows?\b|apresentac\w+ (artistic|musica|cultural|d[aeo]s? ` + ART + String.raw`)|atrac\w+ (artistic|nacion|musica|regiona)|` +
  String.raw`contratac\w+ (artistic\w* )?(d[aeo]s? )?` + ART + String.raw`\b|servico\w* artistic|\bcache\b|stand[- ]?up|animacao musical|musica ao vivo|` +
  String.raw`\bbaile\b.*\b(banda|musical)|\b(banda|dupla|cantor|cantora|grupo musical)\b.{0,160}\b(festa|evento|aniversario|natal|reveillon|carnaval|rodeio|festival)|` +
  String.raw`\b(banda|dupla|cantor|cantora|grupo musical|grupo)\b.{0,60}\bapresentac|espetaculo (artistic|music|teatral|natalin|de natal)`,
);
const ESTR = new RegExp(
  String.raw`\bpalco|sonorizac|iluminacao (cenic|profission|de palco)|\btendas?\b|camarim|camarins|banheiros? quimic|telao|painel de led|` +
  String.raw`trelica|box truss|grade de protec|pirotec|fogos de artific|estrutura para (o |a )?(evento|festa|festival)`,
);
const FORA = new RegExp(
  String.raw`banda larga|monitoramento|vigilancia|iluminacao publica|\blinks?\b|internet|fanfarra|uniforme|instrumentos? musica|oficina|transferencia de recursos|dupla face|cabine dupla|porta dupla|` +
  String.raw`folha dupla|polia dupla|show ?room|chamamento publico|edital de (chamamento|selecao|premiacao)|premiacao|paulo gustavo|aldir blanc|pnab|` +
  String.raw`\baulas?\b|professor|instrutor|oficineir|subvencao|termo de fomento|termo de colaboracao|\bcursos?\b|capacitac|palestra|concessao de diaria|viagem|\btransporte\b|infraestrutura|baquetas|aquarela|coreograf|monumento|busto|patrocin|coffee|tombo da polenta`,
);
const EVENTO = /festa|festival|evento|aniversario|natal|reveillon|carnaval|rodeio|emancipac|festiv|feira|expo|show|veraneio|verao|temporada/;
const CACHE_FORTE = new RegExp(
  String.raw`apresentac\w+ (artistic|musica)|contratac\w+ (artistic\w* )?(d[aeo]s? )?` + ART + String.raw`\b|atrac\w+ (artistic|nacion)|\bcache\b`,
);

export function classificarShow(historico: string | null): ClasseShow {
  const t = nz(historico);
  const s = SHOW.test(t), e = ESTR.test(t), f = FORA.test(t);
  if (s && !f) return e && !CACHE_FORTE.test(t) ? "ESTRUTURA" : "SHOW";
  if (e && !f && EVENTO.test(t)) return "ESTRUTURA";
  if (s || (e && EVENTO.test(t))) return "DUVIDA";
  return "FORA";
}

export const CLASSIFICADORES = {
  shows: { versao: VERSAO_CLASSIFICADOR_SHOWS, aceitar: (h: string | null) => classificarShow(h) === "SHOW", duvida: (h: string | null) => classificarShow(h) === "DUVIDA" },
} as const;
export type Categoria = keyof typeof CLASSIFICADORES;
