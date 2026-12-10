# Modelo de dados

Arquivo: `migrations/0001_fundacao.sql`, `0002_orgaos.sql`. Valores em **centavos** (INTEGER).

- **Catálogo**: `municipios` (IBGE), `orgaos` (sistema, portal, canal LAI), `conectores` (versão, estado).
- **Proveniência**: `sincronizacoes` (conector, versão, origem, linhas vs. total esperado, `completo`, `publicada`, hash, chave R2). Consultas leem só `publicada = 1`.
- **Prata**: `empenhos` (+ `empenhos_fts` FTS5 sem acentos), `credores_ano`, `contratos`, `licitacoes`.
- **Ouro**: `investigacoes` (dono, pergunta, escopo, plano, estado, conclusão, limitações, compartilhamento), `evidencias` (classificação: fato_documentado, divergencia, indicio, hipotese, nao_disponivel, inconclusivo; fonte; sincronização; registros; cálculo SQL; limitações).
- **LAI**: `pedidos_lai` (estado, protocolo, prazo, `chave_idempotencia` única), `pedido_itens` (avaliação item a item), `pedido_eventos`.
- **Operação**: `usuarios`, `uso_ia`, `configuracoes`, `auditoria`.
- **Bronze**: R2 (pendente). Estado dos agentes: SQLite do DO (tabelas `pi_*`).
