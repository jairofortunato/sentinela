# Roadmap

Entregas verticais, na ordem do prompt (§28–29). Cada item só fecha com teste.

1. **Agora (dev local)** — Fluxo 1 Criciúma ✅. Próximos: agente salvar investigação com confiabilidade; tela "Minhas investigações"; aprovar/rejeitar rascunho LAI (máquina de estados via API).
2. **Coletor Betha em TS** (Workflow por consulta; particionamento ano×entidade; página 2000/50; aceitar só se contagem bater; snapshot bronze no R2; publicar só se completo) + teste de equivalência com `sync.py`.
3. **Florianópolis** — sistema da Prefeitura; e-Pública da Câmara (exercício corrente) + SICONFI para série histórica; fluxo 2.
4. **LAI ponta a ponta** — Browser Run + Live View/handoff (cidadão digita CPF e resolve captcha); confirmação de protocolo; prazos; fluxo 3 (importar resposta, análise item a item, compartilhar versão revisada).
5. **Radar + Engenheiro** — cron por município; saúde de conector; regras do legado; fluxo 4 (simular quebra de esquema, propor correção em sandbox, PR, aprovação, rollback).
6. **Acervo** (PublicationGateway, tarja real de PDF, consentimento em níveis), **e-mail** (aliases aleatórios), **Estúdio** (Remotion), **Comunicação** assistida.
7. **Produção** — revisão de segurança/LGPD, beta fechado, deploy só com aprovação.
