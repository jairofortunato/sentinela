-- Site institucional (domínio oficial) de cada órgão: é onde o agente do cidadão procura e-mails e formulários
-- para a cobrança. Conferidos (HTTP 200, domínio .sc.gov.br) em 2026-12-03.
ALTER TABLE orgaos ADD COLUMN site_oficial TEXT;
UPDATE orgaos SET site_oficial = 'https://www.criciuma.sc.gov.br' WHERE id = '4204608:prefeitura';
UPDATE orgaos SET site_oficial = 'https://www.camaracriciuma.sc.gov.br' WHERE id = '4204608:camara';
UPDATE orgaos SET site_oficial = 'https://criciumaprev.sc.gov.br' WHERE id = '4204608:criciumaprev';
UPDATE orgaos SET site_oficial = 'https://www.pmf.sc.gov.br' WHERE id = '4205407:prefeitura';
UPDATE orgaos SET site_oficial = 'https://www.cmf.sc.gov.br' WHERE id = '4205407:camara';
