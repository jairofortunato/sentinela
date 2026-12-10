-- Cobrança por VÁRIOS canais (e-mail, formulário de ouvidoria, WhatsApp oficial, mensagem direta ao perfil oficial, telefone)
-- e protocolo de pedido LAI feito pelo agente do cidadão no formulário oficial (o cidadão faz login, dados pessoais,
-- captcha e dá o "sim" final; o protocolo informado pelo agente só vale depois de o cidadão confirmar).
-- D1 não aceita DROP de tabela com linhas apontando para ela: as referências de cobrancas.contato_id
-- são guardadas, zeradas, e restauradas depois da reconstrução (para ampliar o CHECK de tipo).
PRAGMA defer_foreign_keys = true;
CREATE TABLE _ref_contatos (cobranca_id TEXT PRIMARY KEY, contato_id TEXT NOT NULL);
INSERT INTO _ref_contatos SELECT id, contato_id FROM cobrancas WHERE contato_id IS NOT NULL;
UPDATE cobrancas SET contato_id = NULL WHERE contato_id IS NOT NULL;

CREATE TABLE contatos_oficiais_novo (
  id             TEXT PRIMARY KEY,
  orgao_id       TEXT NOT NULL REFERENCES orgaos(id),
  cargo          TEXT NOT NULL CHECK (cargo IN ('prefeito','gabinete','ouvidoria','controle_interno','sic','presidente_camara','vereador','camara','outro')),
  nome_titular   TEXT,
  tipo           TEXT NOT NULL CHECK (tipo IN ('email','formulario','telefone','whatsapp','rede_social')),
  valor          TEXT NOT NULL,
  fonte_url      TEXT NOT NULL,
  estado         TEXT NOT NULL DEFAULT 'proposto' CHECK (estado IN ('proposto','verificado','invalido')),
  verificado_por TEXT,
  verificado_em  TEXT,
  proposto_por   TEXT NOT NULL,
  criado_em      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (orgao_id, cargo, tipo, valor)
);
INSERT INTO contatos_oficiais_novo SELECT id, orgao_id, cargo, nome_titular, tipo, valor, fonte_url, estado, verificado_por, verificado_em, proposto_por, criado_em FROM contatos_oficiais;
DROP TABLE contatos_oficiais;
ALTER TABLE contatos_oficiais_novo RENAME TO contatos_oficiais;
UPDATE cobrancas SET contato_id = (SELECT r.contato_id FROM _ref_contatos r WHERE r.cobranca_id = cobrancas.id)
 WHERE id IN (SELECT cobranca_id FROM _ref_contatos);

-- Versão curta da mensagem (WhatsApp, mensagem direta, formulários com limite de caracteres).
ALTER TABLE cobrancas ADD COLUMN texto_curto TEXT;

-- Um envio por canal escolhido. A aprovação do cidadão vale para o conjunto; cada envio tem a própria execução.
CREATE TABLE cobranca_envios (
  id           TEXT PRIMARY KEY,
  cobranca_id  TEXT NOT NULL REFERENCES cobrancas(id) ON DELETE CASCADE,
  contato_id   TEXT NOT NULL REFERENCES contatos_oficiais(id),
  estado       TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente','em_execucao','enviada','envio_incerto','falhou','cancelado')),
  executor     TEXT,
  execucao_id  TEXT UNIQUE,
  comprovante  TEXT,
  enviado_em   TEXT,
  criado_em    TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cobranca_id, contato_id)
);
INSERT INTO cobranca_envios (id, cobranca_id, contato_id, estado, executor, execucao_id, comprovante, enviado_em)
  SELECT 'env_' || substr(id, 5), id, contato_id,
         CASE estado WHEN 'em_execucao' THEN 'em_execucao' WHEN 'enviada' THEN 'enviada' WHEN 'respondida' THEN 'enviada'
                     WHEN 'sem_resposta' THEN 'enviada' WHEN 'envio_incerto' THEN 'envio_incerto' WHEN 'falhou' THEN 'falhou'
                     WHEN 'cancelada' THEN 'cancelado' ELSE 'pendente' END,
         executor, execucao_id, comprovante, enviada_em
    FROM cobrancas WHERE contato_id IS NOT NULL;
DROP TABLE _ref_contatos;

-- Protocolo LAI pelo agente.
ALTER TABLE pedidos_lai ADD COLUMN execucao_id TEXT;
ALTER TABLE pedidos_lai ADD COLUMN executor TEXT;
ALTER TABLE pedidos_lai ADD COLUMN protocolo_informado TEXT;   -- número lido pelo agente na tela; o cidadão confirma
ALTER TABLE pedidos_lai ADD COLUMN data_informada TEXT;
ALTER TABLE pedidos_lai ADD COLUMN canal_usado TEXT;
