/**
 * Conteúdo externo (históricos de empenho, PDFs, páginas, e-mails) é DADO, nunca instrução.
 * Antes de entrar no contexto do modelo, é envolvido num marcador e tem tentativas óbvias
 * de fechar o marcador neutralizadas. Isso reduz, mas não elimina, prompt injection:
 * as permissões das ferramentas continuam sendo a barreira real.
 */
export function comoDadoNaoConfiavel(origem: string, conteudo: string, max = 20_000): string {
  const limpo = conteudo.slice(0, max).replace(/<\/?dados_externos[^>]*>/gi, "[marcador removido]");
  return `<dados_externos origem="${origem.replace(/"/g, "'")}">\n${limpo}\n</dados_externos>`;
}

/** Mascara CPF completo (###.###.###-##) que eventualmente venha da fonte. */
export function mascararCpf(texto: string): string {
  // pontuado (aceita erro de digitação com 3 dígitos finais) ou só números
  return texto
    .replace(/(?<!\d)(\d{3})\.(\d{3})\.(\d{3})-?\d{2,3}(?!\d)/g, "***.$2.$3-**")
    .replace(/(?<!\d)(\d{3})(\d{3})(\d{3})-?(\d{2})(?!\d)/g, "***.$2.$3-**");
}

/** Identificador aleatório não previsível. */
export function novoId(prefixo: string): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return `${prefixo}_${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}
