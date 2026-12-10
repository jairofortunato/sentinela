"""Junta os CSV de 'Dados Abertos' do portal IPM (atende.net) num SQLite.
Uso: python3 -I ipm_csv_para_db.py <pasta_export> <saida.db>

O CSV do IPM vem com aspas quebradas: textos longos (objeto, histórico) trazem
quebras de linha, ';' e '"' soltos. Por isso o arquivo é remontado à mão:
- um registro novo começa numa linha '"<entidade>";"' (entidade = 1º campo das linhas boas);
- linhas que não começam assim são continuação do registro anterior;
- o registro é cortado em '";"'; se sobrar campo, o excedente vai para a coluna de
  texto livre da tabela (LIVRE), preservando as colunas fixas do começo e do fim."""
import csv, sqlite3, sys, pathlib, re
LIVRE = {'pagamentos': 9, 'diarias': 6}
pasta, saida = pathlib.Path(sys.argv[1]), sys.argv[2]
con = sqlite3.connect(saida)
for f in sorted(pasta.glob('*.csv')):
    tab = re.sub(r'_(\d{4}.*)$', '', f.stem)
    linhas = open(f, encoding='latin1', newline='').read().replace('\r\n', '\n').split('\n')
    cab0 = next(csv.reader([linhas[0]], delimiter=';')); N = len(cab0)
    boas = [r for r in csv.reader(linhas[1:], delimiter=';') if len(r) == N]
    ents = {r[0] for r in boas}
    ini = re.compile('^"(' + '|'.join(re.escape(e) for e in ents) + ')";"') if ents else re.compile('^"')
    regs, cur = [], None
    for l in linhas[1:]:
        if ini.match(l):
            if cur is not None: regs.append(cur)
            cur = l
        elif cur is not None and l.strip(): cur += ' ' + l
    if cur is not None: regs.append(cur)
    rows, ruins = [], 0
    for rg in regs:
        p = rg.strip()
        p = p[1:] if p.startswith('"') else p
        p = p[:-1] if p.endswith('"') else p
        partes = p.split('";"')
        if len(partes) > N and tab in LIVRE:
            i = LIVRE[tab]; k = len(partes) - N
            partes = partes[:i] + ['";"'.join(partes[i:i + k + 1])] + partes[i + k + 1:]
        if len(partes) != N: ruins += 1; continue
        rows.append([x.replace('""', '"').strip().strip(';"').strip() for x in partes])
    cab = ['arquivo'] + [re.sub(r'\W+', '_', c.strip().lower()).strip('_') or f'c{i}' for i, c in enumerate(cab0)]
    con.execute(f'create table if not exists "{tab}" (' + ','.join(f'"{c}"' for c in cab) + ')')
    con.execute(f'delete from "{tab}" where arquivo=?', (f.name,))
    con.executemany(f'insert into "{tab}" values (' + ','.join('?' * len(cab)) + ')', [[f.name] + r for r in rows])
    print(f.name, '->', tab, len(rows), 'registros', f'({ruins} descartados)' if ruins else '')
con.commit()
