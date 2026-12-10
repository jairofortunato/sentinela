-- Florianópolis: Prefeitura confirmada no e-Pública (entidade 2002, inclui fundos, fundações e autarquias como
-- unidades gestoras) e canais LAI verificados em 2026-12-02 (ver docs/fontes-municipais.md).
UPDATE orgaos SET sistema = 'epublica',
  portal_url = 'https://transparencia.e-publica.net/epublica-portal/#/florianopolis/portal?entidade=2002',
  canal_lai_url = 'https://falabr.cgu.gov.br/'
WHERE id = '4205407:prefeitura';
UPDATE orgaos SET canal_lai_url = 'https://www.cmf.sc.gov.br/sic/formulario' WHERE id = '4205407:camara';
UPDATE conectores SET versao = '0.2.0', config_json = '{"pagina":300,"pausa_ms":800,"entidades":[2002,1018]}',
  atualizado_em = datetime('now') WHERE id = 'epublica';
