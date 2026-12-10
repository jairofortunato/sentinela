/**
 * Laço de agente genérico: modelo ↔ ferramentas, com teto de rodadas, orçamento diário e registro de custo.
 * Funciona com qualquer Provedor (Anthropic, compatível com OpenAI, ou outro que alguém escrever).
 */
import { custoMicroUsd, estadoOrcamento, novoId, registrarUso, type Banco, type BuscarPagina } from "@sentinela/core";
import { FERRAMENTAS, INSTRUCOES_AGENTE, type Ferramenta } from "./ferramentas.ts";
import type { Passo, Provedor, SessaoModelo } from "./provedor.ts";

export interface RespostaAgente { texto: string; status: string; custo_usd: number; ferramentas_usadas?: string[] }

export function criarAgente(opts: {
  provedor: Provedor; banco: Banco; buscarPagina?: BuscarPagina; ferramentas?: Ferramenta[]; maxRodadas?: number; instrucoes?: string;
}) {
  const ferramentas = opts.ferramentas ?? FERRAMENTAS;
  const porNome = new Map(ferramentas.map((f) => [f.nome, f]));
  const maxRodadas = opts.maxRodadas ?? 8;
  // Uma sessão por cidadão (memória do processo). O id do cidadão vem do servidor, nunca do modelo.
  const sessoes = new Map<string, { sessao: SessaoModelo; usado: number }>();
  const ator = `agente:sentinela-${opts.provedor.nome}`;

  return async function conversar(usuarioId: string, mensagem: string): Promise<RespostaAgente> {
    const orc = await estadoOrcamento(opts.banco);
    if (!orc.permitido) return { texto: `${orc.motivo} As consultas diretas (sem IA) continuam disponíveis.`, status: "orcamento", custo_usd: 0 };
    let s = sessoes.get(usuarioId);
    if (!s || s.usado > 40) {
      s = { sessao: opts.provedor.novaSessao(opts.instrucoes ?? INSTRUCOES_AGENTE, ferramentas), usado: 0 };
      sessoes.set(usuarioId, s);
    }
    let entrada = 0, saida = 0;
    const usadas: string[] = [];
    let passo: Passo;
    try {
      passo = await s.sessao.enviarMensagem(mensagem.slice(0, 4000));
      for (let i = 0; ; i++) {
        entrada += passo.uso.entrada; saida += passo.uso.saida; s.usado++;
        if (passo.parada !== "ferramentas" || i >= maxRodadas) break;
        const resultados = [];
        for (const ch of passo.chamadas) {
          const f = porNome.get(ch.nome);
          usadas.push(ch.nome);
          try {
            if (!f) throw new Error(`Ferramenta desconhecida: ${ch.nome}`);
            resultados.push({ id: ch.id, conteudo: (await f.executar({ banco: opts.banco, usuarioId, ator, buscarPagina: opts.buscarPagina }, ch.argumentos)).slice(0, 30_000) });
          } catch (e) {
            resultados.push({ id: ch.id, conteudo: (e as Error).message.slice(0, 500), erro: true });
          }
        }
        passo = await s.sessao.enviarResultados(resultados);
      }
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      console.error("agente: falha do modelo", msg.slice(0, 300));
      sessoes.delete(usuarioId);
      const limite = /quota|rate|limit|429|credit|billing|overloaded|529/i.test(msg);
      return { texto: limite ? "O modelo de IA atingiu um limite agora. A consulta direta aos dados (sem IA) continua funcionando."
        : "O modelo de IA falhou agora. Tente de novo em instantes ou use a consulta direta, que não depende de IA.", status: limite ? "limite_ia" : "erro_ia", custo_usd: 0 };
    }
    const custo = custoMicroUsd({ id: opts.provedor.modelo, preco_entrada_usd_m: opts.provedor.preco.entrada_usd_m, preco_saida_usd_m: opts.provedor.preco.saida_usd_m, externo: true }, entrada, saida);
    await registrarUso(opts.banco, { id: novoId("uso"), usuario_id: usuarioId, agente: "cidadao", papel_modelo: "investigador",
      modelo: `${opts.provedor.nome}:${passo.modelo}`, tokens_entrada: entrada, tokens_saida: saida, custo_micro_usd: custo });
    const texto = passo.parada === "recusa"
      ? "O modelo se recusou a responder esse pedido. Reformule ou use a consulta direta aos dados."
      : passo.texto || (passo.parada === "ferramentas" ? "Parei depois de muitas etapas. Veja o que já foi salvo em Investigações/Cobranças." : "(sem resposta do modelo)");
    return { texto, status: passo.parada, custo_usd: custo / 1e6, ferramentas_usadas: usadas };
  };
}
