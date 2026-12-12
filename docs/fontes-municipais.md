# Fontes municipais — Santa Catarina

Verificado em 2026-12-02. Códigos IBGE: **Criciúma 4204608**, **Florianópolis 4205407**.

## Resumo do que está conectado

| Município | Órgão | Sistema | Conector | Cobertura carregada | Validação |
|---|---|---|---|---|---|
| Criciúma | Prefeitura (+ fundos, FMS, fundações, Hospital Materno Infantil) | Betha Cloud, portal `n4W91vnHptoBkiHKAxioOA==`, consulta 34845 | `scripts/coleta-betha.ts` | empenhos 2024–2026 | ids únicos = `totalHits` da API, ano a ano |
| Florianópolis | Prefeitura (entidade **2002**, com 21 unidades gestoras: FMS, IPREF, COMCAP, FLORAM, fundações...) | e-Pública (Pública Tecnologia) | `scripts/coleta-epublica.ts` | empenhos **2026** | linhas = `pagination.size` **e** pago/empenhado/liquidado = `totais` do portal, ao centavo |
| Florianópolis | Câmara Municipal (entidade **1018**) | e-Pública | idem | empenhos 2026 | idem |

Ainda não conectados: Câmara de Criciúma (Betha `jg9kPQozoYHFBWPJJH8PTw==`), CriciúmaPrev (`xtm-oFnZ0bvw0RqYWghI0A==`), contratos/licitações via PNCP.

## Expansão Betha no Sul de SC

Consultas de empenhos das prefeituras verificadas em 2026-12-11. Cada ano foi conferido pelo total de registros únicos informado pela Betha.

| Município | IBGE | Portal Betha | Consulta | 2025 | 2026 |
|---|---:|---|---:|---:|---:|
| Braço do Norte | 4202800 | `t8tRxaCxnprOrx3wT4j9Rg==` | 83101 | 10.686 | 10.647 |
| Capivari de Baixo | 4203956 | `WoX7ri29kYSfRHb2NutHSA==` | 43606 | 8.387 | 8.269 |
| Maracajá | 4210407 | `u2u6LKMwHbA9G1EAo4nZCA==` | 66559 | 6.437 | 5.722 |
| Tubarão | 4218707 | `1LgSJKOS-4yIyqEJei_FhA==` | 367574 | 11.417 | 14.291 |

## Pegadinhas por fonte

### Betha (Criciúma)
- Acesso anônimo igual ao de qualquer visitante (OAuth `access_mode=anonymous`, scope `transparencia.public`, token ~54 min).
- O campo de ano da consulta 34845 é **`anoExercicio`** (não `ano`).
- A API exige `sortBy` e pagina com ordem **instável** em empates: dividir por `anoExercicio` → `nomeEntidade` até cada pedaço caber
  em uma chamada (≤ 2000), e só então paginar por ordenação fina. `nomeEntidade` só existe como filtro: **não volta no registro**,
  por isso o coletor sempre divide por entidade e repõe o valor.
- Dividir por valores perde linhas com o campo vazio (4 em 2025): o coletor faz uma passada de **complemento** paginando o bloco
  pai por várias ordenações e unindo por id até fechar a contagem. Essas linhas ficam com entidade "(não informada na fonte)".
- `filtro/<campo>/MIN` sem `allConfigs=true` devolve só 5 valores.
- A listagem (`busca-textual`) devolve só ~10 campos por registro (número, data, credor, histórico, valores, órgão). Elemento,
  função, programa, recurso, contrato, licitação e CNPJ existem **apenas como filtros**: vêm vazios (igual no legado). Para tê-los
  seria preciso particionar também por esses campos (mais chamadas) — fica para quando houver necessidade concreta.
- Equivalência com o legado (2026-12-02): nenhum registro do legado ausente; 2024 com pago idêntico ao centavo; diferenças em
  2025/2026 são pagamentos posteriores à coleta do legado (03/11/2026).

### e-Pública (Florianópolis)
- `POST https://transparencia.e-publica.net/epublica-portal/rest/florianopolis/despesa/avancado/empenhos/listAll?ano=AAAA&entidade=NNNN`,
  página começa em **1**, até 300 linhas. A Prefeitura (2002) leva ~13 s por chamada; a Câmara (1018) é instantânea.
- Fora do navegador a API devolve **só o exercício corrente**. Anos anteriores: SICONFI (agregado) ou download pelo site.
- O total "empenhado" do portal é **líquido de anulações** (`valorEmpenhadoLiquido`), não `valorEmpenhado`.
- A fonte traz **CPF completo** de pessoas físicas (diárias, prestadores). O conector mascara (`***.456.789-**`); CNPJ fica.

### SICONFI (Tesouro) — complementar
- `https://apidatalake.tesouro.gov.br/ords/siconfi/tt/` (dca, rreo, rgf, msc_*), paginado por `hasMore`/`links[rel=next]`.
- Dá despesa agregada por função para anos anteriores; o legado já tem DCA de Florianópolis 2018–2025 e Criciúma 2016–2025.

### Outras
- **DOM/SC**: `robots.txt` proíbe tudo → não raspar. Florianópolis publica no DOM/SC desde 08/2024 (Câmara, entidade 6807).
  Criciúma tem diário oficial próprio.
- **PNCP**: contratos filtráveis só por `cnpjOrgao`; lento.
- **TCE-SC**: bloqueado por Akamai (403) → não contornar.
- **BrasilAPI**: aceitável em baixo volume (CNPJ).

CNPJs: Prefeitura de Criciúma 82.916.818/0001-13 · Prefeitura de Florianópolis 82.892.282/0001-43 ·
Câmara de Criciúma 83.728.949/0001-30 · Câmara de Florianópolis 83.841.338/0001-01.

## Canais e regras de LAI

| Órgão | Canal | Regulamento | Recurso |
|---|---|---|---|
| Prefeitura de Criciúma | https://transparencia.criciuma.sc.gov.br/especialidades/relatoriolarge/60 | **Decreto SG nº 1.617/2026 (06/11/2026)**, revogou o SA 1.057/2015 — https://transparencia.criciuma.sc.gov.br/outros/6afae971d14f3-decreto-1617-26.pdf | 10 dias à autoridade superior, decisão em 5 dias (art. 21) |
| Câmara de Criciúma | e-SIC (LEGISOFT), exige cadastro | — | — |
| Prefeitura de Florianópolis | Fala.BR — https://falabr.cgu.gov.br/ | Decreto nº 27.073/2024 | 10 dias; 1ª instância decide em 5 dias; depois Controlador-Geral |
| Câmara de Florianópolis | https://www.cmf.sc.gov.br/sic/formulario (permite "continuar sem cadastro") | — | — |

O Sentinela **não protocola** pedidos sozinho: o cidadão aprova o rascunho, protocola no canal oficial e informa o número.
