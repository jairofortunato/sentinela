import type { Banco } from "./banco.ts";

/**
 * Controle de custos próprio (além dos limites do AI Gateway).
 * Orçamento experimental inicial: US$ 30 no total (configurável). Não é autorização de compra.
 * Quando o orçamento acaba, operações de IA são recusadas; consultas determinísticas continuam.
 */
export interface EstadoOrcamento {
  gasto_total_usd: number;
  gasto_hoje_usd: number;
  limite_total_usd: number;
  limite_diario_usd: number;
  kill_switch: boolean;
  permitido: boolean;
  motivo?: string;
}

export async function estadoOrcamento(banco: Banco, agora = new Date()): Promise<EstadoOrcamento> {
  const cfg = Object.fromEntries(
    (await banco.todos<{ chave: string; valor: string }>(
      "SELECT chave, valor FROM configuracoes WHERE chave IN ('orcamento_ia_usd_total','orcamento_ia_usd_diario','kill_switch_agentes')",
    )).map((r) => [r.chave, r.valor]),
  );
  const dia = agora.toISOString().slice(0, 10);
  const [tot] = await banco.todos<{ total: number; hoje: number }>(
    "SELECT COALESCE(SUM(custo_micro_usd),0) AS total, COALESCE(SUM(CASE WHEN substr(criado_em,1,10) = ? THEN custo_micro_usd END),0) AS hoje FROM uso_ia",
    [dia],
  );
  const e: EstadoOrcamento = {
    gasto_total_usd: (tot?.total ?? 0) / 1e6,
    gasto_hoje_usd: (tot?.hoje ?? 0) / 1e6,
    limite_total_usd: Number(cfg.orcamento_ia_usd_total ?? 30),
    limite_diario_usd: Number(cfg.orcamento_ia_usd_diario ?? 2),
    kill_switch: cfg.kill_switch_agentes === "1",
    permitido: true,
  };
  if (e.kill_switch) Object.assign(e, { permitido: false, motivo: "Agentes pausados pelo administrador." });
  else if (e.gasto_total_usd >= e.limite_total_usd) Object.assign(e, { permitido: false, motivo: "Orçamento total de IA esgotado." });
  else if (e.gasto_hoje_usd >= e.limite_diario_usd) Object.assign(e, { permitido: false, motivo: "Limite diário de IA atingido." });
  return e;
}

export async function registrarUso(
  banco: Banco,
  u: { id: string; usuario_id?: string; municipio_ibge?: number; investigacao_id?: string; agente: string; papel_modelo: string; modelo: string; tokens_entrada: number; tokens_saida: number; custo_micro_usd: number },
): Promise<void> {
  await banco.executar(
    `INSERT INTO uso_ia (id, usuario_id, municipio_ibge, investigacao_id, agente, papel_modelo, modelo, tokens_entrada, tokens_saida, custo_micro_usd)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [u.id, u.usuario_id ?? null, u.municipio_ibge ?? null, u.investigacao_id ?? null, u.agente, u.papel_modelo, u.modelo,
     u.tokens_entrada, u.tokens_saida, u.custo_micro_usd],
  );
}
