# Fluxo LAI

Estados (implementados em `packages/core/src/lai.ts`): rascunho → aguardando_revisao → aprovado → preenchendo_formulario ⇄ aguardando_intervencao_humana → aguardando_envio → protocolo_pendente_confirmacao → protocolado → aguardando_resposta → (prazo_prorrogado) → respondido_integralmente | respondido_parcialmente | indeferido | prazo_vencido → recurso_em_preparacao → recurso_protocolado → encerrado.

- **Dúvida se enviou**: fica em `protocolo_pendente_confirmacao` até confirmação humana; nunca volta sozinho a preencher.
- **Prazos**: 20 dias corridos (+10 com prorrogação justificada), art. 11 §§1º–2º da Lei 12.527/2011; recurso em 10 dias da ciência (art. 15). Regulamentos municipais: **Criciúma — Decreto SG nº 1.617/2026** (06/11/2026, revogou o SA 1.057/2015; recurso em 10 dias à autoridade superior, decisão em 5 dias, art. 21); **Florianópolis — Decreto nº 27.073/2024** (pedidos pela Fala.BR). Ver `docs/fontes-municipais.md`.
- **Redação**: itens específicos, com nº do empenho, ano, entidade, credor e valor pago; pedido de acesso parcial (art. 7º §2º) e formato digital (art. 11 §5º).
- **Particularidades conhecidas** (legado): e-SIC Betha com reCAPTCHA; preencher texto antes do dropdown de Entidade; recurso de Criciúma limitado a 2.000 caracteres; respostas como MEM via Gdoc; "Deferido" sem entrega de informação; anexos .xlsx que não chegam.
- **Legado**: pedidos antigos feitos fora do Sentinela serão importados com `importado_legado = 1` após revisão do Jairo; nunca reenviados.

## Ciclo implementado no MVP (fluxo 3)

1. Investigação gera `rascunho` com itens (`pedido_itens`).
2. Cidadão edita/aprova (`aguardando_revisao` → `aprovado`, só por `usuario:<id>`).
3. Cidadão protocola **fora** do sistema e informa número e data (`aguardando_envio` → `protocolado` → `aguardando_resposta`, prazo calculado).
4. Cidadão cola a resposta → `respostas_lai` (privada) → análise determinística item a item (negativa / entrega / dado concreto,
   com trecho e sinais) → estado `respondido_integralmente | respondido_parcialmente | indeferido`. O cidadão corrige cada item.
5. Itens não atendidos → rascunho de **recurso** (art. 15 da LAI + regulamento municipal). Não é enviado.
6. "Compartilhar no Acervo" → PublicationGateway (`sanearParaPublicacao`: CPF, e-mail, telefone, dados bancários, RG) →
   `acervo` em `pendente_revisao` → admin publica ou rejeita. Só `publicado` aparece em `/api/acervo`.
