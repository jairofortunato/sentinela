-- Cobrança: contatos oficiais verificados, cobranças com aprovação humana e execução por agente externo,
-- e tokens de agente (qualquer agente/modelo do cidadão age em nome dele, com escopo limitado).

-- Contatos institucionais. Só valem para envio quando 'verificado' (o valor aparece numa página de domínio oficial).
CREATE TABLE contatos_oficiais (
  id             TEXT PRIMARY KEY,
  orgao_id       TEXT NOT NULL REFERENCES orgaos(id),
  cargo          TEXT NOT NULL CHECK (cargo IN ('prefeito','gabinete','ouvidoria','controle_interno','sic','presidente_camara','vereador','camara','outro')),
  nome_titular   TEXT,                       -- só se constar na fonte oficial
  tipo           TEXT NOT NULL CHECK (tipo IN ('email','formulario','telefone')),
  valor          TEXT NOT NULL,
  fonte_url      TEXT NOT NULL,              -- página oficial onde o contato aparece
  estado         TEXT NOT NULL DEFAULT 'proposto' CHECK (estado IN ('proposto','verificado','invalido')),
  verificado_por TEXT,                       -- sistema:pagina-oficial | admin
  verificado_em  TEXT,
  proposto_por   TEXT NOT NULL,
  criado_em      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (orgao_id, cargo, tipo, valor)
);

CREATE TABLE cobrancas (
  id              TEXT PRIMARY KEY,
  dono_id         TEXT NOT NULL REFERENCES usuarios(id),
  municipio_ibge  INTEGER NOT NULL REFERENCES municipios(ibge),
  orgao_id        TEXT NOT NULL REFERENCES orgaos(id),
  cargo           TEXT NOT NULL,
  motivo          TEXT NOT NULL CHECK (motivo IN ('lai_sem_resposta','esclarecimento_gasto','transparencia_ativa')),
  investigacao_id TEXT REFERENCES investigacoes(id),
  pedido_id       TEXT REFERENCES pedidos_lai(id),
  contato_id      TEXT REFERENCES contatos_oficiais(id),
  assunto         TEXT NOT NULL,
  texto           TEXT NOT NULL,
  fundamentos     TEXT NOT NULL DEFAULT '[]',  -- fatos com fonte usados no texto (JSON)
  estado          TEXT NOT NULL DEFAULT 'rascunho' CHECK (estado IN (
                    'rascunho','aprovada','em_execucao','enviada','envio_incerto','falhou','cancelada','respondida','sem_resposta')),
  executor        TEXT,                       -- manual | agente:<nome>
  execucao_id     TEXT,                       -- trava de execução (idempotência)
  comprovante     TEXT,
  chave_idempotencia TEXT NOT NULL UNIQUE,
  aprovada_em     TEXT,
  enviada_em      TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX cobr_dono ON cobrancas(dono_id, criado_em);

CREATE TABLE cobranca_eventos (
  id           TEXT PRIMARY KEY,
  cobranca_id  TEXT NOT NULL REFERENCES cobrancas(id) ON DELETE CASCADE,
  de_estado    TEXT,
  para_estado  TEXT NOT NULL,
  ator         TEXT NOT NULL,
  nota         TEXT,
  criado_em    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Token pessoal para o agente do cidadão (Claude, GPT, modelo local...). Guardamos só o hash.
-- Escopos: ler, preparar, executar. NUNCA 'aprovar': aprovação é sempre do humano na interface.
CREATE TABLE tokens_agente (
  id          TEXT PRIMARY KEY,
  dono_id     TEXT NOT NULL REFERENCES usuarios(id),
  nome        TEXT NOT NULL,
  hash        TEXT NOT NULL UNIQUE,
  escopos     TEXT NOT NULL DEFAULT 'ler,preparar,executar',
  criado_em   TEXT NOT NULL DEFAULT (datetime('now')),
  usado_em    TEXT,
  revogado_em TEXT
);

INSERT INTO configuracoes (chave, valor) VALUES
  ('cobrancas_por_dia_por_usuario', '5'),
  ('cobranca_intervalo_dias_mesmo_alvo', '7');
