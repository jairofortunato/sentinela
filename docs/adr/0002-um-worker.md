# ADR-0002 — Um Worker até haver motivo para separar
Data: 2026-12-02
**Problema**: o prompt sugere vários workers (api, ingestion, browser, email, publication).
**Decisão**: um Worker com Static Assets, API Hono e Durable Objects. Ingestão (Workflows/Cron), e-mail e publicação entram como handlers do mesmo Worker; separa-se quando limites de CPU, deploy independente ou isolamento de segredos justificarem.
**Consequências**: menos configuração e deploy; o PublicationGateway, quando existir, ganhará Worker próprio por isolamento (ele toca documentos privados).
