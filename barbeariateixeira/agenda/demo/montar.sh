#!/usr/bin/env bash
# Prepara o modo demonstração: copia a base de dados no browser (PGlite) para agenda/vendor/pglite/.
# Esta pasta NÃO vai para o GitHub (.gitignore): só serve para a página de demonstração.
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d)
(cd "$T" && npm init -y >/dev/null && npm i @electric-sql/pglite@0.6.1 --silent)
D="$T/node_modules/@electric-sql/pglite/dist"
rm -rf vendor/pglite && mkdir -p vendor/pglite
cp "$D"/index.js "$D"/chunk-*.js "$D"/pglite.wasm "$D"/pglite.data "$D"/initdb.wasm vendor/pglite/
sed -i 's|//# sourceMappingURL=.*||' vendor/pglite/*.js
rm -rf "$T"
du -sh vendor/pglite
