-- Cidades da AMREC (sul de SC). Portais Betha conferidos em 2026-12-04 (amrec_dados/LEIAME.md do legado).
-- Morro da Fumaça e Treviso usam IPM atende.net, que barra robôs: dados só por exportação manual, SICONFI ou LAI.
-- site_oficial e canal_lai_url ficam NULL até alguém conferir na página oficial (propor_contato).
INSERT OR IGNORE INTO municipios (ibge, nome, uf, ativo) VALUES
  (4207007, 'Içara', 'SC', 1),
  (4205456, 'Forquilhinha', 'SC', 1),
  (4219002, 'Urussanga', 'SC', 1),
  (4211603, 'Nova Veneza', 'SC', 1),
  (4217600, 'Siderópolis', 'SC', 1),
  (4220000, 'Balneário Rincão', 'SC', 1),
  (4204251, 'Cocal do Sul', 'SC', 1),
  (4209607, 'Lauro Müller', 'SC', 1),
  (4211702, 'Orleans', 'SC', 1),
  (4211207, 'Morro da Fumaça', 'SC', 1),
  (4218350, 'Treviso', 'SC', 1);
INSERT OR IGNORE INTO orgaos (id, municipio_ibge, nome, tipo, sistema, portal_url) VALUES
  ('4207007:prefeitura', 4207007, 'Prefeitura Municipal de Içara', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/h0C3qPTly07TR2VXjKm9fg=='),
  ('4207007:camara', 4207007, 'Câmara Municipal de Içara', 'camara', NULL, NULL),
  ('4205456:prefeitura', 4205456, 'Prefeitura Municipal de Forquilhinha', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/YFfgynIaJpiC538_iw4kRQ=='),
  ('4205456:camara', 4205456, 'Câmara Municipal de Forquilhinha', 'camara', NULL, NULL),
  ('4219002:prefeitura', 4219002, 'Prefeitura Municipal de Urussanga', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/sbLYyLl4bImD4bM6JRvsjg=='),
  ('4219002:camara', 4219002, 'Câmara Municipal de Urussanga', 'camara', NULL, NULL),
  ('4211603:prefeitura', 4211603, 'Prefeitura Municipal de Nova Veneza', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/9W-1qcRgfIHLV6eWLQzpCQ=='),
  ('4211603:camara', 4211603, 'Câmara Municipal de Nova Veneza', 'camara', NULL, NULL),
  ('4217600:prefeitura', 4217600, 'Prefeitura Municipal de Siderópolis', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/c4BnkBx8phYUcyBpfTlVxg=='),
  ('4217600:camara', 4217600, 'Câmara Municipal de Siderópolis', 'camara', NULL, NULL),
  ('4220000:prefeitura', 4220000, 'Prefeitura Municipal de Balneário Rincão', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/RKnJOJYwtLqFoxpLQvqz1w=='),
  ('4220000:camara', 4220000, 'Câmara Municipal de Balneário Rincão', 'camara', NULL, NULL),
  ('4204251:prefeitura', 4204251, 'Prefeitura Municipal de Cocal do Sul', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/qtu0z4J_77QAd8cuvwU9yw=='),
  ('4204251:camara', 4204251, 'Câmara Municipal de Cocal do Sul', 'camara', NULL, NULL),
  ('4209607:prefeitura', 4209607, 'Prefeitura Municipal de Lauro Müller', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/UJfapwFZe_btE-Ps-7gcKw=='),
  ('4209607:camara', 4209607, 'Câmara Municipal de Lauro Müller', 'camara', NULL, NULL),
  ('4211702:prefeitura', 4211702, 'Prefeitura Municipal de Orleans', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/mJRAZlfGu2RI9KNBWj49aw=='),
  ('4211702:camara', 4211702, 'Câmara Municipal de Orleans', 'camara', NULL, NULL),
  ('4211207:prefeitura', 4211207, 'Prefeitura Municipal de Morro da Fumaça', 'prefeitura', 'ipm', NULL),
  ('4211207:camara', 4211207, 'Câmara Municipal de Morro da Fumaça', 'camara', NULL, NULL),
  ('4218350:prefeitura', 4218350, 'Prefeitura Municipal de Treviso', 'prefeitura', 'ipm', NULL),
  ('4218350:camara', 4218350, 'Câmara Municipal de Treviso', 'camara', NULL, NULL);
