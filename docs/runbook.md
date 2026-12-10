# Operação (runbook)

- **Subir local**: ver `AGENTS.md` (comandos). Servidor em http://localhost:8787.
- **Pausar a IA**: `POST /api/admin/kill-switch {"agentes": true}` com `Authorization: Bearer <ADMIN_TOKEN>`.
- **Ver orçamento e fontes**: `GET /api/admin/estado`.
- **Conta errada?** `scripts/wr whoami` deve mostrar a conta c8156d74… (a de `worker/wrangler.jsonc`). Se não, pare.
- **Fonte desatualizada**: a resposta mostra a data da sincronização; não apagar a última sincronização válida.
- **Agente respondeu vazio**: o agente já pede a resposta final uma vez; se persistir, verificar `status`/`reason` (model_error, turn_limit) no log.
