-- Login por código de uso único enviado ao e-mail (no servidor local o código aparece na tela).
-- nome e e-mail ficam guardados porque o pedido LAI exige identificação do requerente (Lei 12.527, art. 10)
-- e o formulário oficial pede os dois. CPF NUNCA é guardado: o cidadão digita no portal.
ALTER TABLE usuarios ADD COLUMN nome TEXT;
ALTER TABLE usuarios ADD COLUMN email TEXT;
CREATE TABLE codigos_login (
  email_hash   TEXT PRIMARY KEY,
  codigo_hash  TEXT NOT NULL,
  expira_em    TEXT NOT NULL,
  tentativas   INTEGER NOT NULL DEFAULT 0,
  criado_em    TEXT NOT NULL DEFAULT (datetime('now'))
);
