# Segurança

## Implementado
- Sessão: id aleatório (`usr_` + 96 bits) em cookie `HttpOnly; SameSite=Lax; Secure` (em HTTPS), assinado com HMAC-SHA256; comparação em tempo constante.
- Autorização no servidor: investigações, evidências e pedidos sempre filtrados por `dono_id` (teste de IDOR com dois usuários).
- DO do agente grava o dono no primeiro uso e recusa outro usuário; o id do dono nunca vem do modelo.
- SQL 100% parametrizado; termos de busca convertidos em frases FTS entre aspas; limites de tamanho de corpo (16 KB) e de campos.
- Admin com token separado (≥ 32 caracteres); admin não tem rota para ler conteúdo privado de cidadãos; ações administrativas vão para `auditoria`.
- Kill switch de agentes e de ações externas (este começa ligado = ações externas bloqueadas).
- Cabeçalhos: `nosniff`, `no-referrer`, `X-Frame-Options: DENY`.
- Segredos só em `.env` / `.dev.vars` (fora do git); conta Cloudflare travada (ADR-0001).
- Conteúdo externo envolvido em `<dados_externos>` e tratado como dado; ferramentas do agente só leem e criam rascunhos.

## Pendente antes de abrir ao público
- Login real, rate limiting por usuário/IP (Workers Rate Limiting ou DO), Turnstile no cadastro.
- CSP para o site; validação de anexos (tipo, tamanho, PDF com JS); proteção SSRF em qualquer busca de URL (lista de hosts permitidos).
- URLs de Live View geradas no servidor, curtas, nunca logadas; sem gravação de sessão com CPF.
- Sandbox do Engenheiro sem credenciais de produção; o agente não pode alterar permissões, aprovação, segurança ou orçamento.
- Testes de prompt injection com documentos maliciosos; revisão de logs (sem conteúdo sensível).
