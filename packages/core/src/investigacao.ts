import type { Banco } from "./banco.ts";
import { buscarGastos, resumirGastos, type FiltroGastos, type ResultadoGastos } from "./gastos.ts";
import { identificarLacunas, type Lacuna } from "./lacunas.ts";
import { redigirPedidoLai, type RascunhoLai } from "./lai.ts";
import { novoId } from "./seguranca.ts";

/**
 * Fluxo da 1ª entrega vertical (prompt §29): pergunta → consulta determinística → evidências
 * → lacunas → rascunho LAI → tudo salvo, com dono. Nada é enviado: o pedido nasce como rascunho.
 * Autorização: toda leitura/escrita filtra por dono_id no servidor (proteção contra IDOR).
 */
export interface ResultadoInvestigacao {
  investigacao_id: string;
  pedido_id: string | null;
  resumo: string;
  resultado: ResultadoGastos;
  lacunas: Lacuna[];
  rascunho: RascunhoLai | null;
  proxima_etapa: string;
}

export class AcessoNegado extends Error {}

export async function garantirUsuario(banco: Banco, usuarioId: string, municipio: number): Promise<void> {
  await banco.executar("INSERT OR IGNORE INTO usuarios (id, municipio_ibge) VALUES (?, ?)", [usuarioId, municipio]);
}

export async function orgaoPrefeitura(banco: Banco, municipio: number): Promise<{ id: string; nome: string }> {
  const [o] = await banco.todos<{ id: string; nome: string }>(
    "SELECT id, nome FROM orgaos WHERE municipio_ibge = ? AND tipo = 'prefeitura' LIMIT 1",
    [municipio],
  );
  if (!o) throw new Error(`Órgão (prefeitura) do município ${municipio} não cadastrado.`);
  return o;
}

export async function investigarGastos(
  banco: Banco,
  params: { usuario_id: string; pergunta: string; filtro: FiltroGastos; agora?: Date; sem_pedido_lai?: boolean },
): Promise<ResultadoInvestigacao> {
  const agora = (params.agora ?? new Date()).toISOString();
  const resultado = await buscarGastos(banco, params.filtro);
  const lacunas = identificarLacunas(resultado);
  const orgao = await orgaoPrefeitura(banco, params.filtro.municipio_ibge);
  await garantirUsuario(banco, params.usuario_id, params.filtro.municipio_ibge);

  const invId = novoId("inv");
  const resumo = resultado.totais.empenhos
    ? resumirGastos(resultado)
    : "Nenhum empenho encontrado com esse filtro nos dados publicados. Isso não prova que o gasto não existiu.";
  await banco.executar(
    `INSERT INTO investigacoes (id, dono_id, municipio_ibge, pergunta, escopo_json, plano_json, estado, conclusao, limitacoes)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      invId, params.usuario_id, params.filtro.municipio_ibge, params.pergunta.slice(0, 2000),
      JSON.stringify(resultado.filtro),
      JSON.stringify(["consultar empenhos (pago)", "identificar lacunas", "redigir pedido LAI"]),
      lacunas.length ? "aguardando_lai" : "aberta",
      resumo,
      resultado.avisos.join(" ") || null,
    ],
  );

  const fonte = resultado.fontes[0];
  const evid = async (classificacao: string, afirmacao: string, registros: string[], calculo: string | null, limitacoes: string | null) =>
    banco.executar(
      `INSERT INTO evidencias (id, investigacao_id, classificacao, afirmacao, fonte, sinc_id, consultado_em, registros_json, calculo, limitacoes)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [novoId("ev"), invId, classificacao, afirmacao, resultado.fontes.map((x) => x.origem).join("; ") || "sem fonte publicada", fonte?.sinc_id ?? null, agora,
       JSON.stringify(registros), calculo, limitacoes],
    );

  if (resultado.totais.empenhos) {
    await evid(
      "fato_documentado",
      resumo,
      resultado.registros.map((r) => r.fonte_id),
      `${resultado.consulta_sql}\n-- parâmetros: ${JSON.stringify(resultado.parametros)}`,
      resultado.avisos.join(" ") || null,
    );
  } else {
    await evid("nao_disponivel", resumo, [], null, resultado.avisos.join(" ") || null);
  }
  for (const l of lacunas) await evid("nao_disponivel", l.descricao, l.registros, null, null);

  let pedidoId: string | null = null;
  let rascunho: RascunhoLai | null = null;
  if (!params.sem_pedido_lai && lacunas.length && resultado.totais.empenhos) {
    rascunho = redigirPedidoLai({ orgao: orgao.nome, pergunta: params.pergunta, resultado, lacunas });
    pedidoId = novoId("lai");
    await banco.executar(
      `INSERT INTO pedidos_lai (id, dono_id, investigacao_id, orgao_id, estado, assunto, texto, fundamentacao, chave_idempotencia)
       VALUES (?,?,?,?, 'rascunho', ?,?,?,?)`,
      [pedidoId, params.usuario_id, invId, orgao.id, rascunho.assunto, rascunho.texto, rascunho.fundamentacao, novoId("idem")],
    );
    let i = 0;
    for (const item of rascunho.itens) {
      await banco.executar("INSERT INTO pedido_itens (id, pedido_id, ordem, texto) VALUES (?,?,?,?)", [novoId("item"), pedidoId, ++i, item]);
    }
    await banco.executar(
      "INSERT INTO pedido_eventos (id, pedido_id, de_estado, para_estado, ator, nota) VALUES (?,?,?,?,?,?)",
      [novoId("evt"), pedidoId, null, "rascunho", "sistema", "criado a partir da investigação"],
    );
  }

  return {
    investigacao_id: invId,
    pedido_id: pedidoId,
    resumo,
    resultado,
    lacunas,
    rascunho,
    proxima_etapa: pedidoId
      ? "Revise o rascunho do pedido de acesso à informação. Nada foi enviado: o envio só acontece depois da sua aprovação, e você mesmo digita CPF e resolve o captcha no portal."
      : "Refine a pergunta (palavras, credor ou ano) ou encerre a investigação.",
  };
}

/** Leitura com autorização: só o dono vê. */
export async function obterInvestigacao(banco: Banco, usuarioId: string, investigacaoId: string) {
  const [inv] = await banco.todos("SELECT * FROM investigacoes WHERE id = ? AND dono_id = ?", [investigacaoId, usuarioId]);
  if (!inv) throw new AcessoNegado("Investigação não encontrada.");
  const evidencias = await banco.todos("SELECT * FROM evidencias WHERE investigacao_id = ? ORDER BY criado_em", [investigacaoId]);
  const pedidos = await banco.todos(
    "SELECT id, estado, assunto, texto, protocolo, prazo_em FROM pedidos_lai WHERE investigacao_id = ? AND dono_id = ?",
    [investigacaoId, usuarioId],
  );
  return { investigacao: inv, evidencias, pedidos };
}

export async function listarInvestigacoes(banco: Banco, usuarioId: string) {
  return banco.todos(
    "SELECT id, municipio_ibge, pergunta, estado, criado_em FROM investigacoes WHERE dono_id = ? ORDER BY criado_em DESC LIMIT 50",
    [usuarioId],
  );
}
