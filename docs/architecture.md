# Arquitetura

## Visão
```
Cidadão (navegador) ──HTTPS──▶ Worker "sentinela"  (Hono)
                                 ├─ /             → Static Assets (web/dist, React)
                                 ├─ /api/gastos, /api/investigar, /api/fornecedores  → @sentinela/core (determinístico, sem IA)
                                 ├─ /api/agente   → Durable Object AgenteCidadao (um por cidadão) ── Pi Durable ── Workers AI / AI Gateway
                                 └─ /api/admin/*  → token próprio; orçamento, sincronizações, kill switch
                               D1 "sentinela"  (prata + ouro + usuários + LAI + custos + auditoria)
                               R2 (bronze)  — pendente de ativação
Legado projeto antigo (privado) ──(cópia, somente leitura)──▶ importador privado ──▶ seed SQL ──▶ D1
```

## Camadas
- **`@sentinela/core`** — regras de negócio puras em TypeScript, sem dependência de runtime: consultas parametrizadas, classificadores,
  lacunas, redação LAI, máquina de estados, prazos, ModelRouter, orçamento, segurança. Testado em Node (`node:sqlite`) com os mesmos SQL do D1.
  É a camada que permite trocar o harness de agentes no futuro (prompt §7).
- **Worker** — autenticação de sessão, autorização, roteamento, adaptação D1 ↔ core, DOs de agentes.
- **Agentes** — `AgenteCidadao` (implementado). Planejados: `AgenteMunicipal` (1 por município, Radar), `AgenteEngenheiro`,
  `AgenteRevisor`, `AgenteInvestigacao` (só se precisar de isolamento/estado próprio). Papéis (Vigia, Investigador, Fiscal, Arquivista,
  Escrivão, Mensageiro, Revisor, Diretor, Engenheiro) começam como conjuntos de ferramentas, não como objetos separados.

## Princípios aplicados
1. Código determinístico para números; IA só para conversar, planejar e redigir.
2. Dados com proveniência: toda linha prata aponta para uma `sincronizacao` (origem, hash, completude); consultas só leem `publicada = 1`.
3. Ausência de dado por falha técnica nunca é "ausência de gasto" (aviso explícito na resposta).
4. Multiusuário desde o 1º dia: id de usuário vem do servidor (cookie HMAC); dono gravado no DO; todas as consultas privadas filtram por dono.
5. Nada sai do sistema sem aprovação humana (kill switch de ações externas começa **ligado**).

## Fluxo da 1ª entrega vertical (implementado)
1. Cidadão abre o site, escolhe Criciúma, pergunta ("Quanto a prefeitura gastou com shows em 2025?").
2. `interpretarPergunta` → palavras + ano + categoria (sem IA).
3. `buscarGastos` (FTS5 + classificador portado do legado) → totais (pago/liquidado/empenhado), por ano, credores, registros-fonte, SQL reproduzível.
4. `identificarLacunas` → documentos faltantes (contrato/processo, comprovação de entrega, saldo).
5. `redigirPedidoLai` → rascunho item a item com números de empenho reais e fundamentação.
6. Investigação, evidências (classificadas) e pedido (estado `rascunho`, chave de idempotência) salvos no D1 com dono.
7. Interface mostra a próxima etapa: revisar; envio só com aprovação e com o cidadão digitando CPF/captcha.
Alternativa conversacional: o mesmo fluxo pelo agente Pi com as ferramentas `buscar_gastos`, `ranking_fornecedores`, `criar_investigacao`.
