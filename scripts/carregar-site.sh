#!/bin/sh
# Carrega no site (D1) os arquivos gerados pelos coletores. Retomável: o que já entrou fica anotado
# em data/carregados.txt e é pulado. Se o D1 recusar (ex.: limite diário de escritas do plano gratuito),
# o script para; rode de novo depois.
#
#   scripts/carregar-site.sh data/seed_4204608_jg9kPQoz_betha.sql ...   empenhos  → banco sentinela
#   scripts/carregar-site.sh data/registros/*.sql                       registros → banco sentinela-registros
#
# O índice de busca (FTS) é refeito UMA vez no fim (refazer a cada arquivo custaria milhões de escritas).
set -eu
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
FEITOS="$RAIZ/data/carregados.txt"; touch "$FEITOS"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
emp=0; reg=0
"$RAIZ/scripts/wr" d1 migrations apply sentinela-registros --remote >/dev/null
for f in "$@"; do
  abs="$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"
  if grep -qxF "$abs" "$FEITOS"; then echo "já carregado: $f"; continue; fi
  case "$abs" in */data/registros/*) db=sentinela-registros; reg=1;; *) db=sentinela; emp=1;; esac
  grep -v "VALUES('rebuild')" "$abs" > "$TMP/x.sql"
  echo "→ $f ($db)"
  "$RAIZ/scripts/wr" d1 execute "$db" --remote --yes --file "$TMP/x.sql" >/dev/null
  echo "$abs" >> "$FEITOS"
done
if [ "$reg" = 1 ]; then
  echo "entidades vazias..."
  node "$RAIZ/scripts/entidades-registros.ts" 2>/dev/null > "$TMP/ent.sql"
  "$RAIZ/scripts/wr" d1 execute sentinela-registros --remote --yes --file "$TMP/ent.sql" >/dev/null
  echo "índice de busca dos registros..."
  "$RAIZ/scripts/wr" d1 execute sentinela-registros --remote --yes --command "INSERT INTO registros_fts(registros_fts) VALUES('rebuild')" >/dev/null
fi
if [ "$emp" = 1 ]; then
  echo "índice de busca dos empenhos..."
  "$RAIZ/scripts/wr" d1 execute sentinela --remote --yes --command "INSERT INTO empenhos_fts(empenhos_fts) VALUES('rebuild')" >/dev/null
fi
echo "pronto"
