#!/usr/bin/env bash
# Corre os testes numa base de dados limpa, como se fosse a Supabase
# (papéis anon / authenticated / service_role). Uso: testes/correr.sh [host]
set -euo pipefail
cd "$(dirname "$0")/.."
H="${1:-/tmp/pgdata}"
P="psql -h $H -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists agenda_teste" -c "create database agenda_teste"
$P -d postgres -c "do \$\$ begin
  if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end \$\$"
for f in sql/demo/00_auth.sql sql/01_esquema.sql sql/02_funcoes.sql sql/03_permissoes.sql sql/05_dados_teixeira.sql; do
  $P -d agenda_teste -f "$f"
done
$P -d agenda_teste -c "grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;"
$P -d agenda_teste -f testes/testes.sql
