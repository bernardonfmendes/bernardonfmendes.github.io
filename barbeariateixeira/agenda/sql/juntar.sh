#!/usr/bin/env bash
# Junta os SQL num só ficheiro para colar no SQL Editor da Supabase. Corre numa só transação:
# se alguma coisa falhar, nada fica a meio e pode-se repetir.
#   agenda/sql/juntar.sh > instalar.sql                 projeto vazio: 01 + 02 + 03 + 05
#   agenda/sql/juntar.sh --atualizar > atualizar.sql    já instalado: 01 + 02 + 03 (mantém os dados)
set -euo pipefail
cd "$(dirname "$0")"

juntar() {
  for f in "$@"; do
    printf '\n-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>> %s\n' "$f"
    cat "$f"
    printf '\n'
  done
}

if [ "${1:-}" = "--atualizar" ]; then
  cat <<'FIM'
-- =====================================================================
-- Agenda da Barbearia Teixeira · atualização (01 + 02 + 03), para um projeto já instalado
-- Colar TUDO no SQL Editor e carregar em Run. Mantém clientes, marcações e definições.
-- Corre numa só transação: se der erro, fica tudo como estava. Pode correr-se mais do que uma vez.
-- =====================================================================
begin;

do $$ begin
  if to_regclass('public.marcacoes') is null then
    raise exception 'A agenda ainda não está instalada neste projeto: usa o instalar.sql.';
  end if;
end $$;

FIM
  juntar 01_esquema.sql 02_funcoes.sql 03_permissoes.sql
  cat <<'FIM'

commit;

-- Resumo (é isto que aparece no fim)
select
  (select count(*) from equipa where papel = 'dono')                       as donos,
  (select count(*) from equipa where permissoes ? 'agenda_todos')          as pessoas_com_permissoes,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'publico\_%' or p.proname like 'gestao\_%')) as funcoes,
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) as tabelas_abertas,
  'Atualizado' as estado;
FIM
  exit 0
fi

cat <<'FIM'
-- =====================================================================
-- Agenda da Barbearia Teixeira · instalação completa (01 + 02 + 03 + 05)
-- Colar TUDO no SQL Editor da Supabase (projeto vazio) e carregar em Run.
-- Corre numa só transação: se der erro, não fica nada a meio.
-- No fim aparece uma linha com o resumo; "estado" deve dizer "Instalado".
-- O 04_supabase.sql (relógio dos emails) corre-se mais tarde, depois da função dos emails.
-- =====================================================================
begin;

do $$ begin
  if to_regclass('public.marcacoes') is not null then
    raise exception 'A agenda já está instalada neste projeto. Para a pôr em dia, usa o atualizar.sql.';
  end if;
end $$;

FIM
juntar 01_esquema.sql 02_funcoes.sql 03_permissoes.sql 05_dados_teixeira.sql
cat <<'FIM'

-- Na Supabase a regra "o mesmo barbeiro nunca tem duas marcações sobrepostas" tem de existir.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sem_sobreposicao') then
    raise exception 'Falta a regra sem_sobreposicao (extensão btree_gist). Nada foi instalado.';
  end if;
end $$;

commit;

-- Resumo (é isto que aparece no fim)
select
  (select count(*) from servicos)                                          as servicos,
  (select count(*) from equipa)                                            as equipa,
  (select count(*) from horarios)                                          as periodos_de_horario,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'publico\_%' or p.proname like 'gestao\_%')) as funcoes,
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) as tabelas_abertas,
  (select antecedencia_min || ' min / ' || cancelar_ate_horas || ' h' from definicoes) as antecedencia_e_cancelar,
  'Instalado' as estado;
FIM
