# ADR-0005 — Python legado: importar agora, migrar com prova de equivalência
Data: 2026-12-02
**Problema**: `betha.py`/`sync.py` funcionam e têm anos de pegadinhas embutidas; Containers exigem plano pago.
**Decisão**: Fase 2 usa os dados já coletados (cópia de `dados.db`) via importador privado (fora do git). O coletor será portado para TypeScript (Workflow) e só substituirá o Python quando contagens e somas por ano baterem com o legado (testes de regressão já existem para empenhos e shows).
**Consequências**: dados de Criciúma com corte em 03/11/2026 até o primeiro sync novo.
