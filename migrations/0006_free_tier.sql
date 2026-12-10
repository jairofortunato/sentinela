-- Plano Workers Free (decisão do Jairo em 2026-12-02: "vamos sem a conta paga por enquanto").
-- Workers AI grátis = 10.000 neurons/dia; o teto diário interno fica bem abaixo disso para sobrar folga.
-- O teto total de US$ 30 continua sendo limite interno, não autorização de compra.
UPDATE configuracoes SET valor = '0.10', atualizado_em = datetime('now') WHERE chave = 'orcamento_ia_usd_diario';
INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('plano_cloudflare', 'free');
