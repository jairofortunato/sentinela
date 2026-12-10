/**
 * Interface de PROVEDOR de modelo. O Sentinela não depende de nenhum fornecedor: qualquer modelo com chamada de
 * ferramentas serve (Claude, GPT, Gemini via endpoint compatível, Llama/Qwen locais no Ollama ou LM Studio...).
 * Cada sessão guarda o histórico no formato NATIVO do provedor (nada de traduzir e perder blocos de raciocínio).
 */
export interface DefinicaoFerramenta {
  nome: string;
  descricao: string;
  /** JSON Schema do objeto de entrada. */
  parametros: Record<string, unknown>;
}

export interface ChamadaFerramenta { id: string; nome: string; argumentos: Record<string, unknown> }
export interface ResultadoFerramenta { id: string; conteudo: string; erro?: boolean }

export interface Passo {
  texto: string;
  chamadas: ChamadaFerramenta[];
  /** fim = resposta final; ferramentas = quer rodar ferramentas; recusa = o modelo recusou; limite = cortou por tamanho. */
  parada: "fim" | "ferramentas" | "recusa" | "limite";
  uso: { entrada: number; saida: number };
  modelo: string;
}

export interface SessaoModelo {
  enviarMensagem(texto: string): Promise<Passo>;
  enviarResultados(resultados: ResultadoFerramenta[]): Promise<Passo>;
}

export interface Provedor {
  nome: string;
  modelo: string;
  /** US$ por milhão de tokens (para o orçamento). 0 = modelo local/gratuito. */
  preco: { entrada_usd_m: number; saida_usd_m: number };
  novaSessao(instrucoes: string, ferramentas: DefinicaoFerramenta[]): SessaoModelo;
}
