-- Banco "registros": tudo que não é empenho (folha, contratos, licitações, dispensas, diárias, obras...).
-- Fica num D1 separado porque a folha mensal sozinha passa do limite de 500 MB por banco do plano gratuito.
-- Regras: nunca CPF nem matrícula; nome e salário de servidor são públicos (STF, ARE 652.777).

CREATE TABLE cargas (
  id              TEXT PRIMARY KEY,          -- <ibge>-<conjunto>-<recorte>-<data>
  municipio_ibge  INTEGER NOT NULL,
  conjunto        TEXT NOT NULL,             -- folha, contratos, licitacoes, dispensas, inexigibilidades, diarias, obras
  recorte         TEXT NOT NULL,             -- ano ou competência coletada (ex.: 2025, 2025-03, todos)
  origem          TEXT NOT NULL,             -- betha:<portal>:<consulta>
  fonte_url       TEXT,
  linhas          INTEGER NOT NULL,
  total_esperado  INTEGER,
  completa        INTEGER NOT NULL DEFAULT 0,
  publicada       INTEGER NOT NULL DEFAULT 0,
  concluida_em    TEXT NOT NULL,
  observacoes     TEXT
);
CREATE INDEX cargas_mun ON cargas(municipio_ibge, conjunto, publicada);

CREATE TABLE registros (
  carga_id        TEXT NOT NULL REFERENCES cargas(id),
  fonte_id        TEXT,                      -- id do registro na fonte
  municipio_ibge  INTEGER NOT NULL,
  conjunto        TEXT NOT NULL,
  entidade        TEXT,                      -- prefeitura, fundo, câmara...
  ano             INTEGER,
  data            TEXT,                      -- competência (AAAA-MM) na folha; assinatura, homologação ou início nos demais
  pessoa          TEXT,                      -- servidor, contratado, fornecedor ou beneficiário da diária
  cargo           TEXT,                      -- cargo (folha, diárias), modalidade (licitações), tipo (contratos)
  descricao       TEXT,                      -- objeto, finalidade, lotação
  situacao        TEXT,
  numero          TEXT,
  valor           INTEGER,                   -- centavos: bruto (folha), valor final/homologado, total da diária
  valor2          INTEGER,                   -- centavos: líquido (folha), valor estimado/inicial
  extra           TEXT                       -- JSON com os demais campos (sem CPF/matrícula)
);
CREATE INDEX reg_mun ON registros(municipio_ibge, conjunto, ano, data);
CREATE INDEX reg_valor ON registros(municipio_ibge, conjunto, valor);
CREATE INDEX reg_carga ON registros(carga_id);

CREATE VIRTUAL TABLE registros_fts USING fts5(
  pessoa, cargo, descricao, content='registros', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
);
