# Cobrança cidadã

O "C" do Sentinela. O cidadão escolhe **quem** cobrar (um cargo de um órgão) e **por quê**. O Sentinela monta o texto só com fatos
registrados e com fonte. O cidadão revisa, assina e **aprova**. O envio sai do e-mail do próprio cidadão, feito por ele ou pelo agente
pessoal dele, sempre com confirmação final.

## Motivos
| motivo | quando | base |
|---|---|---|
| `lai_sem_resposta` | pedido LAI protocolado e com o prazo vencido | Lei 12.527/2011, arts. 11, 32 I e 40 |
| `esclarecimento_gasto` | investigação com gasto e lacunas (contrato, comprovação) | dados do portal + lacunas registradas |
| `transparencia_ativa` | dado que deveria estar no portal e não está | art. 8º da LAI, LC 131/2009 |

## Estados
`rascunho → aprovada → em_execucao → enviada → respondida | sem_resposta`. Também há `falhou`, `cancelada` e
`envio_incerto`: só o cidadão resolve um `envio_incerto`, e ninguém reenvia às cegas.
Toda transição grava um evento com quem fez (`usuario:…` ou `agente:<nome do token>`).

## Canais (cobrar "em todo lugar oficial")
Uma cobrança sai pelos canais que o cidadão marcar. O padrão é marcar todos os canais verificados do órgão. Cada canal vira um **envio**,
com estado, execução e comprovante próprios. A aprovação vale para o conjunto listado e só para ele: mudar canais devolve a cobrança para rascunho.

| canal | como o agente executa | o que é do cidadão |
|---|---|---|
| e-mail | conta de e-mail do cidadão no navegador | o "sim" final |
| formulário (ouvidoria, fale conosco, e-SIC) | abre o formulário e preenche assunto e mensagem | login, nome, CPF, e-mail, captcha, "sim" |
| WhatsApp oficial | `web.whatsapp.com/send?phone=…`, sem texto na URL, usando o **texto curto** | ler o QR code, "sim" |
| mensagem direta ao perfil oficial | botão "Mensagem" do perfil (Instagram, Facebook, X…), **nunca comentário ou post** | estar logado, "sim" |
| telefone | não executa: é manual, com o texto curto como roteiro | ligar |

O **texto curto** tem menos de 600 caracteres e é gerado com os mesmos fatos. Também precisa de assinatura antes de aprovar.
O estado da cobrança resume os envios: algum com o agente → `em_execucao`; algum incerto → `envio_incerto`; algum enviado → `enviada`.

## Pedido LAI protocolado pelo agente
1. O cidadão aprova o rascunho em Meus pedidos.
2. `POST /api/pedidos/:id/tarefa` (MCP `pegar_tarefa_protocolo_lai`) devolve o formulário oficial, o assunto, o texto, os passos e o `execucao_id`.
   O formulário vem de `orgaos.canal_lai_url` ou de um contato `sic`/`formulario` verificado.
3. O agente preenche o pedido. Login, CPF, dados pessoais e captcha ficam com o cidadão: enquanto isso o agente informa `intervencao`, e depois retoma com o mesmo `execucao_id`.
4. O agente mostra o formulário e espera o "sim". Depois do envio, informa `protocolado` com o número e a data.
   Isso leva a `protocolo_pendente_confirmacao`: **o número só vale e o prazo legal só começa quando o cidadão confirma** na tela.
5. Na dúvida, o agente informa `incerto`. O cidadão confere e confirma, ou marca "não foi registrado". Nunca há protocolo duplicado.

Criciúma (conferido em 2026-12-03): o formulário de pedido LAI fica em `transparencia.criciuma.sc.gov.br/especialidades/relatoriolarge/60`.
Ele pede CPF, nome e e-mail, entidade, descrição, anexos e **reCAPTCHA**, sem login. Canais oficiais achados no site:
- e-mail do gabinete;
- Instagram `@prefcriciuma`;
- Facebook `prefeituracriciuma`;
- ouvidoria (formulário hospedado em `criciuma.webbrain.app.br`, linkado pelo site oficial);
- telefone (48) 3431-0200.

Não há WhatsApp oficial publicado no site.

## Contatos oficiais
- A **fonte** precisa ser uma página de domínio público (`.gov.br`, `.leg.br`, `.mp.br`, `.jus.br`, `.def.br`, `.tc.br`).
  O e-mail precisa ser institucional (domínio público). Gmail ou e-mail "deduzido" não servem.
- Formulário hospedado por fornecedor e perfil de rede social só ficam verificados se o **site oficial linka para eles**.
- Quem acha o contato (o cidadão ou qualquer agente) informa a **URL da página oficial**. O servidor baixa a página e confere se o valor aparece nela.
  Ele aceita as ofuscações `[at]`, `(arroba)` e `&#64;`. Se o valor aparece, o contato fica `verificado`. Se não, fica `proposto` até um admin conferir em Admin → Contatos.
- `orgaos.site_oficial` (migration 0008) diz ao agente por onde começar a busca.

## Quem pode o quê
| ação | cidadão (cookie) | agente (token `stk_`) |
|---|---|---|
| consultar, investigar, buscar contatos | ✅ | ✅ `ler`/`preparar` |
| propor contato, preparar ou editar rascunho | ✅ | ✅ `preparar` |
| **aprovar**, cancelar, criar ou revogar token | ✅ | ⛔ 403 |
| pegar a tarefa de envio (só se já aprovada) | ✅ | ✅ `executar` |
| informar `enviada`, `falhou` ou `envio_incerto` | ✅ | ✅ (com o `execucao_id` da tarefa) |
| marcar `respondida` ou `sem_resposta`, resolver `envio_incerto` | ✅ | ⛔ |

Limites: 5 cobranças por dia por cidadão, sem repetir o mesmo alvo e motivo em 7 dias, e um filtro de ofensa ou ameaça no texto.
Aprovar exige destino verificado e assinatura (sem `[seu nome]`).

## A tarefa do agente
`POST /api/cobrancas/:id/tarefa` devolve o destino, a fonte do destino, o assunto, o corpo, os passos, as regras e o `execucao_id`. O endpoint é idempotente:
chamá-lo de novo devolve o mesmo `execucao_id`, e depois do envio ele recusa. O agente abre o e-mail **do cidadão**, preenche exatamente,
mostra a mensagem, espera um "sim" explícito, envia e informa o resultado com um comprovante.
O servidor do Sentinela **nunca** envia e-mail.

## Roteiro de teste com Claude in Chrome (o que foi feito em 2026-12-03)
1. Em Conectar agente, crie um token e rode `claude mcp add sentinela --env SENTINELA_URL=http://localhost:8787 --env SENTINELA_TOKEN=stk_… -- node <repo>/mcp/src/main.ts`.
2. No Claude Code, peça: "quero cobrar o prefeito de Criciúma sobre os gastos com shows em 2025".
3. O agente chama `buscar_contatos`. Não há contato, então ele abre `site_oficial` no Chrome e acha o e-mail
   (no teste: `recepcao.gabinete@criciuma.sc.gov.br`, na página `https://transparencia.criciuma.sc.gov.br/unidades`). Depois chama `propor_contato`, e o resultado é **verificado**.
4. O agente chama `investigar` e `preparar_cobranca`, que devolve o link `/#/cobrancas/<id>`.
5. **Você** abre o link, troca `[seu nome]`, salva e clica em **Aprovar envio**.
6. Peça ao agente: "envie a cobrança <id>". Ele chama `pegar_tarefa_envio`, abre o seu Gmail no Chrome, preenche, mostra e pergunta.
   Ele só envia depois do seu sim e então chama `informar_resultado_envio`.
