# Registro de conectores

| id | Fornecedor | Versão | Órgãos | Estado | Origem |
|---|---|---|---|---|---|
| betha | Betha Sistemas | 0.1.0-legado | Criciúma (Prefeitura); Câmara e CriciúmaPrev mapeados | importação do legado; coletor TS pendente | `betha.py`/`sync.py` |
| epublica | Pública Tecnologia | 0.1.0-legado | Câmara de Florianópolis (1018) | pendente | `floripa/epublica.py` |
| legado-transparencia | importação | 0.1.0 | — | ativo | importador privado (fora do git) |
| siconfi, pncp, tcesc, diario-oficial | — | — | — | planejados | ver auditoria |

Regras por fornecedor (Betha): ver `docs/fontes-municipais.md` §5. Níveis de reparo: 0 determinístico (valida status, esquema, contagem, duplicação, cobertura); 1 adaptação autorizada (página menor, partição por período, renovar token, backoff, ordenação alternativa); 2 Engenheiro com IA em sandbox + PR + aprovação + rollback. Sincronização incompleta nunca é publicada.
