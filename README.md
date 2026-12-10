# Sentinela — Fiscalização e Cobrança Automatizada

Plataforma aberta de fiscalização do poder público: dados oficiais com fonte, pedidos de acesso à informação (LAI) e cobrança cidadã.
Funciona na Cloudflare (versão web) **ou** em qualquer máquina com Node e SQLite, com **qualquer** modelo de IA (Claude, modelos
compatíveis com OpenAI, Ollama local) ou sem IA. O seu próprio agente (Claude Code, Claude in Chrome, Cursor...) se conecta por MCP.
Cidades: Criciúma, Florianópolis e a AMREC (sul de SC); qualquer cidade com portal Betha entra com dois comandos.

Estado: funciona completo no seu computador. No site, IA, login e preenchimento no navegador ficam prontos em breve. Ver `docs/implementation-status.md`. Regras para IAs programadoras: `AGENTS.md`.

```
git clone https://github.com/jairofortunato/sentinela.git && cd sentinela
pnpm install && (cd web && npx vite build)

# A) sem Cloudflare (docs/agnostico.md)
node servidor/src/main.ts --semear data/seed_criciuma_betha.sql    # uma vez
SENTINELA_IA_PROVEDOR=ollama SENTINELA_IA_MODELO=qwen2.5:14b node servidor/src/main.ts

# B) Cloudflare local
scripts/wr d1 migrations apply sentinela --local
scripts/wr dev --port 8787     # http://localhost:8787

# conectar o seu agente (token criado na tela "Conectar agente")
claude mcp add sentinela --env SENTINELA_URL=http://localhost:8787 --env SENTINELA_TOKEN=stk_… -- node mcp/src/main.ts
```

Cobrança: `docs/cobranca.md`. Como pegar os dados da sua cidade: página **Use no seu computador** do site (`#/dados`).

Licença: **AGPL-3.0** (arquivo `LICENSE`). Quem rodar uma versão modificada como site precisa publicar o código.
