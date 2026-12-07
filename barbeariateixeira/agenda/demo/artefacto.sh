#!/usr/bin/env bash
# Monta a versão para a página de demonstração na Claude (servidor que não serve .sql nem .data).
# Uso: agenda/demo/artefacto.sh /tmp/demo-artefacto
set -euo pipefail
cd "$(dirname "$0")/../.."          # pasta barbeariateixeira
D="${1:-/tmp/demo-artefacto}"
[ -d agenda/vendor/pglite ] || agenda/demo/montar.sh
rm -rf "$D" && mkdir -p "$D"
cp -r index.html img fonts gestao "$D"/
rm -f "$D"/gestao/sw.js
mkdir -p "$D"/agenda/vendor
cp -r agenda/js agenda/gerir "$D"/agenda/
# a demonstração corre sempre com dados inventados, mesmo depois de o config.js apontar para a Supabase verdadeira
cat > "$D"/agenda/js/config.js <<'CFG'
export const CONFIG = { supabaseUrl: '', supabaseChave: '' };
export const MODO_DEMO = true;
CFG
cp agenda/vendor/preact.js "$D"/agenda/vendor/
cp -r agenda/vendor/pglite "$D"/agenda/vendor/
rm "$D"/agenda/vendor/pglite/pglite.data
python3 - "$D" <<'PY'
import base64, gzip, sys
d = sys.argv[1]
dados = open('agenda/vendor/pglite/pglite.data', 'rb').read()
b64 = base64.b64encode(gzip.compress(dados, 9)).decode()
open(f'{d}/agenda/vendor/pglite/pglite-dados.js', 'w').write(f'export const DADOS_GZ = "{b64}";\n')
PY
mkdir -p "$D"/agenda/sql/demo
for f in agenda/sql/*.sql agenda/sql/demo/*.sql; do cp "$f" "$D/$f.txt"; done
find "$D" -type f | wc -l
du -sh "$D"
