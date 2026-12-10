/**
 * Pedido LAI montado a partir de uma conversa (a IA escolhe órgão, assunto e itens; o texto formal é sempre o mesmo modelo).
 * Fica em RASCUNHO no nome do cidadão: ele revisa e aprova na tela. Nada é enviado daqui.
 */
import type { Banco } from "./banco.ts";
import { novoId } from "./seguranca.ts";
import { TransicaoInvalida } from "./respostas.ts";

/** Corta no fim de frase (ou palavra), nunca no meio de uma palavra. */
function cortar(t: string, max: number) {
  if (t.length <= max) return t;
  const c = t.slice(0, max);
  const f = c.lastIndexOf(". ");
  return f > max * 0.6 ? c.slice(0, f + 1) : c.slice(0, c.lastIndexOf(" ")) + "…";
}

export async function criarPedidoLaiLivre(banco: Banco, usuarioId: string, p: {
  municipio_ibge: number; orgao?: "prefeitura" | "camara"; assunto: string; itens: string[]; contexto?: string; investigacao_id?: string;
}) {
  const itens = (p.itens ?? []).map((i) => String(i).trim()).filter(Boolean).slice(0, 12).map((i) => i.slice(0, 600));
  if (!itens.length) throw new TransicaoInvalida("Informe ao menos um item a pedir.");
  const assunto = String(p.assunto ?? "").trim().slice(0, 150);
  if (!assunto) throw new TransicaoInvalida("Informe o assunto.");
  const orgaoId = `${p.municipio_ibge}:${p.orgao === "camara" ? "camara" : "prefeitura"}`;
  const [o] = await banco.todos<{ id: string; nome: string }>("SELECT id, nome FROM orgaos WHERE id = ?", [orgaoId]);
  if (!o) throw new TransicaoInvalida(`Órgão ${orgaoId} não cadastrado no Sentinela.`);
  const fundamentacao = "Lei nº 12.527/2011 (Lei de Acesso à Informação), arts. 10 a 12, e Constituição Federal, art. 5º, XXXIII.";
  const texto = [
    `À ${o.nome},`, "",
    `Com fundamento na ${fundamentacao}, solicito as seguintes informações:`, "",
    ...itens.map((t, k) => `${k + 1}. ${t}`), "",
    ...(p.contexto?.trim() ? [`Contexto: ${cortar(p.contexto.trim(), 1500)}`, ""] : []),
    "Peço que a resposta seja enviada em formato digital (PDF ou planilha), preferencialmente pelo e-mail informado neste pedido.",
    "Caso alguma informação seja sigilosa, peço a indicação do fundamento legal e da autoridade classificadora (art. 24 e seguintes).",
    "Lembro que o prazo de resposta é de 20 dias, prorrogável por mais 10 mediante justificativa (art. 11).",
  ].join("\n");
  await banco.executar("INSERT OR IGNORE INTO usuarios (id) VALUES (?)", [usuarioId]);
  const id = novoId("lai");
  await banco.executar(
    `INSERT INTO pedidos_lai (id, dono_id, investigacao_id, orgao_id, estado, assunto, texto, fundamentacao, chave_idempotencia)
     VALUES (?,?,?,?, 'rascunho', ?,?,?,?)`, [id, usuarioId, p.investigacao_id ?? null, o.id, assunto, texto, fundamentacao, novoId("idem")]);
  let k = 0;
  for (const t of itens) await banco.executar("INSERT INTO pedido_itens (id, pedido_id, ordem, texto) VALUES (?,?,?,?)", [novoId("item"), id, ++k, t]);
  await banco.executar("INSERT INTO pedido_eventos (id, pedido_id, de_estado, para_estado, ator, nota) VALUES (?,?,?,?,?,?)",
    [novoId("evt"), id, null, "rascunho", "sistema", "criado a partir de uma conversa com a IA"]);
  return { pedido_id: id, orgao: o.nome, assunto, texto };
}
