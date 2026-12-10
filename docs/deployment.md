# Implantação

**Nenhum deploy foi feito.** Só ambiente local (`wrangler dev`).

Pré-requisitos (decisão do Jairo): Workers Paid; ativar R2; ampliar a chave `sentinela-tigreonca` (D1, Workers AI, AI Gateway, Vectorize, Browser Rendering, Queues); domínio.

Passos quando autorizado:
1. `scripts/wr d1 create sentinela` → colocar o `database_id` em `worker/wrangler.jsonc`.
2. `scripts/wr d1 migrations apply sentinela --remote`; carregar o seed (`d1 execute --remote --file`).
3. `scripts/wr secret put SESSION_SECRET` e `ADMIN_TOKEN` (valores longos e aleatórios).
4. `(cd web && npx vite build)` e `scripts/wr deploy`. `workers_dev` e `preview_urls` estão desligados: publicar só em domínio próprio, decidido pelo Jairo.
