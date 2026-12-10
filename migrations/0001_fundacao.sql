-- Sentinela — esquema inicial (D1 / SQLite)
-- Camadas: bronze (R2, só referenciada aqui), prata (tabelas normalizadas), ouro (investigações/evidências).
-- Valores monetários em CENTAVOS (INTEGER) para evitar erro de ponto flutuante.

PRAGMA foreign_keys = ON;

-- ============ Catálogo geográfico e institucional ============
CREATE TABLE municipios (
  ibge        INTEGER PRIMARY KEY,          -- código IBGE de 7 dígitos (canônico)
  nome        TEXT NOT NULL,
  uf          TEXT NOT NULL,
  ativo       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orgaos (
  id            TEXT PRIMARY KEY,           -- ex.: 4204608:prefeitura
  municipio_ibge INTEGER NOT NULL REFERENCES municipios(ibge),
  nome          TEXT NOT NULL,
  tipo          TEXT NOT NULL CHECK (tipo IN ('prefeitura','camara','autarquia','fundacao','fundo','consorcio','outro')),
  sistema       TEXT,                       -- fornecedor de tecnologia do portal (betha, epublica, ipm...)
  portal_url    TEXT,
  canal_lai_url TEXT
);

-- ============ Conectores e proveniência ============
CREATE TABLE conectores (
  id            TEXT PRIMARY KEY,           -- ex.: betha
  fornecedor    TEXT NOT NULL,
  versao        TEXT NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'ativo' CHECK (estado IN ('ativo','pausado','degradado','quebrado')),
  config_json   TEXT NOT NULL DEFAULT '{}',
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Cada carga de dados (sync ou importação do legado) é uma sincronização.
-- Uma sincronização incompleta NUNCA substitui a última completa: as consultas leem
-- apenas sincronizações com publicada = 1.
CREATE TABLE sincronizacoes (
  id             TEXT PRIMARY KEY,
  conector_id    TEXT NOT NULL REFERENCES conectores(id),
  conector_versao TEXT NOT NULL,
  municipio_ibge INTEGER NOT NULL REFERENCES municipios(ibge),
  conjunto       TEXT NOT NULL,             -- ex.: empenhos, credores_ano, contratos
  origem         TEXT NOT NULL,             -- URL/consulta de origem (ex.: betha:n4W9...:34845)
  iniciado_em    TEXT NOT NULL,
  concluido_em   TEXT,
  linhas         INTEGER,
  total_esperado INTEGER,
  completo       INTEGER NOT NULL DEFAULT 0,
  publicada      INTEGER NOT NULL DEFAULT 0,
  hash_conteudo  TEXT,                      -- sha256 do bruto
  bronze_r2_key  TEXT,                      -- onde o bruto está guardado (R2)
  observacoes    TEXT
);
CREATE INDEX sinc_conjunto ON sincronizacoes(municipio_ibge, conjunto, publicada);

-- ============ PRATA: dados normalizados ============
-- Empenhos (execução detalhada da despesa). Empenhado, liquidado e pago são conceitos
-- distintos: nunca somar empenhado como se fosse gasto efetivo.
CREATE TABLE empenhos (
  id              TEXT PRIMARY KEY,         -- <sync>:<id na fonte>
  sinc_id         TEXT NOT NULL REFERENCES sincronizacoes(id),
  municipio_ibge  INTEGER NOT NULL,
  entidade        TEXT NOT NULL,            -- ex.: PREFEITURA MUNICIPAL DE CRICIUMA, FUNDO MUNICIPAL DE SAUDE...
  ano             INTEGER NOT NULL,
  numero          TEXT,
  data_empenho    TEXT,
  credor_nome     TEXT,
  credor_doc      TEXT,                     -- CPF já vem mascarado da fonte; CNPJ completo quando houver
  historico       TEXT,
  elemento        TEXT,
  funcao          TEXT,
  subfuncao       TEXT,
  programa        TEXT,
  acao            TEXT,
  recurso         TEXT,
  numero_licitacao TEXT,
  numero_contrato TEXT,
  valor_empenhado INTEGER NOT NULL DEFAULT 0,
  valor_liquidado INTEGER NOT NULL DEFAULT 0,
  valor_pago      INTEGER NOT NULL DEFAULT 0,
  saldo_a_pagar   INTEGER NOT NULL DEFAULT 0,
  fonte_id        TEXT NOT NULL,            -- identificador do registro na fonte (para citação)
  fonte_url       TEXT                      -- link público para conferência, quando existir
);
CREATE INDEX emp_mun_ano ON empenhos(municipio_ibge, ano);
CREATE INDEX emp_credor ON empenhos(municipio_ibge, credor_nome);
CREATE INDEX emp_sinc ON empenhos(sinc_id);

-- Busca por palavra no histórico/credor (método usado no levantamento de shows da AMREC).
CREATE VIRTUAL TABLE empenhos_fts USING fts5(
  historico, credor_nome, content='empenhos', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
);

-- Totais por credor e ano, como publicados pelo portal (Despesas por Credor).
CREATE TABLE credores_ano (
  id              TEXT PRIMARY KEY,
  sinc_id         TEXT NOT NULL REFERENCES sincronizacoes(id),
  municipio_ibge  INTEGER NOT NULL,
  entidade        TEXT NOT NULL,
  ano             INTEGER NOT NULL,
  credor_nome     TEXT NOT NULL,
  credor_doc      TEXT,
  valor_pago      INTEGER NOT NULL DEFAULT 0,
  a_pagar_empenhado INTEGER NOT NULL DEFAULT 0,
  a_pagar_liquidado INTEGER NOT NULL DEFAULT 0,
  fonte_id        TEXT NOT NULL
);
CREATE INDEX cred_mun_ano ON credores_ano(municipio_ibge, ano);

CREATE TABLE contratos (
  id              TEXT PRIMARY KEY,
  sinc_id         TEXT NOT NULL REFERENCES sincronizacoes(id),
  municipio_ibge  INTEGER NOT NULL,
  entidade        TEXT NOT NULL,
  ano             INTEGER,
  numero          TEXT,
  objeto          TEXT,
  contratado_nome TEXT,
  contratado_doc  TEXT,
  modalidade      TEXT,
  numero_licitacao TEXT,
  situacao        TEXT,
  data_assinatura TEXT,
  vigencia_inicio TEXT,
  vigencia_fim    TEXT,
  valor_inicial   INTEGER,
  valor_final     INTEGER,
  fonte_id        TEXT NOT NULL
);
CREATE INDEX contr_mun ON contratos(municipio_ibge, ano);

CREATE TABLE licitacoes (
  id              TEXT PRIMARY KEY,
  sinc_id         TEXT NOT NULL REFERENCES sincronizacoes(id),
  municipio_ibge  INTEGER NOT NULL,
  entidade        TEXT NOT NULL,
  ano             INTEGER,
  numero          TEXT,
  modalidade      TEXT,
  objeto          TEXT,
  situacao        TEXT,
  data_publicacao TEXT,
  valor_estimado  INTEGER,
  valor_homologado INTEGER,
  fonte_id        TEXT NOT NULL
);

-- ============ Usuários (multiusuário desde o 1º dia) ============
CREATE TABLE usuarios (
  id            TEXT PRIMARY KEY,           -- aleatório (nunca CPF/e-mail)
  email_hash    TEXT UNIQUE,                -- sha256 do e-mail normalizado
  municipio_ibge INTEGER REFERENCES municipios(ibge),
  papel         TEXT NOT NULL DEFAULT 'cidadao' CHECK (papel IN ('cidadao','revisor','admin')),
  criado_em     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============ OURO: investigações e evidências ============
CREATE TABLE investigacoes (
  id              TEXT PRIMARY KEY,
  dono_id         TEXT NOT NULL REFERENCES usuarios(id),   -- autorização sempre por dono
  municipio_ibge  INTEGER NOT NULL REFERENCES municipios(ibge),
  pergunta        TEXT NOT NULL,
  escopo_json     TEXT NOT NULL DEFAULT '{}',
  plano_json      TEXT NOT NULL DEFAULT '[]',
  estado          TEXT NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta','aguardando_lai','consolidada','encerrada')),
  conclusao       TEXT,
  limitacoes      TEXT,
  compartilhamento TEXT NOT NULL DEFAULT 'privado' CHECK (compartilhamento IN ('privado','agente','municipal_revisao','acervo_revisao')),
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX inv_dono ON investigacoes(dono_id);

CREATE TABLE evidencias (
  id              TEXT PRIMARY KEY,
  investigacao_id TEXT NOT NULL REFERENCES investigacoes(id) ON DELETE CASCADE,
  classificacao   TEXT NOT NULL CHECK (classificacao IN
                  ('fato_documentado','divergencia','indicio','hipotese','nao_disponivel','inconclusivo')),
  afirmacao       TEXT NOT NULL,
  fonte           TEXT NOT NULL,            -- conector/consulta ou documento
  sinc_id         TEXT,                     -- sincronização que sustentou o dado
  consultado_em   TEXT NOT NULL,
  registros_json  TEXT NOT NULL DEFAULT '[]',  -- ids dos registros citados
  calculo         TEXT,                     -- SQL/fórmula reproduzível
  trecho          TEXT,
  pagina          TEXT,
  limitacoes      TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX evid_inv ON evidencias(investigacao_id);

-- ============ Pedidos LAI ============
CREATE TABLE pedidos_lai (
  id              TEXT PRIMARY KEY,
  dono_id         TEXT NOT NULL REFERENCES usuarios(id),
  investigacao_id TEXT REFERENCES investigacoes(id),
  orgao_id        TEXT NOT NULL REFERENCES orgaos(id),
  estado          TEXT NOT NULL DEFAULT 'rascunho' CHECK (estado IN (
                    'rascunho','aguardando_revisao','aprovado','preenchendo_formulario',
                    'aguardando_intervencao_humana','aguardando_envio','protocolo_pendente_confirmacao',
                    'protocolado','aguardando_resposta','prazo_prorrogado','respondido_integralmente',
                    'respondido_parcialmente','indeferido','prazo_vencido','recurso_em_preparacao',
                    'recurso_protocolado','encerrado')),
  assunto         TEXT NOT NULL,
  texto           TEXT NOT NULL,
  fundamentacao   TEXT,
  protocolo       TEXT,
  protocolado_em  TEXT,
  prazo_em        TEXT,
  chave_idempotencia TEXT NOT NULL UNIQUE,  -- impede protocolo duplicado após retomada
  importado_legado INTEGER NOT NULL DEFAULT 0,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX lai_dono ON pedidos_lai(dono_id);

CREATE TABLE pedido_itens (
  id              TEXT PRIMARY KEY,
  pedido_id       TEXT NOT NULL REFERENCES pedidos_lai(id) ON DELETE CASCADE,
  ordem           INTEGER NOT NULL,
  texto           TEXT NOT NULL,
  avaliacao       TEXT CHECK (avaliacao IN ('atendido','parcial','nao_atendido','indeferido','ilegivel','contraditorio','revisar')),
  referencia_resposta TEXT
);

CREATE TABLE pedido_eventos (
  id              TEXT PRIMARY KEY,
  pedido_id       TEXT NOT NULL REFERENCES pedidos_lai(id) ON DELETE CASCADE,
  de_estado       TEXT,
  para_estado     TEXT NOT NULL,
  ator            TEXT NOT NULL,            -- usuario:<id> | agente:<papel> | sistema
  nota            TEXT,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============ Custos e orçamento de IA ============
CREATE TABLE uso_ia (
  id              TEXT PRIMARY KEY,
  criado_em       TEXT NOT NULL DEFAULT (datetime('now')),
  usuario_id      TEXT,
  municipio_ibge  INTEGER,
  investigacao_id TEXT,
  agente          TEXT NOT NULL,
  papel_modelo    TEXT NOT NULL,            -- economico, investigador...
  modelo          TEXT NOT NULL,
  tokens_entrada  INTEGER NOT NULL DEFAULT 0,
  tokens_saida    INTEGER NOT NULL DEFAULT 0,
  custo_micro_usd INTEGER NOT NULL DEFAULT 0  -- milionésimos de dólar
);
CREATE INDEX uso_dia ON uso_ia(criado_em);

CREATE TABLE configuracoes (
  chave   TEXT PRIMARY KEY,
  valor   TEXT NOT NULL,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============ Auditoria ============
CREATE TABLE auditoria (
  id          TEXT PRIMARY KEY,
  criado_em   TEXT NOT NULL DEFAULT (datetime('now')),
  ator        TEXT NOT NULL,
  acao        TEXT NOT NULL,
  alvo        TEXT,
  detalhes    TEXT
);

-- ============ Dados de referência ============
INSERT INTO municipios (ibge, nome, uf, ativo) VALUES
  (4204608, 'Criciúma', 'SC', 1),
  (4205407, 'Florianópolis', 'SC', 1);

INSERT INTO conectores (id, fornecedor, versao, config_json) VALUES
  ('betha', 'Betha Sistemas', '0.1.0-legado', '{"pagina_max":2000,"pausa_s":0.3}'),
  ('epublica', 'Pública Tecnologia (e-Pública)', '0.1.0-legado', '{"pagina":300}'),
  ('legado-transparencia', 'Importação da pasta transparencia', '0.1.0', '{}');

INSERT INTO configuracoes (chave, valor) VALUES
  ('orcamento_ia_usd_total', '30'),
  ('orcamento_ia_usd_diario', '2'),
  ('kill_switch_agentes', '0'),
  ('kill_switch_acoes_externas', '1');  -- ações externas desligadas por padrão
