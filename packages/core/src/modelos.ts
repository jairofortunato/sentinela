/**
 * ModelRouter: papéis → modelos. O resto da aplicação só conhece o PAPEL; o administrador
 * troca o modelo de cada papel na tabela `configuracoes` (chave `modelo:<papel>`), sem mudar código.
 *
 * IDs verificados no catálogo da Cloudflare em 2026-12-02 (docs/cloudflare-stack.md).
 * Modelos externos (Claude, GPT, Gemini) passam pelo AI Gateway com Unified Billing;
 * só ficam disponíveis quando o gateway e os créditos estiverem configurados.
 */
export const PAPEIS = [
  "economico", "extrator", "classificador", "analista", "investigador", "programador", "revisor", "multimodal", "embeddings",
] as const;
export type Papel = (typeof PAPEIS)[number];

export interface ModeloConfig {
  id: string;                    // id aceito por createAI (Workers AI "@cf/..." ou catálogo do AI Gateway "anthropic/...")
  preco_entrada_usd_m: number;   // US$ por milhão de tokens de entrada
  preco_saida_usd_m: number;
  externo: boolean;              // true = exige AI Gateway + créditos
  fallback?: string[];
}

export const PADRAO: Record<Papel, ModeloConfig> = {
  economico:     { id: "@cf/ibm-granite/granite-4.0-h-micro", preco_entrada_usd_m: 0.017, preco_saida_usd_m: 0.112, externo: false },
  extrator:      { id: "@cf/zai-org/glm-4.7-flash", preco_entrada_usd_m: 0.0605, preco_saida_usd_m: 0.40, externo: false },
  classificador: { id: "@cf/zai-org/glm-4.7-flash", preco_entrada_usd_m: 0.0605, preco_saida_usd_m: 0.40, externo: false },
  analista:      { id: "@cf/openai/gpt-oss-120b", preco_entrada_usd_m: 0.35, preco_saida_usd_m: 0.75, externo: false },
  // Investigador: Claude via AI Gateway quando houver créditos; até lá, cai para o gpt-oss-120b do Workers AI.
  investigador:  { id: "anthropic/claude-sonnet-5.5", preco_entrada_usd_m: 3, preco_saida_usd_m: 15, externo: true, fallback: ["@cf/openai/gpt-oss-120b"] },
  programador:   { id: "anthropic/claude-opus-5.5", preco_entrada_usd_m: 15, preco_saida_usd_m: 75, externo: true },
  revisor:       { id: "@cf/openai/gpt-oss-120b", preco_entrada_usd_m: 0.35, preco_saida_usd_m: 0.75, externo: false },
  multimodal:    { id: "@cf/google/gemma-4-26b-a4b-it", preco_entrada_usd_m: 0.10, preco_saida_usd_m: 0.30, externo: false },
  embeddings:    { id: "@cf/baai/bge-m3", preco_entrada_usd_m: 0.0118, preco_saida_usd_m: 0, externo: false },
};

/** Resolve o modelo de um papel, aplicando sobrescritas do admin e a disponibilidade do gateway. */
export function resolverModelo(
  papel: Papel,
  sobrescritas: Partial<Record<Papel, Partial<ModeloConfig>>> = {},
  gatewayDisponivel = false,
): ModeloConfig {
  const base = { ...PADRAO[papel], ...(sobrescritas[papel] ?? {}) } as ModeloConfig;
  if (base.externo && !gatewayDisponivel) {
    const alt = base.fallback?.[0];
    if (!alt) throw new Error(`O papel "${papel}" exige o AI Gateway, que ainda não está configurado.`);
    const local = Object.values(PADRAO).find((m) => m.id === alt);
    return local ? { ...local } : { id: alt, preco_entrada_usd_m: 0, preco_saida_usd_m: 0, externo: false };
  }
  return base;
}

/** Custo em milionésimos de dólar (inteiro), para somar sem erro de arredondamento. */
export function custoMicroUsd(m: ModeloConfig, tokensEntrada: number, tokensSaida: number): number {
  return Math.ceil(tokensEntrada * m.preco_entrada_usd_m + tokensSaida * m.preco_saida_usd_m);
}
