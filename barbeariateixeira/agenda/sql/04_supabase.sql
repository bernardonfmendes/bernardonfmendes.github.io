-- =====================================================================
-- Agenda da Barbearia Teixeira · 04 · Só na Supabase
-- Tempo real, relógio de minuto a minuto e chamada à função dos emails.
-- ANTES de correr: guardar os dois segredos na Vault (ver README, passo 5).
-- =====================================================================

-- Tempo real: a app atualiza sozinha quando entra uma marcação.
do $$ begin
  alter publication supabase_realtime add table public.marcacoes, public.bloqueios;
exception when duplicate_object then null;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Acorda a função de envio, mas só quando há emails à espera.
create or replace function public._chamar_envio() returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_url text; v_chave text;
begin
  if not exists (select 1 from emails where estado = 'pendente' and enviar_depois <= now()) then
    return;
  end if;
  select decrypted_secret into v_url   from vault.decrypted_secrets where name = 'agenda_url_emails';
  select decrypted_secret into v_chave from vault.decrypted_secrets where name = 'agenda_chave';
  if v_url is null or v_chave is null then
    raise warning 'agenda: faltam os segredos agenda_url_emails / agenda_chave na Vault';
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-agenda-chave', v_chave),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
end $$;
revoke execute on function public._chamar_envio() from public, anon, authenticated;

-- De minuto a minuto: lembretes, pedidos de opinião, regresso; depois envia.
select cron.unschedule(jobid) from cron.job where jobname in ('agenda-relogio', 'agenda-limpeza');
select cron.schedule('agenda-relogio', '* * * * *',
  $$ select public.tarefas_periodicas(); select public._chamar_envio(); $$);

-- Todas as noites: apagar emails com mais de 6 meses (RGPD: guardar só o necessário).
select cron.schedule('agenda-limpeza', '17 3 * * *',
  $$ delete from public.emails where criado_em < now() - interval '180 days'; $$);
