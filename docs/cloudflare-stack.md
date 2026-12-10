# Stack Cloudflare — versões, limites e decisões

Documentação oficial lida em 2026-12-02 (cópias em Markdown dos docs; nenhum login). Conta em uso: **Tigre Onça**
(conta "Tigre Onça", id `c8156d74c34a20f4150649ea9a9d1630`), acessada só pela chave `sentinela-tigreonca` em `sentinela/.env`.

## Regra de ouro: não misturar contas

- O login global do wrangler (`~/Library/Preferences/.wrangler/config/default.toml`) pertence ao outro projeto. Nunca rodar `wrangler login/logout` aqui.
- Todo comando passa por `scripts/wr`, que carrega `sentinela/.env`, confere o `CLOUDFLARE_ACCOUNT_ID` e recusa `login/logout`.
- `worker/wrangler.jsonc` fixa `account_id`. Conferido com `scripts/wr whoami`.
- No navegador, usar só o Chrome conectado ao painel do Tigre Onça.

## Estado da conta (verificado por API em 2026-12-02)

| Recurso | Situação |
|---|---|
| Plano | **Workers Free** (Containers respondem "requer Workers Paid") |
| Workers / KV / Queues / Workflows | acessíveis, vazios; subdomínio `*.workers.dev` da conta |
| R2 | **desativado** ("enable R2 through the Dashboard") |
| D1, AI Gateway, Vectorize, Browser Run | a chave atual **não tem permissão** (precisa ser ampliada) |
| Domínio (zona) | **nenhum** → sem Email Routing por enquanto |
| Workers AI | funciona no `wrangler dev` (binding remoto) com a chave atual |

## Versões adotadas

| Pacote | Versão | Observação |
|---|---|---|
| `wrangler` | 4.170.0 | |
| `agents` | 0.34.1 | requer `nodejs_compat` |
| `@earendil-works/pi-durable`, `pi-ai`, `pi-schema`, `chord` | **~1.6.1** | `agents@0.34.1` suporta só o Pi 1.6; o 1.7.0 já existe no npm, mas misturar minors é proibido pela doc. Não fazer rollback de SDK depois de conversas no 1.6. |
| `hono` | 4.13.x | |
| `react` / `vite` | 19.3 / 8.4 | |
| `compatibility_date` | 2026-12-02 | |

## Produtos, status e limites que importam

| Produto | Status | Limites relevantes (Free → Paid) | Uso no Sentinela |
|---|---|---|---|
| Workers | GA | CPU 10 ms → 30 s (até 5 min); subrequests 50 → 10.000; 100k req/dia no Free | API + site (Static Assets) |
| Durable Objects (SQLite) | GA, Free e Paid | 10 GB por objeto; 5 GB/conta no Free | `AgenteCidadao` (1 por cidadão); estado do Pi |
| Agents SDK + Pi Durable | Pi Durable **experimental** (API pode mudar em minor) | `maxTurns`, retry 3x, transcript em tabelas `pi_*` | motor dos agentes, atrás de uma camada de negócio própria (`@sentinela/core`) |
| D1 | GA | **500 MB por banco e 10 bancos no Free**; 10 GB por banco no Paid; 50 → 1.000 consultas por invocação; 100 parâmetros por consulta | banco central (prata + ouro) |
| R2 | GA | 10 GB grátis; egresso grátis | camada bronze (respostas brutas, PDFs) — **precisa ser ativado** |
| Workflows | GA | Free: 10 ms CPU/passo, 1.024 passos; Paid: 30 s–5 min/passo, 10.000 passos | sincronizações, pedido LAI (esperas longas) |
| Queues | GA | retenção 24 h no Free | filas de sincronização (Fase 4) |
| Browser Run (ex-Browser Rendering) | GA | **Free: 10 min/dia, 3 sessões**; Paid: US$ 0,09/h após 10 h, 10 sessões incluídas | formulários LAI com Live View + handoff (Fase 5) |
| Human in the Loop | via CDP `Cloudflare.getLiveView` (modo `tab`) + `Cloudflare.handoff` (timeout ≤ 30 min) | URL do Live View contém JWT assinado: **tratar como credencial**, gerar no servidor, expirar em minutos | intervenção do cidadão (CPF, captcha) |
| Containers / Sandbox | **exigem Workers Paid**; Sandbox SDK 1.x mudou de modelo (DO próprio + `ctx.container`) | `lite` 256 MiB … `standard-4` 12 GiB | scripts Python legados, Engenheiro (reparo de conectores), Remotion/FFmpeg |
| Workers AI | GA | 10.000 neurons/dia grátis; acima exige Paid | modelos econômicos |
| AI Gateway + Unified Billing | disponível em todos os planos; créditos pré-pagos com **taxa de 5%**; cartão | Anthropic, OpenAI, Google AI Studio/Vertex, xAI, Groq | Claude/GPT para investigação e programação |
| Email Service (Email Routing + Email Workers) | entrada GA e grátis; **envio em beta** | mensagem até 25 MiB; exige domínio na conta | aliases `lai+…@dominio` (Fase 6) |
| Vectorize | GA | 1.536 dimensões; 100 índices no Free | busca semântica no Acervo (Fase 6) |

## Modelos (IDs conferidos no catálogo)

| Papel | Modelo padrão | US$/M tokens (entrada/saída) |
|---|---|---|
| economico | `@cf/ibm-granite/granite-4.0-h-micro` | 0,017 / 0,112 |
| extrator, classificador | `@cf/zai-org/glm-4.7-flash` | 0,06 / 0,40 |
| analista, revisor, investigador (sem gateway) | `@cf/openai/gpt-oss-120b` | 0,35 / 0,75 |
| multimodal | `@cf/google/gemma-4-26b-a4b-it` | 0,10 / 0,30 |
| embeddings | `@cf/baai/bge-m3` (multilíngue) | 0,0118 |
| investigador (com gateway) | `anthropic/claude-sonnet-5.5` *(id do catálogo a confirmar ao ativar o gateway)* | 3 / 15 |
| programador | `anthropic/claude-opus-5.5` | 15 / 75 |

Evitar modelos marcados "Deprecated 11/20/2026" (ex.: `qwen3-30b-a3b-fp8`, `deepseek-v4-flash-0731`, `llama-3.1-8b-instruct-fp8`).
O modelo padrão dos exemplos da Cloudflare (`deepseek-v4.1-flash-1017`) **exige plano pago**; por isso não é o padrão aqui.
Rotas da Pi AI via gateway: só `anthropic-messages`, `openai-responses`, `openai-completions` e `cloudflare-ai` (Google nativo ainda não).

## Decisões (ver ADRs em `docs/adr/`)

1. Um Worker só (API + Static Assets + DOs) até haver motivo real para separar (ADR-0002).
2. Agentes = Agents SDK + Pi Durable em DO, **atrás** de `@sentinela/core` (regras de negócio puras, testáveis em Node) — ADR-0003.
3. D1 único com partição lógica por `municipio_ibge`; bronze em R2 quando ativado (ADR-0004).
4. Python legado: importação por importador privado (fora do git) agora; Containers só quando houver plano pago (ADR-0005).

## O que depende do Jairo (custos/permissões)

1. **Workers Paid (US$ 5/mês)**: necessário para produção (CPU, Containers/Sandbox, Browser Run além de 10 min/dia, D1 > 500 MB).
2. **Ativar R2** no painel.
3. **Ampliar a chave** `sentinela-tigreonca`: D1 Edit, Workers AI Read, AI Gateway Edit/Run, Vectorize Edit, Browser Rendering Edit, Queues Edit.
4. **AI Gateway + créditos Unified Billing** (o orçamento de US$ 30 é teto interno, não autorização de compra).
5. **Domínio** do Sentinela na conta (para e-mail e produção).
