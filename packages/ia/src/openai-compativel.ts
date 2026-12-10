/**
 * Adaptador para QUALQUER servidor compatível com a rota /chat/completions (padrão de fato do mercado):
 * Ollama (http://localhost:11434/v1), LM Studio (http://localhost:1234/v1), vLLM, llama.cpp server,
 * OpenRouter, Groq, Together, OpenAI, Gemini (endpoint compatível) etc. Sem SDK: só fetch, para rodar em qualquer lugar.
 */
import type { DefinicaoFerramenta, Passo, Provedor, ResultadoFerramenta, SessaoModelo } from "./provedor.ts";

type MsgOA =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export function provedorOpenAICompativel(opts: {
  baseUrl: string; modelo: string; apiKey?: string; preco?: { entrada_usd_m: number; saida_usd_m: number }; maxTokens?: number;
}): Provedor {
  const base = opts.baseUrl.replace(/\/+$/, "");
  return {
    nome: `openai-compativel(${new URL(base).host})`,
    modelo: opts.modelo,
    preco: opts.preco ?? { entrada_usd_m: 0, saida_usd_m: 0 },
    novaSessao(instrucoes: string, ferramentas: DefinicaoFerramenta[]): SessaoModelo {
      const historico: MsgOA[] = [{ role: "system", content: instrucoes }];
      const tools = ferramentas.map((f) => ({ type: "function", function: { name: f.nome, description: f.descricao, parameters: f.parametros } }));
      const rodar = async (): Promise<Passo> => {
        const r = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}) },
          body: JSON.stringify({ model: opts.modelo, messages: historico, tools, tool_choice: "auto", max_tokens: opts.maxTokens ?? 4000 }),
          signal: AbortSignal.timeout(180_000),
        });
        if (!r.ok) throw new Error(`provedor respondeu HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const j = (await r.json()) as {
          model?: string;
          choices: { finish_reason: string; message: { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const m = j.choices[0]!.message;
        const calls = (m.tool_calls ?? []).map((t, i) => ({ id: t.id || `call_${historico.length}_${i}`, type: "function" as const, function: t.function }));
        historico.push({ role: "assistant", content: m.content ?? null, ...(calls.length ? { tool_calls: calls } : {}) });
        const chamadas = calls.map((t) => {
          let argumentos: Record<string, unknown> = {};
          try { argumentos = JSON.parse(t.function.arguments || "{}"); } catch { argumentos = { __json_invalido: t.function.arguments }; }
          return { id: t.id, nome: t.function.name, argumentos };
        });
        const fr = j.choices[0]!.finish_reason;
        return {
          texto: (m.content ?? "").trim(), chamadas, modelo: j.model ?? opts.modelo,
          parada: chamadas.length ? "ferramentas" : fr === "length" ? "limite" : fr === "content_filter" ? "recusa" : "fim",
          uso: { entrada: j.usage?.prompt_tokens ?? 0, saida: j.usage?.completion_tokens ?? 0 },
        };
      };
      return {
        async enviarMensagem(texto) { historico.push({ role: "user", content: texto }); return rodar(); },
        async enviarResultados(resultados: ResultadoFerramenta[]) {
          for (const x of resultados) historico.push({ role: "tool", tool_call_id: x.id, content: x.erro ? `ERRO: ${x.conteudo}` : x.conteudo });
          return rodar();
        },
      };
    },
  };
}
