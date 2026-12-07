-- =====================================================================
-- Agenda da Barbearia Teixeira · 03 · Quem pode fazer o quê
-- Tabelas fechadas a todos (RLS ligado, sem regras = sem acesso).
-- O site só chama publico_*; a app só chama gestao_* (e cada função
-- confirma quem é); a função de envio de emails usa a chave secreta.
-- =====================================================================
set search_path = public, extensions;

alter table definicoes      enable row level security;
alter table equipa          enable row level security;
alter table horarios        enable row level security;
alter table servicos        enable row level security;
alter table servicos_equipa enable row level security;
alter table clientes        enable row level security;
alter table marcacoes       enable row level security;
alter table bloqueios       enable row level security;
alter table vendas          enable row level security;
alter table emails          enable row level security;

-- Está na equipa? (só leitura, para as regras de tempo real)
create or replace function _e_da_equipa() returns bool
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (select 1 from equipa where user_id = auth.uid() and ativo and acesso)
$$;

-- Tempo real: cada um só recebe avisos das marcações que pode ver na agenda.
create or replace function _ve_agenda(p_equipa uuid) returns bool
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (select 1 from equipa e where e.user_id = auth.uid() and e.ativo and e.acesso
                   and (p_equipa is null or p_equipa = e.id or _pode(e, 'agenda_todos')))
$$;

do $$
declare f record;
begin
  -- Só na Supabase (no modo demonstração estes papéis não existem).
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    return;
  end if;

  revoke all on all tables    in schema public from anon, authenticated;
  revoke all on all sequences in schema public from anon, authenticated;
  revoke execute on all functions in schema public from public, anon, authenticated;
  alter default privileges in schema public revoke execute on functions from public;
  alter default privileges in schema public revoke all on tables from anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'postgres') then
    alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
    alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
  end if;

  for f in
    select p.oid::regprocedure as assinatura, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
  loop
    if f.proname like 'publico\_%' then
      execute format('grant execute on function %s to anon, authenticated', f.assinatura);
    elsif f.proname like 'gestao\_%' then
      execute format('grant execute on function %s to authenticated', f.assinatura);
    elsif f.proname like 'emails\_%' or f.proname like 'contas\_%' or f.proname = 'tarefas_periodicas' then
      execute format('grant execute on function %s to service_role', f.assinatura);
    end if;
  end loop;

  -- Tempo real na app: a equipa recebe as mudanças de marcações e bloqueios (só como sinal para
  -- recarregar). Só as colunas que não dizem nada sobre o cliente; o resto vem pelas funções gestao_*.
  grant execute on function _e_da_equipa(), _ve_agenda(uuid) to authenticated;
  revoke select on marcacoes, bloqueios from authenticated;
  grant select (id, equipa_id, estado) on marcacoes to authenticated;
  grant select (id, equipa_id) on bloqueios to authenticated;
  drop policy if exists equipa_ve_marcacoes on marcacoes;
  create policy equipa_ve_marcacoes on marcacoes for select to authenticated using (_ve_agenda(equipa_id));
  drop policy if exists equipa_ve_bloqueios on bloqueios;
  create policy equipa_ve_bloqueios on bloqueios for select to authenticated using (_ve_agenda(equipa_id));
end $$;
