-- Fluxo 3: respostas de pedidos LAI, análise item a item e Acervo público (com revisão humana).
-- A resposta original é PRIVADA do dono (pode conter dados pessoais). O que vai ao Acervo é a versão
-- saneada pelo PublicationGateway e só aparece depois de aprovada por um revisor/admin.
CREATE TABLE respostas_lai (
  id            TEXT PRIMARY KEY,
  pedido_id     TEXT NOT NULL REFERENCES pedidos_lai(id) ON DELETE CASCADE,
  dono_id       TEXT NOT NULL REFERENCES usuarios(id),
  recebida_em   TEXT NOT NULL,
  origem        TEXT NOT NULL DEFAULT 'colado' CHECK (origem IN ('colado','arquivo','email')),
  texto         TEXT NOT NULL,
  hash_conteudo TEXT NOT NULL,
  analise_json  TEXT,                       -- resultado da análise determinística (itens, trechos, sinais)
  criado_em     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX resp_dono ON respostas_lai(dono_id, pedido_id);

CREATE TABLE acervo (
  id              TEXT PRIMARY KEY,
  municipio_ibge  INTEGER NOT NULL REFERENCES municipios(ibge),
  orgao_id        TEXT NOT NULL REFERENCES orgaos(id),
  pedido_id       TEXT REFERENCES pedidos_lai(id) ON DELETE SET NULL,
  resposta_id     TEXT REFERENCES respostas_lai(id) ON DELETE SET NULL,
  titulo          TEXT NOT NULL,
  pergunta_publica TEXT NOT NULL,           -- itens pedidos (saneados)
  resposta_publica TEXT NOT NULL,           -- resposta saneada
  avaliacao       TEXT,                     -- resumo da avaliação item a item
  remocoes_json   TEXT NOT NULL DEFAULT '{}', -- quantos dados pessoais foram removidos, por tipo
  estado          TEXT NOT NULL DEFAULT 'pendente_revisao' CHECK (estado IN ('pendente_revisao','publicado','rejeitado','retirado')),
  proposto_por    TEXT NOT NULL REFERENCES usuarios(id),
  revisado_por    TEXT,
  motivo_revisao  TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  publicado_em    TEXT
);
CREATE INDEX acervo_pub ON acervo(estado, municipio_ibge);

ALTER TABLE pedidos_lai ADD COLUMN recurso_texto TEXT;
