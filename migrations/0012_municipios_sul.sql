-- Primeiro lote da expansão Betha no Sul de SC.
INSERT OR IGNORE INTO municipios (ibge, nome, uf, ativo) VALUES
  (4202800, 'Braço do Norte', 'SC', 1),
  (4203956, 'Capivari de Baixo', 'SC', 1),
  (4210407, 'Maracajá', 'SC', 1),
  (4218707, 'Tubarão', 'SC', 1);

INSERT OR IGNORE INTO orgaos (id, municipio_ibge, nome, tipo, sistema, portal_url) VALUES
  ('4202800:prefeitura', 4202800, 'Prefeitura Municipal de Braço do Norte', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/t8tRxaCxnprOrx3wT4j9Rg=='),
  ('4203956:prefeitura', 4203956, 'Prefeitura Municipal de Capivari de Baixo', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/WoX7ri29kYSfRHb2NutHSA=='),
  ('4210407:prefeitura', 4210407, 'Prefeitura Municipal de Maracajá', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/u2u6LKMwHbA9G1EAo4nZCA=='),
  ('4218707:prefeitura', 4218707, 'Prefeitura Municipal de Tubarão', 'prefeitura', 'betha', 'https://transparencia.betha.cloud/#/1LgSJKOS-4yIyqEJei_FhA==');
