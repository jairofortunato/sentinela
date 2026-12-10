/**
 * PublicationGateway: nada sai da área privada sem passar por aqui.
 * Remove dados pessoais de pessoa física (LGPD) mantendo o que é público por natureza (CNPJ, valores,
 * nomes de órgãos). É conservador: na dúvida, remove. A revisão humana do Acervo é a segunda barreira.
 */
export interface Saneamento { texto: string; remocoes: Record<string, number>; }

const REGRAS: [string, RegExp, string][] = [
  ["email", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail removido]"],
  ["cpf", /(?<![\d./])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d/])/g, "[CPF removido]"],
  ["banco", /\b(ag[êe]ncia|ag\.?|conta(?:\s+corrente)?|c\/c|pix)\s*(?:n[º°o.]*\s*)?[:\s]\s*[\w.\-@]{3,}/gi, "[dado bancário removido]"],
  ["rg", /\b(RG|R\.G\.|identidade)\s*(?:n[º°o.]*\s*)?[:\s]?\s*[\d.\-]{5,}[\dXx]?/gi, "[RG removido]"],
  // exige separador antes dos 4 últimos dígitos para não apagar números de processo/empenho
  ["telefone", /(?<![\d/.-])(?:\+?55\s?)?(?:\(\d{2}\)\s?|\d{2}\s)?9?\d{4}[-\s]\d{4}(?![\d/])/g, "[telefone removido]"],
];

export function sanearParaPublicacao(texto: string): Saneamento {
  const remocoes: Record<string, number> = {};
  let t = texto;
  for (const [tipo, re, subst] of REGRAS) {
    t = t.replace(re, () => { remocoes[tipo] = (remocoes[tipo] ?? 0) + 1; return subst; });
  }
  return { texto: t, remocoes };
}
