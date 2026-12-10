-- Órgãos do MVP. Sistemas e canais LAI conforme docs/fontes-municipais.md e docs/fontes-municipais.md.
-- Campos marcados NULL ainda não foram verificados.
INSERT INTO orgaos (id, municipio_ibge, nome, tipo, sistema, portal_url, canal_lai_url) VALUES
  ('4204608:prefeitura', 4204608, 'Prefeitura Municipal de Criciúma', 'prefeitura', 'betha',
   'https://transparencia.betha.cloud/#/n4W91vnHptoBkiHKAxioOA==',
   'https://transparencia.criciuma.sc.gov.br/especialidades/relatoriolarge/60'),
  ('4204608:camara', 4204608, 'Câmara Municipal de Criciúma', 'camara', 'betha',
   'https://transparencia.betha.cloud/#/jg9kPQozoYHFBWPJJH8PTw==', NULL),
  ('4204608:criciumaprev', 4204608, 'CriciúmaPrev', 'autarquia', 'betha',
   'https://transparencia.betha.cloud/#/xtm-oFnZ0bvw0RqYWghI0A==', NULL),
  ('4205407:prefeitura', 4205407, 'Prefeitura Municipal de Florianópolis', 'prefeitura', NULL, NULL, NULL),
  ('4205407:camara', 4205407, 'Câmara Municipal de Florianópolis', 'camara', 'epublica',
   'https://transparencia.e-publica.net/epublica-portal/#/florianopolis/portal?entidade=1018', NULL);
