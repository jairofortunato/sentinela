-- Fluxo 4: saúde dos conectores, deriva de esquema e reparos declarativos (mapa de campos) com aprovação e rollback.
CREATE TABLE verificacoes_conector (
  id            TEXT PRIMARY KEY,
  conector_id   TEXT NOT NULL REFERENCES conectores(id),
  alvo          TEXT NOT NULL,              -- ex.: florianopolis:2002
  verificado_em TEXT NOT NULL DEFAULT (datetime('now')),
  estado        TEXT NOT NULL CHECK (estado IN ('ok','deriva','falha')),
  detalhes_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX verif_conector ON verificacoes_conector(conector_id, verificado_em);

CREATE TABLE reparos_conector (
  id              TEXT PRIMARY KEY,
  conector_id     TEXT NOT NULL REFERENCES conectores(id),
  verificacao_id  TEXT REFERENCES verificacoes_conector(id),
  estado          TEXT NOT NULL DEFAULT 'proposto' CHECK (estado IN ('proposto','aprovado','rejeitado','revertido')),
  mapa_json       TEXT NOT NULL,            -- {"campo.esperado": "campo.novo"}
  validacao_json  TEXT NOT NULL,            -- resultado do teste contra a amostra
  config_anterior TEXT,                     -- para rollback
  proposto_por    TEXT NOT NULL,            -- agente:engenheiro | usuario:<id>
  decidido_por    TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  decidido_em     TEXT
);
