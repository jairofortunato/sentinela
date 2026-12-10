# ADR-0004 — D1 único com partição lógica por município
Data: 2026-12-02
**Problema**: volume real do legado (Criciúma 294 MB com folha; empenhos 2024+ ≈ 40 MB em SQL) e limites do D1 (500 MB Free / 10 GB Paid).
**Decisão**: um banco `sentinela` com `municipio_ibge` em todas as tabelas de dados. Folha de pagamento (dado pessoal) **não** entra no D1 do MVP. Bronze em R2. Dados privados de cidadãos no mesmo D1, sempre com `dono_id`; estado de agente no SQLite do DO.
**Revisão**: separar banco por município quando um passar de ~5 GB ou quando a escrita concorrente virar gargalo (D1 é single-thread).
