/**
 * Escolha do provedor por variáveis de ambiente (para quem clona o repositório):
 *   SENTINELA_IA_PROVEDOR = anthropic | openai-compativel | nenhum
 *   SENTINELA_IA_MODELO   = ex.: claude-opus-5-5, llama3.1, qwen2.5:14b, gpt-4.1-mini...
 *   SENTINELA_IA_URL      = base do endpoint compatível (ex.: http://localhost:11434/v1 para Ollama)
 *   SENTINELA_IA_CHAVE    = chave do provedor (ANTHROPIC_API_KEY também é aceita para anthropic)
 *   SENTINELA_IA_PRECO    = "entrada,saida" em US$/milhão de tokens (opcional; para o orçamento)
 */
import { provedorAnthropic } from "./anthropic.ts";
import { provedorOpenAICompativel } from "./openai-compativel.ts";
import type { Provedor } from "./provedor.ts";

export function provedorDoAmbiente(env: Record<string, string | undefined>): Provedor | null {
  const tipo = (env.SENTINELA_IA_PROVEDOR ?? (env.ANTHROPIC_API_KEY ? "anthropic" : "nenhum")).toLowerCase();
  const preco = env.SENTINELA_IA_PRECO?.split(",").map(Number);
  if (tipo === "nenhum" || tipo === "") return null;
  if (tipo === "anthropic") {
    const apiKey = env.SENTINELA_IA_CHAVE || env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("SENTINELA_IA_PROVEDOR=anthropic exige SENTINELA_IA_CHAVE ou ANTHROPIC_API_KEY.");
    return provedorAnthropic({ apiKey, modelo: env.SENTINELA_IA_MODELO });
  }
  if (tipo === "openai-compativel" || tipo === "ollama") {
    const baseUrl = env.SENTINELA_IA_URL || (tipo === "ollama" ? "http://localhost:11434/v1" : "");
    if (!baseUrl || !env.SENTINELA_IA_MODELO) throw new Error("openai-compativel exige SENTINELA_IA_URL e SENTINELA_IA_MODELO.");
    return provedorOpenAICompativel({ baseUrl, modelo: env.SENTINELA_IA_MODELO, apiKey: env.SENTINELA_IA_CHAVE,
      preco: preco?.length === 2 && preco.every(Number.isFinite) ? { entrada_usd_m: preco[0]!, saida_usd_m: preco[1]! } : undefined });
  }
  throw new Error(`Provedor de IA desconhecido: ${tipo} (use anthropic, openai-compativel, ollama ou nenhum).`);
}
