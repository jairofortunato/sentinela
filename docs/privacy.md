# Privacidade e LGPD

- **Minimização**: o Sentinela não pede CPF; o cidadão digita CPF direto no formulário oficial durante o handoff do navegador. Usuário = id aleatório; e-mail só como hash quando houver login.
- **Dados públicos com pessoas físicas**: credores MEI trazem CPF no nome → mascarado na importação (`***.xxx.xxx-**`) e na exibição. Folha de pagamento (nomes e salários) **fora** do MVP público.
- **Privado por padrão**: investigações e pedidos são do dono; compartilhamento começa em `privado`; nenhum nível público vem ligado.
- **Acervo** (futuro): só via PublicationGateway, com versão sanitizada (remoção real de texto e metadados, não tarja visual), revisão humana e registro da decisão. Consentimento do solicitante não autoriza expor dados de terceiros.
- **Provedores de IA**: só enviar o necessário; preferir Workers AI; com AI Gateway, avaliar ZDR (Zero Data Retention) e desligar log de conteúdo sensível.
- **Direitos do titular** (pendente): exportar e excluir conta; política de retenção.
- **Legado**: arquivos com dados pessoais listados em `docs/fontes-municipais.md` §7 não são copiados.
