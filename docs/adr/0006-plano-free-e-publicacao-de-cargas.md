# ADR-0006 — MVP no plano Workers Free e critério de publicação de cargas

Data: 2026-12-02 · Estado: aceita

## Contexto
O Jairo decidiu seguir sem plano pago por enquanto. Free: 10 ms de CPU por requisição, D1 de 500 MB e 50 consultas por
invocação, 10 mil neurons/dia de Workers AI, sem Containers, Browser Run 10 min/dia.

## Decisões
1. **Coleta fora do Worker**: os conectores (Betha, e-Pública) rodam como CLI Node (`scripts/coleta-*.ts`) e geram SQL para o
   D1. O código do conector é o mesmo pacote `@sentinela/core` (só `fetch`), pronto para virar Workflow no plano pago.
2. **Publicar só o que fecha**: Betha — ids únicos = total da API por ano; e-Pública — linhas e totais pago/empenhado/liquidado
   iguais aos do portal, ao centavo. O que não fecha é gravado com `publicada = 0` e a carga anterior continua valendo.
3. **Uma carga nova validada substitui e apaga a anterior da prata** (o bruto fica no bronze) para caber nos 500 MB.
4. **Autorreparo sem execução de código**: o Engenheiro só propõe mapas de campos declarativos, validados contra amostra e
   aprovados por humano, com rollback. Reparo por código gerado fica para quando houver Sandbox (plano pago).
5. **IA opcional**: teto diário de US$ 0,10; falha/limite do modelo degrada para a consulta direta, que não usa IA.
