/**
 * Ferramentas de análise para a IA pensar antes de buscar: o que existe na base, agrupamentos flexíveis e
 * "pontos a explicar" (padrões que merecem pergunta, nunca prova de irregularidade).
 * Tudo com parâmetros fixos e SQL montado aqui: o modelo nunca escreve SQL.
 */
import type { Banco } from "./banco.ts";
import { formatarReais } from "./dinheiro.ts";
import { montarWhere, validarFiltro, type FiltroGastos } from "./gastos.ts";
import { resumoRegistros } from "./registros.ts";

/** Credores que são órgãos públicos, previdência, tributos, bancos e concessionárias: ficam fora dos alertas. */
export const CREDOR_PUBLICO =
  /\b(MUNIC[IÍ]PIO|PREFEITURA|FUNDO|PREV\b|PREVID|TRIBUNAL|CAIXA ECON|BANCO|SECRETARIA|ESTADO DE|UNI[AÃ]O|INSS|RECEITA FEDERAL|C[AÂ]MARA MUNICIPAL|CONS[OÓ]RCIO|CELESC|CASAN|SAMAE|TESOURO|PASEP|FGTS|SEGURO SOCIAL|SINDICATO|CONSELHO REGIONAL|RECEITA ESTADUAL)/i;

/** Limite de dispensa por valor (Lei 14.133/2021, art. 75, II, compras e serviços), atualizado por decreto a cada ano. */
export const LIMITE_DISPENSA: Record<number, number> = { 2024: 5_990_602, 2025: 6_272_559 }; // centavos: Decretos 11.871/2023 e 12.343/2024

const PUB = "e.sinc_id IN (SELECT id FROM sincronizacoes WHERE publicada = 1 AND conjunto = 'empenhos' AND municipio_ibge = ?)";

export async function sobreOsDados(banco: Banco, municipio: number, registros?: Banco) {
  const anos = await banco.todos<{ ano: number; empenhos: number; pago: number }>(
    `SELECT ano, COUNT(*) empenhos, SUM(valor_pago) pago FROM empenhos e WHERE municipio_ibge = ? AND ${PUB} GROUP BY ano ORDER BY ano`, [municipio, municipio]);
  const entidades = await banco.todos<{ entidade: string; pago: number }>(
    `SELECT entidade, SUM(valor_pago) pago FROM empenhos e WHERE municipio_ibge = ? AND ${PUB} GROUP BY entidade ORDER BY pago DESC LIMIT 15`, [municipio, municipio]);
  const [s] = await banco.todos<{ origem: string; concluido_em: string }>(
    "SELECT origem, concluido_em FROM sincronizacoes WHERE publicada = 1 AND municipio_ibge = ? ORDER BY concluido_em DESC LIMIT 1", [municipio]);
  const outros = registros ? await resumoRegistros(registros, municipio).catch(() => []) : [];
  const tem = new Set(outros.map((o) => o.conjunto));
  const faltam = ["folha", "contratos", "licitacoes", "dispensas", "inexigibilidades", "diarias", "obras"].filter((c) => !tem.has(c));
  return {
    anos, entidades, ultima_coleta: s ?? null,
    tem: "Empenhos (despesas): número, data, entidade (prefeitura, fundos, fundações, câmara quando no mesmo portal), credor, histórico, valores empenhado, liquidado e pago.",
    outros_conjuntos: outros,
    nao_tem: `${faltam.length ? `Ainda não carregados para esta cidade: ${faltam.join(", ")}. ` : ""}Receitas, notas fiscais e convênios ainda não estão na base. ` +
      "Elemento/função da despesa vêm vazios em portais Betha. O que não está aqui pode ser pedido por LAI.",
  };
}

export type Agrupamento = "credor" | "entidade" | "ano" | "mes";

export async function agruparEmpenhos(banco: Banco, f: FiltroGastos & { por: Agrupamento; ordem?: "pago" | "empenhos"; limite?: number }) {
  const filtro = validarFiltro(f);
  const { where, params, avisos } = montarWhere(filtro);
  const col = { credor: "e.credor_nome", entidade: "e.entidade", ano: "e.ano", mes: "substr(e.data_empenho, 1, 7)" }[f.por];
  if (!col) throw new Error("por deve ser credor, entidade, ano ou mes");
  const ordem = f.ordem === "empenhos" ? "empenhos" : "pago";
  const limite = Math.min(Math.max(f.limite ?? 15, 1), 50);
  const linhas = await banco.todos<{ grupo: string; empenhos: number; pago: number; empenhado: number }>(
    `SELECT ${col} grupo, COUNT(*) empenhos, SUM(e.valor_pago) pago, SUM(e.valor_empenhado) empenhado
       FROM empenhos e WHERE ${where} GROUP BY grupo ORDER BY ${ordem} DESC LIMIT ${limite}`, params);
  const [t] = await banco.todos<{ empenhos: number; pago: number }>(`SELECT COUNT(*) empenhos, SUM(e.valor_pago) pago FROM empenhos e WHERE ${where}`, params);
  return { por: f.por, total: { empenhos: t?.empenhos ?? 0, pago: t?.pago ?? 0 }, linhas, avisos };
}

export async function pontosAExplicar(banco: Banco, municipio: number, ano: number) {
  const base = `municipio_ibge = ? AND ano = ? AND ${PUB}`;
  const p = [municipio, ano, municipio];
  const [tot] = await banco.todos<{ pago: number; empenhos: number }>(`SELECT SUM(valor_pago) pago, COUNT(*) empenhos FROM empenhos e WHERE ${base}`, p);
  const total = tot?.pago ?? 0;
  const pontos: { tipo: string; titulo: string; detalhe: string[] }[] = [];
  if (!total) return { ano, total, pontos, aviso: "Sem empenhos publicados para esse ano." };

  // 1. Concentração em poucos fornecedores (sem órgãos públicos, tributos e bancos)
  const cred = (await banco.todos<{ credor_nome: string; pago: number; empenhos: number }>(
    `SELECT credor_nome, SUM(valor_pago) pago, COUNT(*) empenhos FROM empenhos e WHERE ${base} AND credor_nome IS NOT NULL
      GROUP BY credor_nome ORDER BY pago DESC LIMIT 60`, p)).filter((c) => !CREDOR_PUBLICO.test(c.credor_nome));
  const top5 = cred.slice(0, 5);
  const somaTop = top5.reduce((s, c) => s + c.pago, 0);
  pontos.push({ tipo: "concentracao", titulo: `Os 5 maiores fornecedores privados receberam ${formatarReais(somaTop)} (${((somaTop / total) * 100).toFixed(1)}% do total pago no ano)`,
    detalhe: top5.map((c) => `${c.credor_nome}: ${formatarReais(c.pago)} em ${c.empenhos} empenhos`) });

  // 2. Possível fracionamento: vários empenhos do mesmo credor logo abaixo do limite de dispensa
  const lim = LIMITE_DISPENSA[ano] ?? LIMITE_DISPENSA[2025]!;
  const frac = (await banco.todos<{ credor_nome: string; n: number; soma: number }>(
    `SELECT credor_nome, COUNT(*) n, SUM(valor_empenhado) soma FROM empenhos e WHERE ${base}
       AND valor_empenhado BETWEEN ? AND ? GROUP BY credor_nome HAVING n >= 3 ORDER BY soma DESC LIMIT 15`, [...p, Math.round(lim * 0.8), lim]))
    .filter((c) => !CREDOR_PUBLICO.test(c.credor_nome ?? ""));
  if (frac.length) pontos.push({ tipo: "fracionamento",
    titulo: `${frac.length} fornecedor(es) com 3 ou mais empenhos entre 80% e 100% do limite de dispensa (${formatarReais(lim)}${LIMITE_DISPENSA[ano] ? "" : ", valor de 2025"})`,
    detalhe: frac.slice(0, 8).map((c) => `${c.credor_nome}: ${c.n} empenhos, soma ${formatarReais(c.soma)}. Perguntar: houve licitação ou contrato que cubra tudo?`) });

  // 3. Pagamentos altos com descrição vaga
  const vagos = (await banco.todos<{ numero: string; credor_nome: string; valor_pago: number; historico: string | null }>(
    `SELECT numero, credor_nome, valor_pago, historico FROM empenhos e WHERE ${base} AND valor_pago >= 3000000
       AND (historico IS NULL OR length(trim(historico)) < 35) ORDER BY valor_pago DESC LIMIT 20`, p))
    .filter((v) => !CREDOR_PUBLICO.test(v.credor_nome ?? ""));
  if (vagos.length) pontos.push({ tipo: "descricao_vaga", titulo: `${vagos.length} pagamento(s) acima de R$ 30 mil com descrição muito curta ou vazia`,
    detalhe: vagos.slice(0, 8).map((v) => `empenho ${v.numero}/${ano} ${v.credor_nome}: ${formatarReais(v.valor_pago)} — "${(v.historico ?? "").trim() || "sem descrição"}"`) });

  // 4. Concentração em dezembro (empenhos do fim do ano)
  const [dez] = await banco.todos<{ pago: number }>(`SELECT SUM(valor_pago) pago FROM empenhos e WHERE ${base} AND substr(data_empenho, 6, 2) = '12'`, p);
  const pDez = ((dez?.pago ?? 0) / total) * 100;
  if (pDez > 15) pontos.push({ tipo: "dezembro", titulo: `${pDez.toFixed(1)}% do valor pago no ano veio de empenhos feitos em dezembro`, detalhe: ["Gasto concentrado no fim do ano merece pergunta sobre planejamento e urgência."] });

  // 5. Maiores pagamentos individuais a fornecedores privados
  const maiores = (await banco.todos<{ numero: string; credor_nome: string; valor_pago: number; historico: string | null }>(
    `SELECT numero, credor_nome, valor_pago, historico FROM empenhos e WHERE ${base} ORDER BY valor_pago DESC LIMIT 40`, p))
    .filter((v) => !CREDOR_PUBLICO.test(v.credor_nome ?? "")).slice(0, 5);
  pontos.push({ tipo: "maiores_pagamentos", titulo: "Maiores pagamentos individuais a fornecedores privados",
    detalhe: maiores.map((v) => `empenho ${v.numero}/${ano} ${v.credor_nome}: ${formatarReais(v.valor_pago)} — ${(v.historico ?? "").slice(0, 140)}`) });

  return { ano, total, empenhos: tot?.empenhos ?? 0, pontos,
    aviso: "São padrões para pedir explicação (por LAI ou à ouvidoria), não indício de crime. A base não tem contratos nem licitações para confirmar." };
}

/** Como a IA deve pensar antes de buscar (mesmo texto para o site, o servidor local e o MCP). */
export const COMO_PESQUISAR = `COMO PESQUISAR (pense antes de chamar ferramentas)
1. Entenda o que a pessoa quer saber e reescreva para si em 1 frase. Se for a 1ª pergunta sobre a cidade, chame sobre_os_dados para saber anos, entidades e o que NÃO existe na base.
2. Escolha a fonte certa (pode combinar várias):
   - EMPENHOS (o que foi gasto e pago): buscar_gastos, agrupar_empenhos, ranking_fornecedores, pontos_a_explicar.
   - FOLHA (servidores, cargos, salários, vereadores, comissionados): buscar_registros/agrupar_registros com conjunto "folha", e pontos_folha.
   - CONTRATOS, LICITACOES, DISPENSAS, INEXIGIBILIDADES (compras sem licitação), DIARIAS (viagens), OBRAS: buscar_registros/agrupar_registros com esse conjunto.
   Use palavras com sinônimos e variações ("show, banda, apresentação artística, cachê"), pessoa/fornecedor, cargo, entidade (ex.: CAMARA), ano ou mês.
   Cruze fontes: um fornecedor dos empenhos tem contrato? Foi por dispensa? Um servidor também aparece como fornecedor?
3. Perguntas vagas ou de juízo ("tem corrupção?", "está tudo certo?", "onde gastam mal?"): NÃO procure a palavra literal. Explique que dados públicos não provam corrupção e junte: pontos_a_explicar (ano mais recente e o anterior), pontos_folha, dispensas e inexigibilidades de maior valor, maiores diárias. Mostre os padrões que merecem pergunta, sempre como "a explicar".
4. Totais e rankings: agrupar_empenhos (por credor, entidade, ano ou mês). Valores de um tema: buscar_gastos com várias palavras. Confira se os exemplos devolvidos são mesmo do tema e diga se algum não é.
5. Se uma busca vier vazia, tente outras palavras antes de concluir. Se o dado não existe na base, diga isso e sugira o pedido de acesso à informação.
6. Resposta: comece pela conclusão em 1–2 frases; depois uma tabela curta; depois "o que falta saber". Cite ano e fonte. Nada de acusação.`;
