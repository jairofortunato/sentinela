# Estado da implementação

Atualizado: 2026-12-03. Legenda: ✅ feito e testado · 🟡 parcial · ⏳ pendente · ⛔ bloqueado (depende do Jairo).
**Plano: Workers Free** (decisão do Jairo: "vamos sem a conta paga por enquanto"). Tudo abaixo roda local com `scripts/wr dev`.

## MVP — os 4 fluxos
| Fluxo | Estado | Como verificar |
|---|---|---|
| 1. Criciúma: pergunta → evidências → rascunho LAI | ✅ | `POST /api/investigar` (município 4204608) ou a tela Investigar |
| 2. Florianópolis: idem | ✅ (só 2026; ver limitações) | município 4205407 — shows 2026 = R$ 5.173.287,57 em 27 empenhos |
| 3. Aprovar → protocolo do cidadão → resposta → análise item a item → recurso → Acervo revisado | ✅ | tela Meus pedidos; teste `respostas.test.ts` |
| 4. Saúde do conector → deriva → reparo proposto e validado → aprovação/rollback | ✅ | tela Admin → "Verificar fontes agora"; teste `saude.test.ts` |

## Cobrança + agnóstico (2026-12-03, ADR-0007)
| Item | Estado | Como verificar |
|---|---|---|
| 5. Cobrança: contato oficial conferido na página → rascunho com fatos → aprovação SÓ humana → tarefa idempotente para o executor → resultado | ✅ | tela Cobranças; `docs/cobranca.md`; testes `cobranca.test.ts` e `packages/api/test/autorizacao.test.ts` |
| Token pessoal de agente (`stk_`, escopos ler/preparar/executar, nunca aprovar) | ✅ | tela Conectar agente |
| Servidor MCP (`mcp/`, 13 ferramentas) | ✅ | testado por stdio contra o dev local |
| Self-host Node + SQLite (`servidor/`) com a MESMA API | ✅ | `node servidor/src/main.ts` (testado com seed da Câmara de Florianópolis: 810 empenhos) |
| IA agnóstica (`packages/ia`): Anthropic SDK (opus 5.5, fallback no servidor) e compatível com OpenAI/Ollama | ✅ código e testes com provedor falso · ⏳ teste com chave real |
| Agente do Worker (Pi) usando o catálogo único de ferramentas | ⏳ (ver docs/agnostico.md) |
| Teste real com Claude in Chrome | 🟡 o e-mail `recepcao.gabinete@criciuma.sc.gov.br` foi achado no site oficial e verificado; o rascunho `cob_42cb011949b03d6f91609099` está no D1 local **aguardando o Jairo assinar e aprovar**; o envio pelo Gmail ainda não foi testado |
| Cobrança multicanal (e-mail, formulário, WhatsApp, mensagem direta a perfil oficial, telefone manual) + texto curto | ✅ migration 0009; testes `canais.test.ts` · no D1 local, a cobrança `cob_42cb…` tem 5 canais reais de Criciúma verificados |
| Pedido LAI protocolado pelo agente (o cidadão faz login, dados, captcha e o "sim"; o protocolo só vale depois da confirmação dele) | ✅ código e testes · ⏳ teste real no formulário de Criciúma (reCAPTCHA) com o Jairo |
| Licença open source | ✅ AGPL-3.0 (2026-12-10) |

Correção: a fonte citada em evidências e cobranças agora lista só as cargas que entram na consulta (antes saía a primeira carga do município, por exemplo 2024 numa pergunta sobre 2025).

Testes: core **38** + api **3** + ia **5** passando (`pnpm -r --if-present test`). Antes: `pnpm --filter @sentinela/core test` → **28 passando** (inclui regressão contra o legado, IDOR, máquina LAI,
PublicationGateway, deriva simulada, limite de consultas D1 do plano Free). Typecheck limpo em core, worker e web.

## Interface e IA local (2026-12-10)
- ✅ Nova interface: página inicial com a AMREC em ASCII animado + lista de cidades; página por cidade (`#/cidade/<slug>`) com cores e bandeira
  (Wikimedia Commons, `docs/bandeiras.md`), mapa IBGE em ASCII (`scripts/gera_mapas.py` → `web/src/mapas.json`), fonte monoespaçada.
- ✅ IA = Claude Code local (`SENTINELA_IA_PROVEDOR=claude-code`), testado: perguntas de Criciúma respondidas pelo MCP em ~25–30 s.
- ⏳ Dados das outras cidades da AMREC (só Criciúma e Florianópolis carregadas); tela de resultado da consulta direta ainda no estilo antigo.

## Dados carregados (D1 local)
| Fonte | Linhas | Validação |
|---|---|---|
| Criciúma, Betha 34845, 2024/2025/2026 | 15.026 / 16.714 / 18.231 | ids únicos = `totalHits` da API; equivalência com o legado: 0 registros perdidos, 2024 pago idêntico ao centavo |
| Florianópolis Prefeitura, e-Pública 2002, 2026 | 33.616 | linhas e pago/empenhado/liquidado idênticos aos totais do portal |
| Florianópolis Câmara, e-Pública 1018, 2026 | 810 | idem |

A importação do legado (`legado-criciuma-empenhos-2026-11-03`) foi **despublicada e removida da prata** ao entrar a coleta nova.
`data/teste.db` continua com o legado para os testes de regressão.

Atualizar os dados:
```
node scripts/coleta-betha.ts --anos 2024,2025,2026            # → data/seed_criciuma_betha.sql (~5 min)
node scripts/coleta-epublica.ts --ano 2026                     # → data/seed_florianopolis.sql (~30 min, Prefeitura é lenta)
scripts/wr d1 execute sentinela --local --file ../data/seed_criciuma_betha.sql
scripts/wr d1 execute sentinela --local --file ../data/seed_florianopolis.sql
```
Cargas que não fecham a contagem são gravadas mas **não publicadas**; a anterior continua valendo.

## Fundação
- ✅ Conta Cloudflare isolada (`scripts/wr`, ADR-0001) · ✅ migrations 0001–0009 · ✅ ModelRouter · ✅ orçamento + kill switch
- ✅ Agente Pi (`AgenteCidadao`) com Workers AI; falha/limite diário do modelo → mensagem amigável, consulta direta segue funcionando
- ✅ Free: teto diário de IA US$ 0,10 (≈ 10 mil neurons grátis); fluxos < 45 consultas D1/requisição (teste); cron diário de saúde
  dos conectores (`0 9 * * *`, só vale após deploy); cargas substituídas são apagadas da prata (limite de 500 MB)
- ✅ Sessão anônima com cookie HMAC; tudo privado filtra por dono; admin por token próprio
- ⏳ Login real (link por e-mail) · ⏳ staging/produção
- ⛔ Deploy: precisa ampliar a chave (D1 Edit) e criar o D1 remoto — **aguarda aprovação do Jairo**
- ⛔ R2 (bronze hoje fica em `data/bronze/`), AI Gateway, Browser Run além de 10 min/dia, Containers

## Pendências
- 🟡 Agente conversacional não chama `criar_investigacao` sozinho de forma confiável (a consulta direta cobre o fluxo)
- ⏳ Florianópolis antes de 2026: e-Pública só entrega o exercício corrente → SICONFI (agregado por função) ou download pelo site
- ⏳ Câmara de Criciúma e CriciúmaPrev (Betha, mesmos conectores), contratos/licitações (PNCP)
- ⏳ Resposta LAI em PDF/anexo (hoje: colar texto) · ⏳ protocolo automático via Browser Run (⛔ Free)
- ⏳ Importar os pedidos LAI do legado (aguarda revisão humana; **prazos de 04/12/2026 no legado — protocolo 29455 e pedidos 6–13**)
- ⏳ Radar de anomalias, Estúdio, Comunicação, revisão de segurança/LGPD completa

## Limitações conhecidas
- Betha: a listagem não traz elemento, função, contrato, licitação nem CNPJ (só como filtro). 23 registros (0,05%) sem entidade:
  a API não deixa filtrá-los por entidade; entram pela passada de complemento.
- Análise de resposta LAI é por regras (negativa/entrega/dado concreto): é proposta, o cidadão confirma item a item.
- PublicationGateway é conservador (CPF, e-mail, telefone, dados bancários, RG); nomes de pessoas físicas não são removidos
  automaticamente → a revisão humana do Acervo é obrigatória.
- Categorias fora de "shows" usam só palavras (sem classificador); a interface avisa.

## 2026-12-10 (tarde): ações depois da resposta da IA

- **Login sem senha** (`migrations/0010_login.sql`, `packages/core/src/login.ts`): nome + e-mail + código de 6 dígitos (10 min, 5 tentativas).
  No servidor local o código aparece na tela; fora do local só no terminal (falta ligar um serviço de e-mail). Guarda nome e e-mail (a LAI exige
  identificar quem pede). CPF nunca. Ao entrar, o que a pessoa fez anônima passa para a conta.
- **"Pedir informação (LAI)"**: `POST /api/acoes/lai` → a IA chama `criar_pedido_lai` (core `pedido_livre.ts`) e abre `#/pedidos/:id`. Aprovar exige login.
- **"Preencher no meu Chrome"** (tela do pedido aprovado): `POST /api/pedidos/:id/preencher` → `claude -p --chrome` com token de escopo
  `executar`, pega a tarefa de protocolo e preenche nome, e-mail, assunto e texto no formulário oficial. Não digita CPF, não resolve captcha e
  NÃO clica em Enviar; marca "intervenção". Alternativa: "Copiar texto e abrir formulário".
- **"Cobrar representantes"** (prefeito, vereadores, ouvidoria, controle interno): `POST /api/acoes/cobranca` → a IA registra a investigação
  (`sem_pedido_lai`), acha os canais oficiais (lê o site oficial; o servidor só marca "verificado" se o valor aparece na página) e cria o rascunho
  da cobrança. O envio continua exigindo aprovação na tela.
- A IA local (Claude Code) agora tem WebFetch/WebSearch para achar contatos oficiais.
- Pendência: o classificador pega "Show Car" em buscas por "show" (falso positivo).

## 2026-12-10 (noite): dados de outras cidades

- `migrations/0011_amrec.sql`: 11 cidades da AMREC + Prefeitura/Câmara de cada (portais Betha conferidos em 04/12; IPM sem portal_url).
  `MUNICIPIOS_ATIVOS` inclui todas; `/api/municipios` marca `dados` pelo que está carregado (antes era fixo).
- `scripts/descobrir-betha.ts --portal <hash>`: lista as consultas e aponta a de empenhos ("Execução Detalhada de Despesas").
  `scripts/coleta-betha.ts` aceita `--portal --ibge --consulta` (campos idênticos aos de Criciúma: 33/33 conferidos em Nova Veneza).
- Nova Veneza 2025–2026 carregada no banco local (4.421 + 4.181 empenhos, contagem = total da API).
- `scripts/ipm_csv_para_db.py` copiado do legado (genérico, sem dado pessoal).
- Página pública `#/dados` ("Pegue os dados da sua cidade"), link no menu e no rodapé.
- Cloudflare (conta Tigre Onça): a chave do .env dá "Authentication error" em D1 e o R2 está desativado (10042). Nada publicado.
- Decisão de segurança: **nenhuma chave da Cloudflare vai para o repositório**, nem de leitura. Leitura pública = API do próprio site
  (GET/POST de consulta, sem login) e arquivos de banco para baixar (R2 público, quando ativado).

## 2026-12-10: no ar

- Site: https://sentinela.tigresonca.workers.dev (Workers Free). D1 `sentinela` (24b09783…) com Criciúma 2024–26, Florianópolis 2026 e Nova Veneza 2025–26.
- Na web: busca nos dados funciona; IA (IA_ATIVA=0, falta crédito de Workers AI), login (falta serviço de e-mail) e preenchimento no Chrome
  aparecem como "em breve" e mandam para "Use no seu computador" (#/dados). `/api/recursos` diz o que cada servidor oferece.
- Chave `sentinela-tigreonca`: + D1 Edit, + Workers AI Read. Falta R2 (precisa ativar o R2) — depois: Workers R2 Storage Edit.
- Segredos SESSION_SECRET e ADMIN_TOKEN via `wrangler secret`; o ADMIN_TOKEN fica só no `.env` local (ADMIN_TOKEN_WEB).
- Repositório público: https://github.com/jairofortunato/sentinela (AGPL-3.0). Material do mantenedor em `privado/` (fora do git).

## 2026-12-10 (noite): R2, 10 cidades e correção de CPF

- R2 ativado; chave + Workers R2 Storage Edit. Bucket público `sentinela-dados` (r2.dev): `v1/<cidade>.sql.gz` + `v1/index.json` (SHA-256).
- D1 do site com 10 cidades (Criciúma, Florianópolis, Içara, Forquilhinha, Cocal do Sul, Orleans, Lauro Müller, Balneário Rincão,
  Siderópolis, Nova Veneza), 221 MB. Urussanga fica de fora: o portal não tem "Execução Detalhada de Despesas" (só "Pagamentos de empenhos").
- **Incidente corrigido:** históricos de empenho traziam CPF completo de pessoas (decisão judicial, acolhimento institucional). O conector
  só mascarava `credor_doc`. Ficou exposto no site de ~14h40 a ~19h de 10/12/2026 (busca por palavra). Agora `sqlEmpenho` mascara
  credor_nome, credor_doc e historico em todos os conectores; `mascararCpf` cobre CPF com dígito a mais; 710 linhas corrigidas no D1 e
  nos seeds; índice FTS reconstruído. Downloads gerados depois da correção.
- Plano Workers continua Free (Upgrade não feito).

- 2026-12-10: IA ligada no site (IA_ATIVA=1, Workers AI na cota grátis). Teto de US$ 2/dia (configuracoes.orcamento_ia_usd_diario) e kill_switch_agentes; ao esgotar a cota, avisa e a busca direta segue. Teste: Içara/shows 2025 em 10 s, US$ 0,0012.

## 2026-12-11 — Conferência do D1 e coleta piloto de Tubarão

- O D1 remoto `sentinela` respondeu com a chave do projeto e tem 241.341 empenhos em 21 cargas publicadas de 10 municípios, ocupando cerca de 222 MB. A API pública confirmou a cobertura. Urussanga, Morro da Fumaça e Treviso seguem sem empenhos no site.
- O D1 remoto `sentinela-registros` existe e aguarda `0001_registros.sql`. O endpoint `/api/registros/resumo` retornou HTTP 500 e há arquivos de coleta em `data/registros/` que ainda precisam ser carregados.
- O piloto da Prefeitura de Tubarão (IBGE 4218707, consulta Betha 367574) gravou `data/seed_tubarao_betha.sql`, com 11.417 empenhos de 2025 e 14.291 de 2026. As duas contagens fecharam com a fonte. A carga foi testada em SQLite com as migrações do projeto, um cadastro temporário da cidade, chaves estrangeiras e busca textual.
- Para incluir Tubarão no site, cadastrar o município no D1 e nos catálogos da API e da interface, dimensionar a carga e a atualização do índice para a cota do D1 e publicar. A coleta piloto ficou local.

## 2026-12-12 — Primeiro lote Betha do Sul de SC no Cloudflare

- Cadastradas as prefeituras de Braço do Norte, Capivari de Baixo, Maracajá e Tubarão na migração `0012_municipios_sul.sql` e no catálogo do Sentinela. Os portais e as contagens por ano estão em `docs/fontes-municipais.md`.
- O D1 remoto recebeu 75.856 empenhos de 2025 e 2026. A carga foi feita por município, com inserção no índice de busca somente das novas linhas. As oito cargas foram publicadas após conferir no D1 as contagens, os registros únicos, os totais pagos e o índice.
- O D1 de empenhos passou a 317.197 registros publicados de 14 municípios, em cerca de 308 MB. O banco `sentinela-registros` recebeu a migração inicial e está pronto para futuras importações.
- O Worker foi publicado com o catálogo ampliado. A API pública confirmou os dois anos e o total de cada cidade. A busca por palavra retornou empenhos para as quatro prefeituras.
