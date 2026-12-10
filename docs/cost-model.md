# Modelo de custos

- Tabela `uso_ia`: cada rodada do agente grava modelo, papel, tokens e custo (milionésimos de US$), por usuário/município/investigação.
- Custo calculado com a tabela de preços do ModelRouter (`packages/core/src/modelos.ts`) sobre os tokens que o Pi informa (só a diferença desde a última rodada).
- Limites: `orcamento_ia_usd_total` = 30, `orcamento_ia_usd_diario` = 2 (tabela `configuracoes`). Ao estourar, o agente responde que a IA está pausada; consultas diretas continuam.
- Medido em dev: uma pergunta ao agente com `gpt-oss-120b` ≈ US$ 0,001.
- Infraestrutura (estimativa): Free = US$ 0 com limites duros; Paid = US$ 5/mês + uso (Browser Run US$ 0,09/h após 10 h; Containers por uso).
- Pendente: limites por usuário, alertas, custo de navegador/infra no painel, limites do AI Gateway (spend limits).
