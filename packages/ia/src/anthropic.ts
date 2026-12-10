/**
 * Adaptador Claude (API da Anthropic) com o SDK oficial @anthropic-ai/sdk.
 * - Modelo padrão: claude-opus-5-5 (troque com SENTINELA_IA_MODELO).
 * - Raciocínio adaptativo é o padrão do modelo: não mandamos `thinking`.
 * - O conteúdo da resposta volta ao histórico SEM alteração (preserva blocos de raciocínio entre chamadas).
 * - Fallback no servidor (server-side fallback): se o modelo recusar por política, a Anthropic tenta o substituto padrão.
 * - tool_choice "auto" (forçar ferramenta não é aceito com raciocínio ligado).
 */
import Anthropic from "@anthropic-ai/sdk";
import type { DefinicaoFerramenta, Passo, Provedor, ResultadoFerramenta, SessaoModelo } from "./provedor.ts";

type Msg = Anthropic.Beta.Messages.BetaMessageParam;

/** Preços de tabela (US$/milhão) dos modelos mais prováveis; outros caem no do Opus por segurança (superestima). */
const PRECOS: Record<string, { entrada_usd_m: number; saida_usd_m: number }> = {
  "claude-opus-5-5": { entrada_usd_m: 15, saida_usd_m: 75 },
  "claude-sonnet-5-5": { entrada_usd_m: 3, saida_usd_m: 15 },
  "claude-haiku-5-5": { entrada_usd_m: 1, saida_usd_m: 5 },
};

export function provedorAnthropic(opts: { apiKey?: string; modelo?: string; maxTokens?: number } = {}): Provedor {
  const modelo = opts.modelo || "claude-opus-5-5";
  const client = new Anthropic({ apiKey: opts.apiKey });
  const maxTokens = opts.maxTokens ?? 8000;
  return {
    nome: "anthropic",
    modelo,
    preco: PRECOS[modelo] ?? PRECOS["claude-opus-5-5"]!,
    novaSessao(instrucoes: string, ferramentas: DefinicaoFerramenta[]): SessaoModelo {
      const historico: Msg[] = [];
      const tools = ferramentas.map((f) => ({
        name: f.nome, description: f.descricao, input_schema: f.parametros as Anthropic.Beta.Messages.BetaTool.InputSchema,
      }));
      const rodar = async (): Promise<Passo> => {
        const r = await client.beta.messages.create({
          model: modelo,
          max_tokens: maxTokens,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: [{ type: "text", text: instrucoes, cache_control: { type: "ephemeral" } }],
          tools,
          tool_choice: { type: "auto" },
          messages: historico,
        });
        historico.push({ role: "assistant", content: r.content });
        const texto = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
        const chamadas = r.content.filter((b) => b.type === "tool_use").map((b) => {
          const u = b as Anthropic.Beta.Messages.BetaToolUseBlock;
          return { id: u.id, nome: u.name, argumentos: (u.input ?? {}) as Record<string, unknown> };
        });
        const parada: Passo["parada"] = r.stop_reason === "refusal" ? "recusa"
          : r.stop_reason === "tool_use" && chamadas.length ? "ferramentas"
          : r.stop_reason === "max_tokens" ? "limite" : "fim";
        if (parada === "recusa") historico.length = 0; // recomeça limpo depois de uma recusa
        return { texto, chamadas, parada, modelo: r.model, uso: { entrada: r.usage.input_tokens + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0), saida: r.usage.output_tokens } };
      };
      return {
        async enviarMensagem(texto: string) {
          historico.push({ role: "user", content: texto });
          return rodar();
        },
        async enviarResultados(resultados: ResultadoFerramenta[]) {
          historico.push({
            role: "user",
            content: resultados.map((x) => ({ type: "tool_result" as const, tool_use_id: x.id, content: x.conteudo, is_error: x.erro ?? false })),
          });
          return rodar();
        },
      };
    },
  };
}
