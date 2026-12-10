# Sentinela agnóstico: qualquer infraestrutura, qualquer modelo, qualquer agente

O Sentinela é código aberto. A versão web roda na Cloudflare (Workers, D1 e Workers AI), mas nada da regra de negócio depende dela.

```
packages/core   regras puras (consultas, LAI, cobrança, contatos, tokens). Banco = interface {todos, executar}
packages/api    API HTTP única (Hono): criarApp(deps). Roda em Worker, Node, Bun e Deno
packages/ia     provedores de modelo + catálogo único de ferramentas + laço de agente
worker/         adaptador Cloudflare (D1, Durable Object com o agente Pi, cron)
servidor/       adaptador Node: SQLite local + modelo escolhido por variável de ambiente
mcp/            servidor MCP: liga QUALQUER agente do cidadão ao Sentinela dele
```

## Rodar sem Cloudflare (Node ≥ 22.6)
```
pnpm install && (cd web && npx vite build)
node servidor/src/main.ts --semear data/seed_criciuma_betha.sql data/seed_florianopolis.sql   # uma vez
node servidor/src/main.ts                                                                       # http://localhost:8787
```
| variável | padrão | para quê |
|---|---|---|
| `SENTINELA_DB` | `data/sentinela.db` | arquivo SQLite (as migrations rodam sozinhas) |
| `PORTA` / `HOST` | `8787` / `127.0.0.1` | onde escutar |
| `SESSION_SECRET` | gerado em `data/.session_secret` | assina o cookie do cidadão |
| `ADMIN_TOKEN` | — | tela Admin |
| `SENTINELA_IA_PROVEDOR` | `anthropic` se houver `ANTHROPIC_API_KEY`, senão `nenhum` | `anthropic`, `openai-compativel`, `ollama`, `claude-code` ou `nenhum` |
| `SENTINELA_IA_MODELO` | `claude-opus-5-5` (anthropic) | qualquer id do provedor |
| `SENTINELA_IA_URL` | `http://localhost:11434/v1` (ollama) | base `/v1` de qualquer servidor compatível |
| `SENTINELA_IA_CHAVE` | — | chave do provedor |
| `SENTINELA_IA_PRECO` | `0,0` | "entrada,saida" em US$/milhão, para o orçamento |

Exemplos: Ollama local `SENTINELA_IA_PROVEDOR=ollama SENTINELA_IA_MODELO=qwen2.5:14b`; OpenRouter
`SENTINELA_IA_PROVEDOR=openai-compativel SENTINELA_IA_URL=https://openrouter.ai/api/v1 SENTINELA_IA_MODELO=… SENTINELA_IA_CHAVE=…`.
Sem IA, a consulta direta, os pedidos LAI, a cobrança e o MCP funcionam do mesmo jeito: a IA é opcional.

### Claude Code local (sem chave de API)
`SENTINELA_IA_PROVEDOR=claude-code node servidor/src/main.ts`. Cada pergunta do site roda `claude -p` (o Claude Code instalado e logado na máquina,
gastando da assinatura de quem roda) com SÓ o servidor MCP do Sentinela: `--tools ""` (sem terminal/arquivos/web), `--strict-mcp-config`,
`--setting-sources project` num diretório temporário. O MCP usa um token do cidadão com escopos `ler` e `preparar`. Opcional:
`SENTINELA_IA_MODELO=opus|sonnet|haiku`, `CLAUDE_BIN`. Código: `servidor/src/agente-claude-code.ts`. Só para uso local/pessoal.

### Provedor Anthropic
Ele usa o SDK oficial (`@anthropic-ai/sdk`) com estas escolhas:
- Modelo padrão: `claude-opus-5-5`.
- Raciocínio adaptativo padrão do modelo: o código não manda `thinking`.
- `tool_choice: auto`.
- O histórico guarda a resposta sem alteração.
- Cache do prompt de sistema.
- **Fallback no servidor**: beta `server-side-fallback-2026-07-01` com `fallbacks: "default"`. Se o modelo recusar por política, a Anthropic tenta
  o substituto padrão. Uma recusa final (`stop_reason: refusal`) vira uma mensagem amigável.

### Escrever outro provedor
Implemente `Provedor` (`packages/ia/src/provedor.ts`): `novaSessao(instrucoes, ferramentas)` devolve `enviarMensagem` e `enviarResultados`.
A sessão guarda o histórico no formato nativo do provedor. O teste `packages/ia/test/agente.test.ts` mostra um provedor falso completo.

## Usar o SEU agente (MCP)
O agente pode ser Claude Code, Claude Desktop, Claude in Chrome via Claude Code, Cursor, ou um agente com GPT, Gemini ou Llama.
Em todos os casos ele usa o Sentinela do cidadão pelo `mcp/` com um token pessoal (tela Conectar agente):
```
claude mcp add sentinela --env SENTINELA_URL=http://localhost:8787 --env SENTINELA_TOKEN=stk_… -- node <repo>/mcp/src/main.ts
```
Sem MCP, a mesma API HTTP aceita `Authorization: Bearer stk_…`. Os escopos são `ler`, `preparar` e `executar`. **Aprovar nunca é escopo de agente.**
Ferramentas, regras e o roteiro de teste da cobrança estão em [cobranca.md](cobranca.md).

## Unificação pendente
O agente do Worker (Pi no Durable Object) ainda tem a própria cópia das três ferramentas de consulta. O plano é ele também usar
`FERRAMENTAS` de `@sentinela/ia` (convertendo o JSON Schema para pi-schema), para os dois runtimes terem as mesmas ferramentas de cobrança.
