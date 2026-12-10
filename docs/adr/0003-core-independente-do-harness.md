# ADR-0003 — Regras de negócio fora do harness de agentes
Data: 2026-12-02
**Problema**: Pi Durable é experimental (API muda em minor) e o prompt exige poder trocar o harness.
**Alternativas**: ferramentas escritas direto na API do Pi; camada própria.
**Decisão**: tudo que calcula, valida ou grava fica em `@sentinela/core` (TS puro, testado em Node). As ferramentas do Pi são adaptadores finos (schema pi-schema → função do core). Pi fixado em `~1.6.1` (compatível com `agents@0.34.1`).
**Consequências**: trocar para OpenCode/Think/outro exige reescrever só os adaptadores. Testes não dependem de Workers AI.
