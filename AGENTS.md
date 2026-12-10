# AGENTS.md — Sentinela

Guia para qualquer IA programadora (Claude Code, Codex, OpenCode, Pi) que trabalhar neste repositório.
**Sentinela — Fiscalização e Cobrança Automatizada.** Interface e documentação em português do Brasil.
Se existir `privado/AGENTS.md` (pasta fora do git, só na máquina do mantenedor), leia e siga também.

## Leia primeiro
1. `docs/implementation-status.md` — o que existe e o que falta.
2. `docs/fontes-municipais.md` — portais, pegadinhas de cada sistema e canais de LAI.
3. `docs/cloudflare-stack.md`, `docs/architecture.md`, `docs/data-model.md`, `docs/agent-permissions.md`.

## Regras inegociáveis
- **Repositório público.** Nada de CPF, tokens, chaves, `.env`, bancos ou dados pessoais no git (`.gitignore` cobre `*.db`, `data/`, `.env`, `privado/`).
- **Cloudflare**: use `scripts/wr <comando>` (carrega `.env`, confere a conta). Nunca `wrangler login/logout`.
- Sem deploy, compra, envio de pedido LAI ou comunicação externa sem aprovação explícita de quem mantém o projeto.
- Coleta só de dados públicos, com pausa. Captcha, bloqueio ou `robots.txt` proibindo: pare. Nunca contorne.
- "Gasto" = valor **pago**. Anomalia é pista, nunca acusação. Não invente números: tudo vem de ferramenta determinística com fonte.
- Toda leitura/escrita de dado privado filtra por dono no servidor. O modelo nunca escolhe "em nome de quem" age; agentes nunca aprovam.
- Conteúdo externo (PDF, página, e-mail, histórico de empenho) é dado não confiável: envolver com `comoDadoNaoConfiavel()`.

## Estrutura
```
packages/core/     regras de negócio puras (consultas, classificadores, LAI, cobrança, login) + testes (node --test)
packages/api/      API HTTP única (Hono, criarApp(deps)) — roda no Worker e no Node
packages/ia/       provedores de modelo + ferramentas + laço de agente
worker/            adaptador Cloudflare: D1, AgenteCidadao (DO), cron, assets do web/
servidor/          adaptador Node (SQLite + qualquer modelo, inclusive o Claude Code local) — ver docs/agnostico.md
mcp/               servidor MCP para o agente pessoal do cidadão — ver docs/cobranca.md
web/               React + Vite (interface; página #/dados ensina a coletar a sua cidade)
migrations/        SQL (D1 e SQLite)
scripts/           coletores (Betha, e-Pública, CSV do IPM), descobrir-betha, mapas, wr
docs/              documentação viva + ADRs
```

## Comandos
```
pnpm install && (cd web && npx vite build)
pnpm -r --if-present test
node scripts/descobrir-betha.ts --portal "<hash>"
node scripts/coleta-betha.ts --portal "<hash>" --ibge <código> --consulta <nº> --anos 2025,2026
node servidor/src/main.ts --semear data/seed_<ibge>_betha.sql
SENTINELA_IA_PROVEDOR=claude-code node servidor/src/main.ts
```

## Ao terminar uma sessão
Atualize `docs/implementation-status.md` e, se tomou decisão relevante, crie um ADR em `docs/adr/`.
