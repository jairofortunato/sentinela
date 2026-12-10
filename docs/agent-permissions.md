# Permissões dos agentes

| Agente / papel | Lê | Escreve | Externo | Observações |
|---|---|---|---|---|
| AgenteCidadao (implementado) | dados públicos do município (empenhos, credores); investigações do próprio dono | investigação, evidências, **rascunho** LAI do próprio dono | nada | dono fixado pelo servidor; municípios só da lista ativa; `maxTurns` 6; orçamento checado antes de cada conversa |
| AgenteMunicipal / Radar (planejado) | dados públicos; Acervo publicado | alertas, indicadores | leitura de portais públicos | nunca lê e-mails ou dados privados de cidadãos |
| Escrivão (planejado) | pedidos do dono | estados do pedido | preencher formulário via Browser Run | envio só depois de aprovação explícita; CPF/captcha pelo cidadão; idempotência por `chave_idempotencia` |
| Engenheiro (planejado) | amostras de resposta, código do conector | branch/PR | sandbox sem segredos de produção | não pode alterar permissões, aprovação, segurança, orçamento |
| Revisor (planejado) | o que for submetido à revisão | parecer | nada | |

Regras gerais: nenhuma ferramenta recebe "usuário" como parâmetro do modelo; nenhum agente concede permissão a si mesmo; transições de LAI que exigem humano (`aprovado`, `protocolado`, `recurso_protocolado`) não são acessíveis a ferramentas de agente.
