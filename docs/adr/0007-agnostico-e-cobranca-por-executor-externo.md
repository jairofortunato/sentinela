# ADR-0007 — Agnóstico de infraestrutura e modelo; cobrança por executor externo

Data: 2026-12-03 · Estado: aceito

## Contexto
O Jairo quer o Sentinela como app web **e** como código aberto que qualquer pessoa possa rodar com a própria infraestrutura,
o próprio modelo e o próprio agente. A cobrança ("quero cobrar o prefeito de X") precisa achar o contato oficial e enviar a partir
do e-mail do cidadão. Na web isso acontece pelas ferramentas de navegador (Claude in Chrome); fora dela, por qualquer ferramenta.

## Decisão
1. A API vira um pacote (`@sentinela/api`, `criarApp(deps)`). Worker e Node são só adaptadores (banco, segredo, agente).
2. `@sentinela/ia` define `Provedor` com duas implementações: a Anthropic (SDK oficial) e uma compatível com `/chat/completions`
   (Ollama, LM Studio, vLLM, OpenRouter, Groq...). O catálogo de ferramentas é único.
3. O agente pessoal do cidadão entra por **MCP** ou HTTP, com token `stk_`: o banco guarda só o hash, e os escopos não incluem aprovar.
4. O servidor **nunca** envia e-mail. A cobrança aprovada vira uma **tarefa** idempotente (`execucao_id`) para um executor externo:
   o próprio cidadão (`mailto` ou copiar) ou o agente dele, que pede confirmação final. Em dúvida, o estado vira `envio_incerto` e só o cidadão resolve.
5. Contato só de domínio oficial, conferido pelo servidor na página citada.

## Consequências
- Não há SMTP, OAuth do Gmail nem segredo de e-mail no servidor. A responsabilidade e a autoria da mensagem ficam com o cidadão.
- Um agente comprometido pode no máximo criar rascunhos e executar o que o cidadão já aprovou.
- O agente do Worker (Pi) ainda não usa o catálogo único (pendência registrada em docs/agnostico.md).
- A licença de código aberto ainda **não foi escolhida** (decisão do Jairo).
