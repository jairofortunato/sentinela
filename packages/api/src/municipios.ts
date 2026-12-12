/** Municípios disponíveis no Sentinela. A API consulta a cobertura no banco. */
export const MUNICIPIOS_ATIVOS = [
  { ibge: 4204608, nome: "Criciúma", uf: "SC", dados: true },
  { ibge: 4205407, nome: "Florianópolis", uf: "SC", dados: true },
  // AMREC: cadastradas, sem empenhos carregados ainda (veja #/dados no site para carregar)
  { ibge: 4207007, nome: "Içara", uf: "SC", dados: false },
  { ibge: 4205456, nome: "Forquilhinha", uf: "SC", dados: false },
  { ibge: 4219002, nome: "Urussanga", uf: "SC", dados: false },
  { ibge: 4211603, nome: "Nova Veneza", uf: "SC", dados: false },
  { ibge: 4217600, nome: "Siderópolis", uf: "SC", dados: false },
  { ibge: 4220000, nome: "Balneário Rincão", uf: "SC", dados: false },
  { ibge: 4204251, nome: "Cocal do Sul", uf: "SC", dados: false },
  { ibge: 4209607, nome: "Lauro Müller", uf: "SC", dados: false },
  { ibge: 4211702, nome: "Orleans", uf: "SC", dados: false },
  { ibge: 4211207, nome: "Morro da Fumaça", uf: "SC", dados: false },
  { ibge: 4218350, nome: "Treviso", uf: "SC", dados: false },
  { ibge: 4202800, nome: "Braço do Norte", uf: "SC", dados: false },
  { ibge: 4203956, nome: "Capivari de Baixo", uf: "SC", dados: false },
  { ibge: 4210407, nome: "Maracajá", uf: "SC", dados: false },
  { ibge: 4218707, nome: "Tubarão", uf: "SC", dados: false },
] as const;

/**
 * Tradução determinística de perguntas comuns em filtros (sem gastar IA).
 * As palavras seguem o método do levantamento de shows da AMREC (busca por palavra inteira no histórico).
 */
const CATEGORIAS: { chave: RegExp; palavras: string[]; rotulo: string; categoria?: "shows" }[] = [
  { chave: /\bshows?\b|cach[eê]|artista|banda/i, palavras: ["show", "shows", "banda", "cachê", "cache", "artístico", "artistico", "musical", "apresentação", "atração", "dupla", "cantor", "cantora", "artista", "orquestra"], rotulo: "shows e apresentações artísticas", categoria: "shows" },
  { chave: /publicidade|propaganda|comunica[cç][aã]o institucional/i, palavras: ["publicidade", "propaganda", "divulgação", "divulgacao", "campanha"], rotulo: "publicidade" },
  { chave: /asfalto|pavimenta/i, palavras: ["asfalto", "pavimentação", "pavimentacao", "asfáltica", "asfaltica"], rotulo: "asfalto e pavimentação" },
  { chave: /lixo|coleta|res[ií]duo/i, palavras: ["lixo", "coleta", "resíduos", "residuos"], rotulo: "coleta de lixo" },
  { chave: /di[aá]rias?\b|viage/i, palavras: ["diária", "diarias", "diárias", "viagem"], rotulo: "diárias e viagens" },
  { chave: /aluguel|loca[cç][aã]o de im[oó]vel/i, palavras: ["aluguel", "locação", "locacao"], rotulo: "aluguéis" },
  { chave: /combust[ií]vel|gasolina|diesel/i, palavras: ["combustível", "combustivel", "gasolina", "diesel"], rotulo: "combustível" },
];

export function interpretarPergunta(pergunta: string): { palavras: string[]; anos: number[]; rotulo: string | null; categoria?: "shows" } {
  const anos = Array.from(new Set((pergunta.match(/\b20[0-3]\d\b/g) ?? []).map(Number)));
  for (const c of CATEGORIAS) if (c.chave.test(pergunta)) return { palavras: c.palavras, anos, rotulo: c.rotulo, categoria: c.categoria };
  return { palavras: [], anos, rotulo: null };
}
