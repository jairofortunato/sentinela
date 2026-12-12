/**
 * Identidade visual de cada cidade: cores da bandeira municipal e arquivo da bandeira.
 * As bandeiras ficam em web/public/bandeiras/<slug>.svg|png (fonte: Wikimedia Commons; ver docs/bandeiras.md).
 * cores[0] = cor principal (fundo do topo), cores[1] = segunda cor, cores[2] = cor de destaque.
 * `texto` = cor do texto sobre a cor principal (escolhida para contraste).
 */
export type Cidade = {
  ibge: number;
  slug: string;
  nome: string;
  uf: string;
  regiao: "AMREC" | "Sul de SC" | "Capital";
  cores: [string, string, string];
  texto: string;
  bandeira: string | null; // caminho público; null = ainda sem arquivo (mostra faixas com as cores)
  credito?: string; // atribuição exigida pela licença da imagem
};

// Cores tiradas dos arquivos das bandeiras no Wikimedia Commons (exatas nos SVG de Criciúma, Forquilhinha e Florianópolis;
// aproximadas nas demais). Quando a bandeira é quase toda branca, a cor principal é a do brasão/faixa. Ver docs/bandeiras.md.

export const CIDADES: Cidade[] = [
  { ibge: 4204608, slug: "criciuma", nome: "Criciúma", uf: "SC", regiao: "AMREC", cores: ["#009334", "#D22811", "#FFFFFF"], texto: "#ffffff", bandeira: "/bandeiras/criciuma.svg" },
  { ibge: 4220000, slug: "balneario-rincao", nome: "Balneário Rincão", uf: "SC", regiao: "AMREC", cores: ["#27388C", "#FFFFFF", "#7f8cc9"], texto: "#ffffff", bandeira: "/bandeiras/balneario-rincao.jpg" },
  { ibge: 4204251, slug: "cocal-do-sul", nome: "Cocal do Sul", uf: "SC", regiao: "AMREC", cores: ["#ED1C24", "#009C3B", "#FFDF00"], texto: "#ffffff", bandeira: "/bandeiras/cocal-do-sul.png" },
  { ibge: 4205456, slug: "forquilhinha", nome: "Forquilhinha", uf: "SC", regiao: "AMREC", cores: ["#009440", "#ED1C24", "#FFCB00"], texto: "#ffffff", bandeira: "/bandeiras/forquilhinha.svg" },
  { ibge: 4207007, slug: "icara", nome: "Içara", uf: "SC", regiao: "AMREC", cores: ["#0094DE", "#DC2920", "#FFFFFF"], texto: "#ffffff", bandeira: "/bandeiras/icara.png" },
  { ibge: 4209607, slug: "lauro-muller", nome: "Lauro Müller", uf: "SC", regiao: "AMREC", cores: ["#006000", "#FFFFFF", "#5fae5f"], texto: "#ffffff", bandeira: "/bandeiras/lauro-muller.png" },
  { ibge: 4211207, slug: "morro-da-fumaca", nome: "Morro da Fumaça", uf: "SC", regiao: "AMREC", cores: ["#34488F", "#258039", "#DB363A"], texto: "#ffffff", bandeira: "/bandeiras/morro-da-fumaca.jpg" },
  { ibge: 4211603, slug: "nova-veneza", nome: "Nova Veneza", uf: "SC", regiao: "AMREC", cores: ["#230479", "#FF0000", "#FFFFFF"], texto: "#ffffff", bandeira: "/bandeiras/nova-veneza.png", credito: "Bandeira: Wikimedia Commons, CC BY-SA 4.0" },
  { ibge: 4211702, slug: "orleans", nome: "Orleans", uf: "SC", regiao: "AMREC", cores: ["#2C548A", "#FFFFFF", "#CD3438"], texto: "#ffffff", bandeira: "/bandeiras/orleans.png" },
  { ibge: 4217600, slug: "sideropolis", nome: "Siderópolis", uf: "SC", regiao: "AMREC", cores: ["#0093DD", "#FFFFFF", "#DA251D"], texto: "#ffffff", bandeira: "/bandeiras/sideropolis.png" },
  { ibge: 4218350, slug: "treviso", nome: "Treviso", uf: "SC", regiao: "AMREC", cores: ["#009C3B", "#FFDF00", "#ED1C24"], texto: "#ffffff", bandeira: "/bandeiras/treviso.png" },
  { ibge: 4219002, slug: "urussanga", nome: "Urussanga", uf: "SC", regiao: "AMREC", cores: ["#008000", "#FFFFFF", "#7cc47c"], texto: "#ffffff", bandeira: "/bandeiras/urussanga.png" },
  { ibge: 4202800, slug: "braco-do-norte", nome: "Braço do Norte", uf: "SC", regiao: "Sul de SC", cores: ["#141414", "#FFFFFF", "#FFFFFF"], texto: "#ffffff", bandeira: null },
  { ibge: 4203956, slug: "capivari-de-baixo", nome: "Capivari de Baixo", uf: "SC", regiao: "Sul de SC", cores: ["#141414", "#FFFFFF", "#FFFFFF"], texto: "#ffffff", bandeira: null },
  { ibge: 4210407, slug: "maracaja", nome: "Maracajá", uf: "SC", regiao: "Sul de SC", cores: ["#141414", "#FFFFFF", "#FFFFFF"], texto: "#ffffff", bandeira: null },
  { ibge: 4218707, slug: "tubarao", nome: "Tubarão", uf: "SC", regiao: "Sul de SC", cores: ["#141414", "#FFFFFF", "#FFFFFF"], texto: "#ffffff", bandeira: null },
  { ibge: 4205407, slug: "florianopolis", nome: "Florianópolis", uf: "SC", regiao: "Capital", cores: ["#E00000", "#FFFFFF", "#00A3E4"], texto: "#ffffff", bandeira: "/bandeiras/florianopolis.png" },
];

export const cidadePorSlug = (s: string | undefined) => CIDADES.find((c) => c.slug === s);
export const cidadePorIbge = (n: number) => CIDADES.find((c) => c.ibge === n);

export type Sugestao = { tema: string; pergunta: (ano: number) => string };

/** Perguntas que funcionam na consulta direta (busca por palavras no histórico do empenho). */
export const SUGESTOES: Sugestao[] = [
  { tema: "Shows", pergunta: (a) => `Quanto a prefeitura gastou com shows em ${a}?` },
  { tema: "Publicidade", pergunta: (a) => `Quanto a prefeitura gastou com publicidade em ${a}?` },
  { tema: "Asfalto", pergunta: (a) => `Quanto foi pago em asfalto em ${a}?` },
  { tema: "Diárias", pergunta: (a) => `Quanto a prefeitura gastou com diárias em ${a}?` },
  { tema: "Combustível", pergunta: (a) => `Quanto a prefeitura gastou com combustível em ${a}?` },
  { tema: "Aluguéis", pergunta: (a) => `Quanto a prefeitura pagou de aluguel de imóveis em ${a}?` },
  { tema: "Medicamentos", pergunta: (a) => `Quanto a prefeitura gastou com medicamentos em ${a}?` },
  { tema: "Merenda", pergunta: (a) => `Quanto foi gasto com merenda escolar em ${a}?` },
  { tema: "Transporte", pergunta: (a) => `Quanto foi pago em transporte escolar em ${a}?` },
  { tema: "Consultorias", pergunta: (a) => `Quanto a prefeitura pagou em consultoria em ${a}?` },
  { tema: "Veículos", pergunta: (a) => `Quanto a prefeitura gastou com locação de veículos em ${a}?` },
  { tema: "Natal", pergunta: (a) => `Quanto a prefeitura gastou com decoração de Natal em ${a}?` },
];
