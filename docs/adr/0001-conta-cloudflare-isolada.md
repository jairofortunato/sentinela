# ADR-0001 — Conta Cloudflare isolada (Tigre Onça)
Data: 2026-12-02
**Problema**: a máquina já tem o wrangler logado na conta de outro projeto; misturar contas publicaria recursos no lugar errado.
**Alternativas**: (a) `wrangler login` com a conta nova — sobrescreve o login global e quebra o outro projeto; (b) perfis de wrangler; (c) chave de API por projeto.
**Decisão**: (c) chave `sentinela-tigreonca` em `sentinela/.env`, usada só via `scripts/wr`, que confere o account id e bloqueia login/logout; `account_id` fixo no `wrangler.jsonc`.
**Consequências**: a chave precisa ter as permissões de cada produto usado (ampliar ao ativar D1 remoto, AI Gateway etc.). Verificado com `scripts/wr whoami`.
