-- =====================================================================
-- Agenda da Barbearia Teixeira · 02 · Funções
-- publico_*  → o site (qualquer pessoa)          gestao_* → a app (equipa com conta)
-- emails_*   → a função que envia os emails      tarefas_periodicas → o relógio (pg_cron)
-- Os erros para mostrar ao utilizador saem em português no message;
-- o hint traz um código curto (ex.: hora_ocupada) para a interface reagir.
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Ajudantes
-- ---------------------------------------------------------------------
create or replace function _erro(p_msg text, p_codigo text default 'agenda')
returns void language plpgsql as $$
begin
  raise exception using message = p_msg, hint = p_codigo, errcode = 'P0001';
end $$;

create or replace function _cfg() returns definicoes
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select * from definicoes where id = 1
$$;

-- Quem está a usar a app. Na primeira entrada liga a conta ao membro da equipa pelo email.
create or replace function _eu() returns equipa
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid  uuid := auth.uid();
  v_mail text;
  e      equipa;
begin
  if v_uid is null then return null; end if;
  select * into e from equipa where user_id = v_uid and ativo and acesso;
  if found then return e; end if;
  v_mail := lower(nullif(auth.jwt() ->> 'email', ''));
  if v_mail is not null then
    update equipa set user_id = v_uid
     where lower(email) = v_mail and user_id is null and ativo and acesso
    returning * into e;
    if found then return e; end if;
  end if;
  return null;
end $$;

-- As permissões que o dono pode dar a cada colaborador (o dono tem todas).
create or replace function _permissoes() returns text[]
language sql immutable set search_path = public, extensions, pg_temp as $$
  select array['agenda_todos', 'marcar_todos', 'bloquear_todos',
               'clientes_contactos', 'clientes_editar', 'clientes_apagar',
               'cobrar', 'anular_vendas', 'caixa_toda', 'relatorios_todos',
               'servicos', 'horarios_todos', 'regras', 'emails']
$$;

create or replace function _pode(e equipa, p_permissao text) returns bool
language sql stable set search_path = public, extensions, pg_temp as $$
  select e.id is not null and (e.papel = 'dono' or coalesce((e.permissoes ->> p_permissao)::bool, false))
$$;

-- Só fica com as permissões conhecidas, como verdadeiro/falso.
create or replace function _limpar_permissoes(p jsonb) returns jsonb
language sql immutable set search_path = public, extensions, pg_temp as $$
  select coalesce(jsonb_object_agg(k, coalesce((p ->> k)::bool, false)), '{}')
    from unnest(_permissoes()) k
$$;

create or replace function _exigir() returns equipa
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _eu();
begin
  if e.id is null then
    perform _erro('Sem acesso. Entra com a conta da barbearia.', 'sem_acesso');
  end if;
  -- quem não pode ver contactos recebe as marcações e as fichas sem telemóvel nem email
  perform set_config('agenda.contactos', case when _pode(e, 'clientes_contactos') then '1' else '0' end, true);
  return e;
end $$;

create or replace function _exigir_pode(p_permissao text, p_msg text) returns equipa
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir();
begin
  if not _pode(e, p_permissao) then perform _erro(p_msg, 'sem_permissao'); end if;
  return e;
end $$;

-- Para a agenda: pode mexer nas marcações deste barbeiro?
create or replace function _pode_marcar(e equipa, p_equipa uuid) returns bool
language sql stable set search_path = public, extensions, pg_temp as $$
  select _pode(e, 'marcar_todos') or p_equipa = e.id
$$;

create or replace function _exigir_dono() returns equipa
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir();
begin
  if e.papel <> 'dono' then
    perform _erro('Só o dono da barbearia pode fazer isto.', 'so_dono');
  end if;
  return e;
end $$;

-- Contactos escondidos a quem não tem a permissão (ver _exigir).
create or replace function _contacto(p text) returns text
language sql stable set search_path = public, extensions, pg_temp as $$
  select case when coalesce(current_setting('agenda.contactos', true), '1') = '0' then null else p end
$$;

-- 912 345 678 / 00351... / +44... → +351912345678. Devolve null se não for um número.
create or replace function _tel(p text) returns text
language plpgsql immutable as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '[\s().\-/]', '', 'g');
  if d = '' then return null; end if;
  if d like '00%' then d := '+' || substr(d, 3); end if;
  if d ~ '^[0-9]{9}$' then d := '+351' || d; end if;
  if d ~ '^351[0-9]{9}$' then d := '+' || d; end if;
  if d !~ '^\+[1-9][0-9]{7,14}$' then return null; end if;
  return d;
end $$;

create or replace function _email_ok(p text) returns bool
language sql immutable as $$
  select p is not null and length(p) <= 254 and p ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'
$$;

-- Impressão digital do IP (só para travar abusos; não se guarda o IP).
create or replace function _ip_hash() returns text
language plpgsql stable as $$
declare h json; ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  ip := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', btrim(split_part(h ->> 'x-forwarded-for', ',', 1)));
  if ip is null or ip = '' then return null; end if;
  return encode(sha256(convert_to(ip || '|agenda-teixeira', 'UTF8')), 'hex');
end $$;

create or replace function _limpar(p text, p_max int) returns text
language sql immutable as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[\r\t]+', ' ', 'g')), p_max), '')
$$;

-- ---------------------------------------------------------------------
-- O coração: horas livres de um serviço num dia.
-- Começos possíveis = grelha de passo_min desde o início de cada turno
--                   + o fim de cada marcação/bloqueio (para não deixar buracos).
-- ---------------------------------------------------------------------
create or replace function _vagas(
  p_servico  uuid,
  p_equipa   uuid,
  p_dia      date,
  p_ignorar  uuid default null,
  p_publico  bool default true,
  p_duracao  int  default null
) returns table (hora timestamptz, membro uuid)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  c       definicoes := _cfg();
  v_dur   interval;
  v_passo interval := make_interval(mins => c.passo_min);
  v_min   timestamptz := '-infinity';
  v_hoje  date := (now() at time zone c.fuso)::date;
  d0      timestamptz := p_dia::timestamp at time zone c.fuso;
  d1      timestamptz := (p_dia + 1)::timestamp at time zone c.fuso;
begin
  select make_interval(mins => coalesce(p_duracao, s.duracao_min)) into v_dur
    from servicos s where s.id = p_servico and (s.ativo or not p_publico);
  if v_dur is null then return; end if;
  if p_publico then
    if p_dia < v_hoje or p_dia > v_hoje + c.janela_dias then return; end if;
    v_min := now() + make_interval(mins => c.antecedencia_min);
  end if;

  return query
  with membros as (
    select e.id from equipa e
     where e.ativo and e.faz_cortes
       and (p_equipa is null or e.id = p_equipa)
       and exists (select 1 from servicos_equipa se where se.equipa_id = e.id and se.servico_id = p_servico)
  ),
  turnos as (
    select h.equipa_id as mid,
           (p_dia + h.inicio) at time zone c.fuso as t0,
           (p_dia + h.fim)    at time zone c.fuso as t1
      from horarios h join membros m on m.id = h.equipa_id
     where h.dia_semana = extract(dow from p_dia)::int
  ),
  ocupado as (
    select mc.equipa_id as mid, mc.periodo as per
      from marcacoes mc
     where mc.estado <> 'cancelada'
       and mc.equipa_id in (select id from membros)
       and (p_ignorar is null or mc.id <> p_ignorar)
       and mc.periodo && tstzrange(d0, d1)
    union all
    select m.id, b.periodo
      from bloqueios b join membros m on (b.equipa_id is null or b.equipa_id = m.id)
     where b.periodo && tstzrange(d0, d1)
  ),
  candidatos as (
    select t.mid, g.ini
      from turnos t cross join lateral generate_series(t.t0, t.t1 - v_dur, v_passo) as g(ini)
    union
    select o.mid, upper(o.per) from ocupado o
  )
  select k.ini, k.mid
    from candidatos k
   where k.ini >= v_min
     and exists (select 1 from turnos t where t.mid = k.mid and k.ini >= t.t0 and k.ini + v_dur <= t.t1)
     and not exists (select 1 from ocupado o where o.mid = k.mid and o.per && tstzrange(k.ini, k.ini + v_dur))
   order by 1, 2;
end $$;

-- Para "tanto faz o barbeiro": o que estiver livre e com menos trabalho nesse dia.
create or replace function _escolher_membro(
  p_servico uuid, p_equipa uuid, p_inicio timestamptz,
  p_ignorar uuid default null, p_publico bool default true, p_duracao int default null
) returns uuid
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with c as (select fuso from definicoes where id = 1),
  dia as (
    select (p_inicio at time zone c.fuso)::date as d,
           ((p_inicio at time zone c.fuso)::date)::timestamp at time zone c.fuso as d0,
           ((p_inicio at time zone c.fuso)::date + 1)::timestamp at time zone c.fuso as d1
      from c
  )
  select v.membro
    from dia, _vagas(p_servico, p_equipa, dia.d, p_ignorar, p_publico, p_duracao) v
   where v.hora = p_inicio
   order by (select coalesce(sum(m.duracao_min), 0) from marcacoes m
              where m.equipa_id = v.membro and m.estado <> 'cancelada'
                and m.periodo && tstzrange(dia.d0, dia.d1)),
            (select e.ordem from equipa e where e.id = v.membro),
            v.membro
   limit 1
$$;

-- O que o cliente pode ver da sua marcação (pelo link secreto).
create or replace function _marcacao_publica(p marcacoes) returns jsonb
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select jsonb_build_object(
    'id', p.id,
    'token', p.token,
    'estado', p.estado,
    'inicio', lower(p.periodo),
    'fim', upper(p.periodo),
    'servico_id', p.servico_id,
    'servico', p.servico_nome,
    'duracao_min', p.duracao_min,
    'preco_cent', p.preco_cent,
    'equipa_id', p.equipa_id,
    'equipa', (select e.nome from equipa e where e.id = p.equipa_id),
    'nome', p.nome,
    'email', p.email,
    'telemovel', p.telemovel,
    'notas', p.notas_cliente,
    'cancelada_por', p.cancelada_por,
    'pode_alterar', p.estado = 'marcada' and lower(p.periodo) - now() >= make_interval(hours => c.cancelar_ate_horas),
    'limite_alterar', lower(p.periodo) - make_interval(hours => c.cancelar_ate_horas),
    'regresso', coalesce((select cl.aceita_regresso from clientes cl where cl.id = p.cliente_id), false),
    'negocio', jsonb_build_object(
      'nome', c.nome, 'telefone', c.telefone, 'morada', c.morada, 'email', c.email_contacto,
      'fuso', c.fuso, 'site_url', c.site_url, 'cancelar_ate_horas', c.cancelar_ate_horas,
      'avaliacao_link', c.avaliacao_link))
  from definicoes c where c.id = 1
$$;

-- O que a equipa vê de cada marcação.
create or replace function _marcacao_gestao(p marcacoes) returns jsonb
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select jsonb_build_object(
    'id', p.id,
    'equipa_id', p.equipa_id,
    'servico_id', p.servico_id,
    'cliente_id', p.cliente_id,
    'inicio', lower(p.periodo),
    'fim', upper(p.periodo),
    'estado', p.estado,
    'origem', p.origem,
    'servico', p.servico_nome,
    'duracao_min', p.duracao_min,
    'preco_cent', p.preco_cent,
    'nome', p.nome,
    'telemovel', _contacto(p.telemovel),
    'email', _contacto(p.email),
    'notas_cliente', p.notas_cliente,
    'notas_internas', p.notas_internas,
    'cancelada_por', p.cancelada_por,
    'criado_em', p.criado_em,
    'criado_por', (select e.nome from equipa e where e.id = p.criado_por),
    'pago_cent', (select coalesce(sum(v.valor_cent), 0) from vendas v where v.marcacao_id = p.id and not v.anulada),
    'cobrada', exists (select 1 from vendas v where v.marcacao_id = p.id and v.tipo = 'servico' and not v.anulada),
    'metodo', (select v.metodo from vendas v where v.marcacao_id = p.id and v.tipo = 'servico' and not v.anulada order by v.criado_em desc limit 1),
    'cliente_notas', (select cl.notas from clientes cl where cl.id = p.cliente_id),
    'cliente_visitas', (select count(*) from marcacoes m2 where m2.cliente_id = p.cliente_id and m2.estado = 'concluida' and p.cliente_id is not null),
    'cliente_faltas', (select count(*) from marcacoes m2 where m2.cliente_id = p.cliente_id and m2.estado = 'faltou' and p.cliente_id is not null)
  )
$$;

-- Põe um email na caixa de saída. Sem destinatário, não faz nada.
create or replace function _enfileirar(
  p_tipo text, p_marcacao uuid, p_depois timestamptz default now(),
  p_extra jsonb default '{}', p_para text default null
) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m marcacoes;
  c definicoes := _cfg();
  v_para text;
begin
  select * into m from marcacoes where id = p_marcacao;
  if not found then return; end if;
  v_para := coalesce(p_para, case when p_tipo = 'aviso_equipa' then c.avisar_equipa_email else m.email end);
  if v_para is null or btrim(v_para) = '' then return; end if;
  insert into emails (tipo, para, marcacao_id, cliente_id, dados, enviar_depois)
  values (p_tipo, btrim(v_para), m.id, m.cliente_id, _marcacao_publica(m) || coalesce(p_extra, '{}'), p_depois);
end $$;

create or replace function _trancar_dia(p_inicio timestamptz) returns void
language sql as $$
  select pg_advisory_xact_lock(hashtext('agenda:' || ((p_inicio at time zone (select fuso from definicoes where id = 1))::date)::text))
$$;

-- ---------------------------------------------------------------------
-- O site (público)
-- ---------------------------------------------------------------------
create or replace function publico_catalogo() returns jsonb
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select jsonb_build_object(
    'negocio', (select jsonb_build_object(
        'nome', c.nome, 'telefone', c.telefone, 'morada', c.morada, 'email', c.email_contacto,
        'fuso', c.fuso, 'antecedencia_min', c.antecedencia_min, 'janela_dias', c.janela_dias,
        'cancelar_ate_horas', c.cancelar_ate_horas, 'regresso_ativo', c.regresso_ativo,
        'hoje', (now() at time zone c.fuso)::date)
      from definicoes c where c.id = 1),
    'equipa', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'cor', e.cor, 'foto_url', e.foto_url)
                                 order by e.ordem, e.nome)
                          from equipa e where e.ativo and e.faz_cortes), '[]'),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object(
          'id', s.id, 'nome', s.nome, 'descricao', s.descricao, 'categoria', s.categoria,
          'duracao_min', s.duracao_min, 'preco_cent', s.preco_cent, 'destaque', s.destaque,
          'equipa', (select coalesce(jsonb_agg(se.equipa_id order by e.ordem), '[]')
                       from servicos_equipa se join equipa e on e.id = se.equipa_id and e.ativo and e.faz_cortes
                      where se.servico_id = s.id))
          order by s.ordem, s.nome)
        from servicos s where s.ativo), '[]')
  )
$$;

-- Dias com pelo menos uma vaga (para o calendário).
create or replace function publico_dias(
  p_servico uuid, p_equipa uuid default null, p_de date default null, p_ate date default null
) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  c      definicoes := _cfg();
  v_hoje date := (now() at time zone c.fuso)::date;
  v_de   date := greatest(coalesce(p_de, v_hoje), v_hoje);
  v_ate  date;
  d      date;
  r      jsonb := '[]';
begin
  v_ate := least(coalesce(p_ate, v_hoje + c.janela_dias), v_hoje + c.janela_dias, v_de + 62);
  d := v_de;
  while d <= v_ate loop
    if exists (select 1 from _vagas(p_servico, p_equipa, d)) then
      r := r || to_jsonb(d::text);
    end if;
    d := d + 1;
  end loop;
  return jsonb_build_object('de', v_de, 'ate', v_ate, 'ultimo', v_hoje + c.janela_dias, 'dias', r);
end $$;

-- Horas livres num dia, com quem está livre a cada hora.
create or replace function publico_horas(p_servico uuid, p_equipa uuid, p_dia date)
returns jsonb
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'inicio', x.hora,
           'hora', to_char(x.hora at time zone (select fuso from definicoes where id = 1), 'HH24:MI'),
           'equipa', x.ms) order by x.hora), '[]')
    from (select v.hora, jsonb_agg(v.membro) as ms
            from _vagas(p_servico, p_equipa, p_dia) v group by v.hora) x
$$;

create or replace function publico_marcar(
  p_servico   uuid,
  p_equipa    uuid,
  p_inicio    timestamptz,
  p_nome      text,
  p_telemovel text,
  p_email     text,
  p_notas     text default null,
  p_regresso  bool default false
) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  c        definicoes := _cfg();
  s        servicos;
  v_nome   text := _limpar(p_nome, 80);
  v_tel    text := _tel(p_telemovel);
  v_email  text := lower(_limpar(p_email, 254));
  v_notas  text := _limpar(p_notas, 300);
  v_ip     text := _ip_hash();
  v_membro uuid;
  cl       clientes;
  m        marcacoes;
begin
  if v_nome is null or length(v_nome) < 2 then perform _erro('Escreve o teu nome.', 'nome'); end if;
  if v_tel is null then perform _erro('Confirma o número de telemóvel.', 'telemovel'); end if;
  if not _email_ok(v_email) then perform _erro('Confirma o email: é para lá que vai a confirmação.', 'email'); end if;
  if p_inicio is null then perform _erro('Escolhe a hora.', 'hora'); end if;

  select * into s from servicos where id = p_servico and ativo;
  if not found then perform _erro('Esse serviço já não está disponível.', 'servico'); end if;

  perform _trancar_dia(p_inicio);

  select * into cl from clientes where telemovel = v_tel;
  if found and cl.bloqueado then
    perform _erro('Não foi possível marcar online. Liga para a barbearia, por favor.', 'bloqueado');
  end if;

  if (select count(*) from marcacoes
       where estado = 'marcada' and lower(periodo) > now()
         and (telemovel = v_tel or lower(email) = v_email)) >= c.max_marcacoes_futuras then
    perform _erro(format('Já tens %s marcações por fazer. Para marcar mais, liga para a barbearia.', c.max_marcacoes_futuras), 'limite');
  end if;

  if v_ip is not null and (select count(*) from marcacoes
                            where ip_hash = v_ip and criado_em > now() - interval '1 hour') >= 6 then
    perform _erro('Fizeste muitas marcações seguidas. Tenta daqui a pouco ou liga para a barbearia.', 'limite');
  end if;

  v_membro := _escolher_membro(s.id, p_equipa, p_inicio);
  if v_membro is null then
    perform _erro('Essa hora já não está livre. Escolhe outra.', 'hora_ocupada');
  end if;

  if cl.id is null then
    insert into clientes (nome, telemovel, email, aceita_regresso)
    values (v_nome, v_tel, v_email, coalesce(p_regresso, false))
    returning * into cl;
  else
    update clientes
       set email = coalesce(email, v_email),
           aceita_regresso = aceita_regresso or coalesce(p_regresso, false)
     where id = cl.id
    returning * into cl;
  end if;

  insert into marcacoes (cliente_id, equipa_id, servico_id, periodo, origem,
                         servico_nome, preco_cent, duracao_min,
                         nome, telemovel, email, notas_cliente, ip_hash)
  values (cl.id, v_membro, s.id, tstzrange(p_inicio, p_inicio + make_interval(mins => s.duracao_min)), 'online',
          s.nome, s.preco_cent, s.duracao_min,
          v_nome, v_tel, v_email, v_notas, v_ip)
  returning * into m;

  perform _enfileirar('confirmacao', m.id);
  perform _enfileirar('aviso_equipa', m.id, now(), '{"acao":"nova"}');
  return _marcacao_publica(m);
exception
  when exclusion_violation then
    perform _erro('Essa hora acabou de ser ocupada. Escolhe outra.', 'hora_ocupada');
end $$;

create or replace function publico_ver(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare m marcacoes;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then perform _erro('Link inválido.', 'token'); end if;
  select * into m from marcacoes where token = p_token;
  if not found then perform _erro('Não encontrámos esta marcação.', 'token'); end if;
  return _marcacao_publica(m);
end $$;

create or replace function _marcacao_alteravel(p_token text) returns marcacoes
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m marcacoes; c definicoes := _cfg();
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then perform _erro('Link inválido.', 'token'); end if;
  select * into m from marcacoes where token = p_token for update;
  if not found then perform _erro('Não encontrámos esta marcação.', 'token'); end if;
  if m.estado <> 'marcada' then perform _erro('Esta marcação já não está ativa.', 'estado'); end if;
  if lower(m.periodo) - now() < make_interval(hours => c.cancelar_ate_horas) then
    perform _erro(format('Já não dá para mudar online (só até %s h antes). Liga para a barbearia.', c.cancelar_ate_horas), 'tarde');
  end if;
  return m;
end $$;

create or replace function publico_cancelar(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m marcacoes := _marcacao_alteravel(p_token);
begin
  update marcacoes
     set estado = 'cancelada', cancelada_por = 'cliente', cancelada_em = now(), atualizado_em = now()
   where id = m.id
  returning * into m;
  perform _enfileirar('cancelamento', m.id, now(), '{"por":"cliente"}');
  perform _enfileirar('aviso_equipa', m.id, now(), '{"acao":"cancelada"}');
  return _marcacao_publica(m);
end $$;

create or replace function publico_remarcar(p_token text, p_inicio timestamptz, p_equipa uuid default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m        marcacoes := _marcacao_alteravel(p_token);
  v_membro uuid;
begin
  if m.servico_id is null then perform _erro('Este serviço já não existe. Liga para a barbearia.', 'servico'); end if;
  perform _trancar_dia(p_inicio);
  v_membro := _escolher_membro(m.servico_id, p_equipa, p_inicio, m.id, true, m.duracao_min);
  if v_membro is null then perform _erro('Essa hora já não está livre. Escolhe outra.', 'hora_ocupada'); end if;
  update marcacoes
     set periodo = tstzrange(p_inicio, p_inicio + make_interval(mins => m.duracao_min)),
         equipa_id = v_membro, lembrete_em = null, atualizado_em = now()
   where id = m.id
  returning * into m;
  perform _enfileirar('alteracao', m.id);
  perform _enfileirar('aviso_equipa', m.id, now(), '{"acao":"alterada"}');
  return _marcacao_publica(m);
exception
  when exclusion_violation then
    perform _erro('Essa hora acabou de ser ocupada. Escolhe outra.', 'hora_ocupada');
end $$;

-- Ligar ou desligar o aviso "está na hora do próximo corte" (link no fim dos emails).
create or replace function publico_regresso(p_token text, p_ativo bool) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m marcacoes;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then perform _erro('Link inválido.', 'token'); end if;
  select * into m from marcacoes where token = p_token;
  if not found or m.cliente_id is null then perform _erro('Não encontrámos esta marcação.', 'token'); end if;
  update clientes set aceita_regresso = coalesce(p_ativo, false) where id = m.cliente_id;
  return _marcacao_publica(m);
end $$;

-- ---------------------------------------------------------------------
-- A app (equipa)
-- ---------------------------------------------------------------------
create or replace function gestao_eu() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); c definicoes := _cfg();
begin
  return jsonb_build_object('id', e.id, 'nome', e.nome, 'papel', e.papel, 'cor', e.cor, 'faz_cortes', e.faz_cortes,
                            'permissoes', (select jsonb_object_agg(k, _pode(e, k)) from unnest(_permissoes()) k),
                            'negocio', c.nome, 'fuso', c.fuso, 'passo_min', c.passo_min,
                            'hoje', (now() at time zone c.fuso)::date);
end $$;

create or replace function gestao_agenda(p_de date, p_ate date) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e  equipa := _exigir();
  c  definicoes := _cfg();
  d0 timestamptz;
  d1 timestamptz;
  todos bool;
begin
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 62 then
    perform _erro('Intervalo de datas inválido.');
  end if;
  d0 := p_de::timestamp at time zone c.fuso;
  d1 := (p_ate + 1)::timestamp at time zone c.fuso;
  todos := _pode(e, 'agenda_todos');
  return jsonb_build_object(
    'equipa', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'cor', x.cor, 'papel', x.papel,
                                                            'faz_cortes', x.faz_cortes) order by x.ordem, x.nome), '[]')
                 from equipa x where x.ativo and (todos or x.id = e.id)),
    'horarios', (select coalesce(jsonb_agg(jsonb_build_object('equipa_id', h.equipa_id, 'dia_semana', h.dia_semana,
                                   'inicio', to_char(h.inicio, 'HH24:MI'), 'fim', to_char(h.fim, 'HH24:MI'))
                                   order by h.equipa_id, h.dia_semana, h.inicio), '[]')
                   from horarios h where todos or h.equipa_id = e.id),
    'marcacoes', (select coalesce(jsonb_agg(_marcacao_gestao(m) order by lower(m.periodo)), '[]')
                    from marcacoes m where m.periodo && tstzrange(d0, d1) and (todos or m.equipa_id = e.id)),
    'bloqueios', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'equipa_id', b.equipa_id,
                                   'inicio', lower(b.periodo), 'fim', upper(b.periodo), 'motivo', b.motivo)
                                   order by lower(b.periodo)), '[]')
                    from bloqueios b where b.periodo && tstzrange(d0, d1) and (todos or b.equipa_id is null or b.equipa_id = e.id))
  );
end $$;

-- Horas livres para a equipa (sem a antecedência mínima nem o limite de dias do site).
create or replace function gestao_vagas(
  p_servico uuid, p_equipa uuid, p_dia date, p_ignorar uuid default null, p_duracao int default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); c definicoes := _cfg();
begin
  if not _pode(e, 'marcar_todos') then p_equipa := e.id; end if;   -- só vê as horas livres da sua agenda
  return (select coalesce(jsonb_agg(jsonb_build_object(
             'inicio', x.hora, 'hora', to_char(x.hora at time zone c.fuso, 'HH24:MI'), 'equipa', x.ms) order by x.hora), '[]')
            from (select v.hora, jsonb_agg(v.membro) ms
                    from _vagas(p_servico, p_equipa, p_dia, p_ignorar, false, p_duracao) v group by v.hora) x);
end $$;

create or replace function gestao_marcar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e        equipa := _exigir();
  s        servicos;
  v_ini    timestamptz := (p ->> 'inicio')::timestamptz;
  v_dur    int;
  v_forcar bool := coalesce((p ->> 'forcar')::bool, false);
  v_membro uuid := nullif(p ->> 'equipa_id', '')::uuid;
  v_nome   text := _limpar(p ->> 'nome', 80);
  v_tel    text := _tel(p ->> 'telemovel');
  v_email  text := lower(_limpar(p ->> 'email', 254));
  v_origem text := coalesce(nullif(p ->> 'origem', ''), 'balcao');
  cl       clientes;
  m        marcacoes;
begin
  select * into s from servicos where id = nullif(p ->> 'servico_id', '')::uuid;
  if not found then perform _erro('Escolhe o serviço.', 'servico'); end if;
  if v_ini is null then perform _erro('Escolhe a hora.', 'hora'); end if;
  v_dur := coalesce(nullif(p ->> 'duracao_min', '')::int, s.duracao_min);
  if v_dur not between 5 and 480 then perform _erro('Duração inválida.', 'duracao'); end if;
  if _limpar(p ->> 'telemovel', 40) is not null and v_tel is null then perform _erro('Confirma o número de telemóvel.', 'telemovel'); end if;
  if v_email is not null and not _email_ok(v_email) then perform _erro('Confirma o email.', 'email'); end if;

  if nullif(p ->> 'cliente_id', '') is not null then
    select * into cl from clientes where id = (p ->> 'cliente_id')::uuid;
    if not found then perform _erro('Cliente não encontrado.', 'cliente'); end if;
    if v_email is not null and cl.email is null then
      update clientes set email = v_email where id = cl.id returning * into cl;
    end if;
  else
    if v_nome is null then perform _erro('Falta o nome do cliente.', 'nome'); end if;
    if v_tel is not null then select * into cl from clientes where telemovel = v_tel; end if;
    if cl.id is null then
      insert into clientes (nome, telemovel, email) values (v_nome, v_tel, v_email) returning * into cl;
    elsif v_email is not null and cl.email is null then
      update clientes set email = v_email where id = cl.id returning * into cl;
    end if;
  end if;

  if not _pode(e, 'marcar_todos') then
    if v_membro is not null and v_membro <> e.id then
      perform _erro('Só podes marcar na tua agenda.', 'sem_permissao');
    end if;
    v_membro := e.id;
  end if;

  perform _trancar_dia(v_ini);
  if v_forcar then
    if v_membro is null then perform _erro('Escolhe o barbeiro.', 'equipa'); end if;
  else
    v_membro := _escolher_membro(s.id, v_membro, v_ini, null, false, v_dur);
    if v_membro is null then
      perform _erro('Essa hora não está livre ou está fora do horário. Escolhe outra, ou marca na mesma com «Marcar fora do horário».', 'hora_ocupada');
    end if;
  end if;

  insert into marcacoes (cliente_id, equipa_id, servico_id, periodo, origem, servico_nome, preco_cent, duracao_min,
                         nome, telemovel, email, notas_cliente, notas_internas, criado_por)
  values (cl.id, v_membro, s.id, tstzrange(v_ini, v_ini + make_interval(mins => v_dur)), v_origem,
          s.nome, coalesce(nullif(p ->> 'preco_cent', '')::int, s.preco_cent), v_dur,
          cl.nome, cl.telemovel, coalesce(v_email, cl.email),
          _limpar(p ->> 'notas_cliente', 300), _limpar(p ->> 'notas_internas', 500), e.id)
  returning * into m;

  if coalesce((p ->> 'enviar_email')::bool, true) then
    perform _enfileirar('confirmacao', m.id);
  end if;
  return _marcacao_gestao(m);
exception
  when exclusion_violation then
    perform _erro('Esse barbeiro já tem uma marcação a essa hora.', 'hora_ocupada');
end $$;

-- Mudar hora, barbeiro, serviço, duração ou notas.
create or replace function gestao_atualizar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e        equipa := _exigir();
  m        marcacoes;
  s        servicos;
  v_ini    timestamptz;
  v_eq     uuid;
  v_serv   uuid;
  v_dur    int;
  v_forcar bool := coalesce((p ->> 'forcar')::bool, false);
  v_mexeu  bool := (p ? 'inicio') or (p ? 'equipa_id') or (p ? 'servico_id') or (p ? 'duracao_min');
  v_hora_mudou bool;
begin
  select * into m from marcacoes where id = (p ->> 'id')::uuid for update;
  if not found then perform _erro('Marcação não encontrada.'); end if;
  if not _pode_marcar(e, m.equipa_id) or not _pode_marcar(e, coalesce(nullif(p ->> 'equipa_id', '')::uuid, m.equipa_id)) then
    perform _erro('Só podes mexer nas marcações da tua agenda.', 'sem_permissao');
  end if;

  if p ? 'notas_internas' then
    update marcacoes set notas_internas = _limpar(p ->> 'notas_internas', 500), atualizado_em = now()
     where id = m.id returning * into m;
  end if;

  if v_mexeu then
    if m.estado = 'cancelada' then perform _erro('Recupera a marcação antes de a mudar.', 'estado'); end if;
    v_ini  := coalesce((p ->> 'inicio')::timestamptz, lower(m.periodo));
    v_eq   := coalesce(nullif(p ->> 'equipa_id', '')::uuid, m.equipa_id);
    v_serv := coalesce(nullif(p ->> 'servico_id', '')::uuid, m.servico_id);
    if v_serv is distinct from m.servico_id then
      select * into s from servicos where id = v_serv;
      if not found then perform _erro('Serviço não encontrado.', 'servico'); end if;
    end if;
    v_dur := coalesce(nullif(p ->> 'duracao_min', '')::int, case when s.id is not null then s.duracao_min else m.duracao_min end);
    if v_dur not between 5 and 480 then perform _erro('Duração inválida.', 'duracao'); end if;

    perform _trancar_dia(v_ini);
    if not v_forcar and not exists (
         select 1 from _vagas(coalesce(v_serv, m.servico_id), v_eq, (v_ini at time zone (_cfg()).fuso)::date, m.id, false, v_dur) v
          where v.hora = v_ini and v.membro = v_eq) then
      perform _erro('Essa hora não está livre ou está fora do horário.', 'hora_ocupada');
    end if;

    v_hora_mudou := v_ini <> lower(m.periodo) or v_eq <> m.equipa_id;
    update marcacoes
       set periodo = tstzrange(v_ini, v_ini + make_interval(mins => v_dur)),
           equipa_id = v_eq,
           servico_id = v_serv,
           servico_nome = coalesce(s.nome, m.servico_nome),
           preco_cent = coalesce(s.preco_cent, m.preco_cent),
           duracao_min = v_dur,
           lembrete_em = case when v_hora_mudou then null else lembrete_em end,
           atualizado_em = now()
     where id = m.id
    returning * into m;

    if v_hora_mudou and m.estado = 'marcada' and coalesce((p ->> 'avisar')::bool, false) then
      perform _enfileirar('alteracao', m.id);
    end if;
  end if;
  return _marcacao_gestao(m);
exception
  when exclusion_violation then
    perform _erro('Esse barbeiro já tem uma marcação a essa hora.', 'hora_ocupada');
end $$;

-- marcada · concluida · faltou · cancelada (e voltar atrás).
create or replace function gestao_estado(p_id uuid, p_estado text, p_avisar bool default false) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); m marcacoes;
begin
  if p_estado not in ('marcada','concluida','faltou','cancelada') then perform _erro('Estado inválido.'); end if;
  select * into m from marcacoes where id = p_id for update;
  if not found then perform _erro('Marcação não encontrada.'); end if;
  if not _pode_marcar(e, m.equipa_id) then perform _erro('Só podes mexer nas marcações da tua agenda.', 'sem_permissao'); end if;
  if m.estado = p_estado then return _marcacao_gestao(m); end if;

  if p_estado = 'cancelada' then
    update marcacoes set estado = 'cancelada', cancelada_por = 'equipa', cancelada_em = now(), atualizado_em = now()
     where id = m.id returning * into m;
    if coalesce(p_avisar, false) and lower(m.periodo) > now() then
      perform _enfileirar('cancelamento', m.id, now(), '{"por":"equipa"}');
    end if;
  else
    update marcacoes
       set estado = p_estado, cancelada_por = null, cancelada_em = null, atualizado_em = now()
     where id = m.id returning * into m;
  end if;
  return _marcacao_gestao(m);
exception
  when exclusion_violation then
    perform _erro('Não dá para recuperar: essa hora já foi ocupada por outra marcação.', 'hora_ocupada');
end $$;

-- Cobrar uma marcação (e os produtos vendidos com ela). Marca-a como concluída.
create or replace function gestao_cobrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e        equipa := _exigir_pode('cobrar', 'Não tens permissão para cobrar. Fala com o Miguel.');
  m        marcacoes;
  v_metodo text := coalesce(nullif(p ->> 'metodo', ''), 'dinheiro');
  v_valor  int  := (p ->> 'valor_cent')::int;
  x        jsonb;
begin
  select * into m from marcacoes where id = (p ->> 'marcacao_id')::uuid for update;
  if not found then perform _erro('Marcação não encontrada.'); end if;
  if not _pode_marcar(e, m.equipa_id) then perform _erro('Só podes cobrar as marcações da tua agenda.', 'sem_permissao'); end if;
  if m.estado = 'cancelada' then perform _erro('Esta marcação está cancelada.', 'estado'); end if;
  if v_valor is null or v_valor < 0 then perform _erro('Valor inválido.', 'valor'); end if;
  if exists (select 1 from vendas where marcacao_id = m.id and tipo = 'servico' and not anulada) then
    perform _erro('Esta marcação já foi cobrada. Para corrigir, anula a venda na Caixa.', 'cobrada');
  end if;

  insert into vendas (marcacao_id, cliente_id, equipa_id, tipo, descricao, valor_cent, metodo, registado_por)
  values (m.id, m.cliente_id, m.equipa_id, 'servico', m.servico_nome, v_valor, v_metodo, e.id);

  for x in select * from jsonb_array_elements(coalesce(p -> 'produtos', '[]')) loop
    if _limpar(x ->> 'descricao', 80) is null or coalesce((x ->> 'valor_cent')::int, -1) < 0 then
      perform _erro('Confirma os produtos.', 'produto');
    end if;
    insert into vendas (marcacao_id, cliente_id, equipa_id, tipo, descricao, valor_cent, metodo, registado_por)
    values (m.id, m.cliente_id, m.equipa_id, 'produto', _limpar(x ->> 'descricao', 80), (x ->> 'valor_cent')::int, v_metodo, e.id);
  end loop;

  update marcacoes set estado = 'concluida', atualizado_em = now()
   where id = m.id and estado in ('marcada','faltou') returning * into m;
  select * into m from marcacoes where id = (p ->> 'marcacao_id')::uuid;
  return _marcacao_gestao(m);
end $$;

-- Venda sem marcação (produto, gorjeta, corte sem marcação).
create or replace function gestao_venda(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('cobrar', 'Não tens permissão para registar vendas. Fala com o Miguel.'); v vendas;
begin
  if not _pode_marcar(e, coalesce(nullif(p ->> 'equipa_id', '')::uuid, e.id)) then
    perform _erro('Só podes registar vendas tuas.', 'sem_permissao');
  end if;
  if _limpar(p ->> 'descricao', 80) is null then perform _erro('Escreve o que foi vendido.', 'descricao'); end if;
  if coalesce((p ->> 'valor_cent')::int, -1) < 0 then perform _erro('Valor inválido.', 'valor'); end if;
  insert into vendas (cliente_id, equipa_id, tipo, descricao, valor_cent, metodo, registado_por)
  values (nullif(p ->> 'cliente_id', '')::uuid,
          coalesce(nullif(p ->> 'equipa_id', '')::uuid, e.id),
          coalesce(nullif(p ->> 'tipo', ''), 'produto'),
          _limpar(p ->> 'descricao', 80), (p ->> 'valor_cent')::int,
          coalesce(nullif(p ->> 'metodo', ''), 'dinheiro'), e.id)
  returning * into v;
  return to_jsonb(v);
end $$;

create or replace function gestao_anular_venda(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); v vendas;
begin
  select * into v from vendas where id = p_id for update;
  if not found then perform _erro('Venda não encontrada.'); end if;
  if not (_pode(e, 'anular_vendas') or (v.registado_por = e.id and _pode(e, 'cobrar'))) then
    perform _erro('Só podes anular vendas que tu registaste.', 'sem_permissao');
  end if;
  update vendas set anulada = true, anulada_em = now() where id = p_id returning * into v;
  return to_jsonb(v);
end $$;

create or replace function gestao_bloquear(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e     equipa := _exigir();
  v_eq  uuid := nullif(p ->> 'equipa_id', '')::uuid;
  v_ini timestamptz := (p ->> 'inicio')::timestamptz;
  v_fim timestamptz := (p ->> 'fim')::timestamptz;
  b     bloqueios;
begin
  if v_ini is null or v_fim is null or v_fim <= v_ini then perform _erro('Confirma o início e o fim.', 'periodo'); end if;
  if v_fim - v_ini > interval '120 days' then perform _erro('No máximo 120 dias de cada vez.', 'periodo'); end if;
  if not _pode(e, 'bloquear_todos') and v_eq is distinct from e.id then
    perform _erro('Só podes bloquear a tua agenda.', 'sem_permissao');
  end if;
  insert into bloqueios (equipa_id, periodo, motivo, criado_por)
  values (v_eq, tstzrange(v_ini, v_fim), _limpar(p ->> 'motivo', 80), e.id)
  returning * into b;
  return jsonb_build_object(
    'id', b.id, 'equipa_id', b.equipa_id, 'inicio', lower(b.periodo), 'fim', upper(b.periodo), 'motivo', b.motivo,
    'conflitos', (select coalesce(jsonb_agg(_marcacao_gestao(m) order by lower(m.periodo)), '[]')
                    from marcacoes m
                   where m.estado = 'marcada' and m.periodo && b.periodo
                     and (b.equipa_id is null or m.equipa_id = b.equipa_id)));
end $$;

create or replace function gestao_desbloquear(p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); b bloqueios;
begin
  select * into b from bloqueios where id = p_id;
  if not found then return; end if;
  if not _pode(e, 'bloquear_todos') and b.equipa_id is distinct from e.id then
    perform _erro('Só podes desbloquear a tua agenda.', 'sem_permissao');
  end if;
  delete from bloqueios where id = p_id;
end $$;

-- Clientes ------------------------------------------------------------
create or replace function gestao_clientes(p_pesquisa text default '', p_limite int default 60) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e   equipa := _exigir();
  q   text := lower(btrim(regexp_replace(coalesce(p_pesquisa, ''), '[%_\\]', '', 'g')));
  dig text := regexp_replace(coalesce(p_pesquisa, ''), '\D', '', 'g');
begin
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.proxima is null, x.ultima desc nulls last, x.nome), '[]')
      from (
        select c.id, c.nome, _contacto(c.telemovel) as telemovel, _contacto(c.email) as email, c.bloqueado, c.aceita_regresso,
               (select count(*) from marcacoes m where m.cliente_id = c.id and m.estado = 'concluida') as visitas,
               (select count(*) from marcacoes m where m.cliente_id = c.id and m.estado = 'faltou') as faltas,
               (select max(lower(m.periodo)) from marcacoes m
                 where m.cliente_id = c.id and m.estado in ('marcada','concluida') and lower(m.periodo) < now()) as ultima,
               (select min(lower(m.periodo)) from marcacoes m
                 where m.cliente_id = c.id and m.estado = 'marcada' and lower(m.periodo) >= now()) as proxima
          from clientes c
         where q = ''
            or lower(c.nome) like '%' || q || '%'
            or (_pode(e, 'clientes_contactos') and lower(coalesce(c.email, '')) like '%' || q || '%')
            or (_pode(e, 'clientes_contactos') and length(dig) >= 3 and coalesce(c.telemovel, '') like '%' || dig || '%')
         order by c.nome
         limit greatest(1, least(coalesce(p_limite, 60), 300))
      ) x);
end $$;

create or replace function gestao_cliente(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir(); c clientes;
begin
  select * into c from clientes where id = p_id;
  if not found then perform _erro('Cliente não encontrado.'); end if;
  c.telemovel := _contacto(c.telemovel);
  c.email := _contacto(c.email);
  return to_jsonb(c) || jsonb_build_object(
    'visitas', (select count(*) from marcacoes m where m.cliente_id = c.id and m.estado = 'concluida'),
    'faltas', (select count(*) from marcacoes m where m.cliente_id = c.id and m.estado = 'faltou'),
    'canceladas', (select count(*) from marcacoes m where m.cliente_id = c.id and m.estado = 'cancelada'),
    'gasto_cent', case when _pode(e, 'relatorios_todos')
                       then (select coalesce(sum(v.valor_cent), 0) from vendas v where v.cliente_id = c.id and not v.anulada) end,
    'historico', (select coalesce(jsonb_agg(_marcacao_gestao(m) order by lower(m.periodo) desc), '[]')
                    from (select * from marcacoes m where m.cliente_id = c.id order by lower(m.periodo) desc limit 100) m));
end $$;

create or replace function gestao_guardar_cliente(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e       equipa := _exigir_pode('clientes_editar', 'Não tens permissão para mudar fichas de clientes.');
  v_id    uuid := nullif(p ->> 'id', '')::uuid;
  v_nome  text := _limpar(p ->> 'nome', 80);
  v_tel   text := _tel(p ->> 'telemovel');
  v_email text := lower(_limpar(p ->> 'email', 254));
  c       clientes;
begin
  if v_nome is null then perform _erro('Falta o nome.', 'nome'); end if;
  if _limpar(p ->> 'telemovel', 40) is not null and v_tel is null then perform _erro('Confirma o número de telemóvel.', 'telemovel'); end if;
  if v_email is not null and not _email_ok(v_email) then perform _erro('Confirma o email.', 'email'); end if;
  if v_id is null then
    insert into clientes (nome, telemovel, email, notas, aceita_regresso, bloqueado)
    values (v_nome, v_tel, v_email, _limpar(p ->> 'notas', 1000),
            coalesce((p ->> 'aceita_regresso')::bool, false), coalesce((p ->> 'bloqueado')::bool, false))
    returning * into c;
  else
    -- quem não vê os contactos não os apaga sem querer: ficam como estavam
    update clientes
       set nome = v_nome,
           telemovel = case when _pode(e, 'clientes_contactos') then v_tel else telemovel end,
           email = case when _pode(e, 'clientes_contactos') then v_email else email end,
           notas = _limpar(p ->> 'notas', 1000),
           aceita_regresso = coalesce((p ->> 'aceita_regresso')::bool, aceita_regresso),
           bloqueado = coalesce((p ->> 'bloqueado')::bool, bloqueado)
     where id = v_id returning * into c;
    if not found then perform _erro('Cliente não encontrado.'); end if;
  end if;
  c.telemovel := _contacto(c.telemovel);
  c.email := _contacto(c.email);
  return to_jsonb(c);
exception
  when unique_violation then
    perform _erro('Já existe um cliente com esse telemóvel.', 'telemovel');
end $$;

-- Direito ao esquecimento (RGPD): apaga os dados pessoais e mantém os números.
create or replace function gestao_apagar_cliente(p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('clientes_apagar', 'Não tens permissão para apagar dados de clientes.');
begin
  update marcacoes set nome = 'Cliente apagado', telemovel = null, email = null, notas_cliente = null, ip_hash = null
   where cliente_id = p_id;
  update emails set para = 'apagado', dados = '{}' where cliente_id = p_id;
  update clientes set nome = 'Cliente apagado', telemovel = null, email = null, notas = null,
                      aceita_regresso = false
   where id = p_id;
end $$;

-- Serviços, equipa e definições -----------------------------------------
create or replace function gestao_catalogo() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir();
begin
  return jsonb_build_object(
    'servicos', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
                   'equipa', (select coalesce(jsonb_agg(se.equipa_id), '[]') from servicos_equipa se where se.servico_id = s.id))
                   order by s.ordem, s.nome), '[]') from servicos s),
    'equipa', (select coalesce(jsonb_agg((to_jsonb(x) - 'user_id' - 'recuperar_em'
                   - case when e.papel = 'dono' then '{}'::text[] else array['email', 'permissoes', 'acesso', 'convidado_em'] end)
                 || jsonb_build_object(
                 'tem_conta', x.user_id is not null,
                 'horarios', (select coalesce(jsonb_agg(jsonb_build_object('dia_semana', h.dia_semana,
                                'inicio', to_char(h.inicio, 'HH24:MI'), 'fim', to_char(h.fim, 'HH24:MI'))
                                order by h.dia_semana, h.inicio), '[]') from horarios h where h.equipa_id = x.id),
                 'servicos', (select coalesce(jsonb_agg(se.servico_id), '[]') from servicos_equipa se where se.equipa_id = x.id))
                 order by x.ordem, x.nome), '[]') from equipa x),
    'definicoes', (select to_jsonb(d) from definicoes d where d.id = 1)
  );
end $$;

create or replace function gestao_guardar_servico(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e    equipa := _exigir_pode('servicos', 'Não tens permissão para mudar serviços e preços.');
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  s    servicos;
begin
  if _limpar(p ->> 'nome', 80) is null then perform _erro('Falta o nome do serviço.', 'nome'); end if;
  if coalesce((p ->> 'duracao_min')::int, 0) not between 5 and 480 then perform _erro('A duração tem de ser entre 5 e 480 minutos.', 'duracao'); end if;
  if coalesce((p ->> 'preco_cent')::int, -1) < 0 then perform _erro('Confirma o preço.', 'preco'); end if;
  if v_id is null then
    insert into servicos (nome, descricao, categoria, duracao_min, preco_cent, destaque, ordem, ativo)
    values (_limpar(p ->> 'nome', 80), _limpar(p ->> 'descricao', 300), coalesce(_limpar(p ->> 'categoria', 40), 'Cabelo'),
            (p ->> 'duracao_min')::int, (p ->> 'preco_cent')::int, coalesce((p ->> 'destaque')::bool, false),
            coalesce((p ->> 'ordem')::int, (select coalesce(max(ordem), 0) + 10 from servicos)),
            coalesce((p ->> 'ativo')::bool, true))
    returning * into s;
  else
    update servicos
       set nome = _limpar(p ->> 'nome', 80), descricao = _limpar(p ->> 'descricao', 300),
           categoria = coalesce(_limpar(p ->> 'categoria', 40), categoria),
           duracao_min = (p ->> 'duracao_min')::int, preco_cent = (p ->> 'preco_cent')::int,
           destaque = coalesce((p ->> 'destaque')::bool, destaque),
           ordem = coalesce((p ->> 'ordem')::int, ordem),
           ativo = coalesce((p ->> 'ativo')::bool, ativo)
     where id = v_id returning * into s;
    if not found then perform _erro('Serviço não encontrado.'); end if;
  end if;
  if p ? 'equipa' then
    delete from servicos_equipa where servico_id = s.id;
    insert into servicos_equipa (servico_id, equipa_id)
    select s.id, x::uuid from jsonb_array_elements_text(p -> 'equipa') x
    on conflict do nothing;
  end if;
  return to_jsonb(s);
end $$;

-- Horário semanal de uma pessoa (vários períodos no mesmo dia = pausas).
create or replace function _guardar_horarios(p_equipa uuid, p_horarios jsonb) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare h jsonb;
begin
  delete from horarios where equipa_id = p_equipa;
  for h in select * from jsonb_array_elements(coalesce(p_horarios, '[]')) loop
    if (h ->> 'fim')::time <= (h ->> 'inicio')::time then
      perform _erro('Num dos dias o fim do horário é antes do início.', 'horario');
    end if;
    insert into horarios (equipa_id, dia_semana, inicio, fim)
    values (p_equipa, (h ->> 'dia_semana')::int, (h ->> 'inicio')::time, (h ->> 'fim')::time);
  end loop;
end $$;

-- Só o dono mexe na equipa: nome, email, cor, horário, serviços, permissões.
-- O papel de dono não se dá nem se tira na app: há um só dono.
create or replace function gestao_guardar_membro(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e       equipa := _exigir_dono();
  v_id    uuid := nullif(p ->> 'id', '')::uuid;
  v_email text := lower(_limpar(p ->> 'email', 254));
  x       equipa;
begin
  if _limpar(p ->> 'nome', 60) is null then perform _erro('Falta o nome.', 'nome'); end if;
  if v_email is not null and not _email_ok(v_email) then perform _erro('Confirma o email.', 'email'); end if;
  if v_id is null then
    insert into equipa (nome, papel, faz_cortes, cor, email, ordem, ativo, permissoes)
    values (_limpar(p ->> 'nome', 60), 'barbeiro',
            coalesce((p ->> 'faz_cortes')::bool, true), coalesce(nullif(p ->> 'cor', ''), '#FECC17'), v_email,
            coalesce((p ->> 'ordem')::int, (select coalesce(max(ordem), 0) + 10 from equipa)),
            coalesce((p ->> 'ativo')::bool, true),
            _limpar_permissoes(coalesce(p -> 'permissoes',
              '{"agenda_todos": true, "marcar_todos": true, "clientes_contactos": true, "clientes_editar": true, "cobrar": true}')))
    returning * into x;
  else
    select * into x from equipa where id = v_id for update;
    if not found then perform _erro('Pessoa da equipa não encontrada.'); end if;
    update equipa
       set nome = _limpar(p ->> 'nome', 60),
           faz_cortes = coalesce((p ->> 'faz_cortes')::bool, faz_cortes),
           cor = coalesce(nullif(p ->> 'cor', ''), cor),
           email = case when p ? 'email' then v_email else email end,
           user_id = case when p ? 'email' and v_email is distinct from email then null else user_id end,
           convidado_em = case when p ? 'email' and v_email is distinct from email then null else convidado_em end,
           ordem = coalesce((p ->> 'ordem')::int, ordem),
           -- o dono fica sempre ativo e com todas as permissões
           ativo = case when papel = 'dono' then true else coalesce((p ->> 'ativo')::bool, ativo) end,
           permissoes = case when papel <> 'dono' and p ? 'permissoes' then _limpar_permissoes(p -> 'permissoes') else permissoes end
     where id = v_id returning * into x;
  end if;
  if p ? 'horarios' then perform _guardar_horarios(x.id, p -> 'horarios'); end if;
  if p ? 'servicos' then
    delete from servicos_equipa where equipa_id = x.id;
    insert into servicos_equipa (servico_id, equipa_id)
    select y::uuid, x.id from jsonb_array_elements_text(p -> 'servicos') y
    on conflict do nothing;
  end if;
  return to_jsonb(x) - 'user_id' - 'recuperar_em';
exception
  when unique_violation then
    perform _erro('Já há outra pessoa da equipa com esse email.', 'email');
end $$;

-- Horários de qualquer pessoa, para quem tem a permissão "horários de todos" (o dono usa a ficha completa).
create or replace function gestao_guardar_horario(p_equipa uuid, p_horarios jsonb) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('horarios_todos', 'Não tens permissão para mudar horários.');
begin
  if not exists (select 1 from equipa where id = p_equipa) then perform _erro('Pessoa da equipa não encontrada.'); end if;
  perform _guardar_horarios(p_equipa, p_horarios);
end $$;

-- Acesso à app: o dono tira ou devolve (ex.: alguém que saiu). Quem fica sem acesso perde-o logo,
-- mesmo com a app aberta: todas as funções gestao_* deixam de lhe responder.
create or replace function gestao_acesso(p_equipa uuid, p_acesso bool) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_dono(); x equipa;
begin
  select * into x from equipa where id = p_equipa for update;
  if not found then perform _erro('Pessoa da equipa não encontrada.'); end if;
  if x.papel = 'dono' then perform _erro('O dono tem sempre acesso.', 'so_dono'); end if;
  update equipa set acesso = coalesce(p_acesso, false) where id = x.id returning * into x;
  return to_jsonb(x) - 'user_id' - 'recuperar_em';
end $$;

-- Antes de enviar um convite (só o dono). Devolve o que o email precisa e regista a data.
create or replace function gestao_preparar_convite(p_equipa uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_dono(); x equipa; c definicoes := _cfg();
begin
  select * into x from equipa where id = p_equipa for update;
  if not found then perform _erro('Pessoa da equipa não encontrada.'); end if;
  if x.papel = 'dono' then perform _erro('A conta do dono cria-se uma vez no painel da Supabase.', 'so_dono'); end if;
  if x.email is null then perform _erro('Põe primeiro o email da pessoa e guarda a ficha.', 'email'); end if;
  if not x.ativo then perform _erro('Esta pessoa está inativa. Ativa-a primeiro.', 'estado'); end if;
  if not x.acesso then perform _erro('Esta pessoa está sem acesso. Devolve-lhe o acesso primeiro.', 'estado'); end if;
  update equipa set convidado_em = now() where id = x.id;
  return jsonb_build_object('equipa_id', x.id, 'nome', x.nome, 'email', x.email, 'tem_conta', x.user_id is not null,
                            'de', e.nome, 'negocio', jsonb_build_object('nome', c.nome, 'site_url', c.site_url,
                            'morada', c.morada, 'telefone', c.telefone, 'email', c.email_contacto, 'fuso', c.fuso));
end $$;

create or replace function gestao_guardar_definicoes(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('regras', 'Não tens permissão para mudar as regras.'); d definicoes;
begin
  if nullif(p ->> 'avisar_equipa_email', '') is not null and not _email_ok(lower(btrim(p ->> 'avisar_equipa_email'))) then
    perform _erro('Confirma o email para avisos.', 'email');
  end if;
  update definicoes set
    nome                  = coalesce(_limpar(p ->> 'nome', 80), nome),
    telefone              = case when p ? 'telefone' then _limpar(p ->> 'telefone', 30) else telefone end,
    morada                = case when p ? 'morada' then _limpar(p ->> 'morada', 160) else morada end,
    email_contacto        = case when p ? 'email_contacto' then lower(_limpar(p ->> 'email_contacto', 254)) else email_contacto end,
    site_url              = case when p ? 'site_url' then _limpar(p ->> 'site_url', 200) else site_url end,
    passo_min             = coalesce((p ->> 'passo_min')::int, passo_min),
    antecedencia_min      = coalesce((p ->> 'antecedencia_min')::int, antecedencia_min),
    janela_dias           = coalesce((p ->> 'janela_dias')::int, janela_dias),
    cancelar_ate_horas    = coalesce((p ->> 'cancelar_ate_horas')::int, cancelar_ate_horas),
    max_marcacoes_futuras = coalesce((p ->> 'max_marcacoes_futuras')::int, max_marcacoes_futuras),
    lembrete_horas        = coalesce((p ->> 'lembrete_horas')::int, lembrete_horas),
    regresso_ativo        = coalesce((p ->> 'regresso_ativo')::bool, regresso_ativo),
    regresso_dias         = coalesce((p ->> 'regresso_dias')::int, regresso_dias),
    avaliacao_ativa       = coalesce((p ->> 'avaliacao_ativa')::bool, avaliacao_ativa),
    avaliacao_link        = case when p ? 'avaliacao_link' then _limpar(p ->> 'avaliacao_link', 300) else avaliacao_link end,
    avisar_equipa_email   = case when p ? 'avisar_equipa_email' then lower(_limpar(p ->> 'avisar_equipa_email', 254)) else avisar_equipa_email end,
    atualizado_em         = now()
  where id = 1 returning * into d;
  if d.avaliacao_ativa and d.avaliacao_link is null then
    perform _erro('Para pedir opiniões, põe o link da página da Google.', 'avaliacao_link');
  end if;
  return to_jsonb(d);
exception
  when check_violation then
    perform _erro('Há um valor fora dos limites. Confirma os números.', 'limites');
end $$;

-- Caixa do dia ----------------------------------------------------------
create or replace function gestao_caixa(p_dia date) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e  equipa := _exigir();
  c  definicoes := _cfg();
  d0 timestamptz := p_dia::timestamp at time zone c.fuso;
  d1 timestamptz := (p_dia + 1)::timestamp at time zone c.fuso;
  so_eu bool := not _pode(e, 'caixa_toda');
begin
  return jsonb_build_object(
    'vendas', (select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object(
                  'equipa', (select x.nome from equipa x where x.id = v.equipa_id),
                  'cliente', (select cl.nome from clientes cl where cl.id = v.cliente_id)) order by v.criado_em desc), '[]')
                 from vendas v where v.criado_em >= d0 and v.criado_em < d1 and (not so_eu or v.equipa_id = e.id)),
    'por_metodo', (select coalesce(jsonb_object_agg(t.metodo, t.total), '{}')
                     from (select v.metodo, sum(v.valor_cent) total from vendas v
                            where v.criado_em >= d0 and v.criado_em < d1 and not v.anulada
                              and (not so_eu or v.equipa_id = e.id) group by v.metodo) t),
    'total_cent', (select coalesce(sum(v.valor_cent), 0) from vendas v
                    where v.criado_em >= d0 and v.criado_em < d1 and not v.anulada and (not so_eu or v.equipa_id = e.id)),
    'previsto_cent', (select coalesce(sum(m.preco_cent), 0) from marcacoes m
                       where lower(m.periodo) >= d0 and lower(m.periodo) < d1 and m.estado in ('marcada','concluida')
                         and (not so_eu or m.equipa_id = e.id)),
    'marcacoes', (select coalesce(jsonb_agg(_marcacao_gestao(m) order by lower(m.periodo)), '[]')
                    from marcacoes m
                   where lower(m.periodo) >= d0 and lower(m.periodo) < d1 and m.estado <> 'cancelada'
                     and (not so_eu or m.equipa_id = e.id))
  );
end $$;

-- Relatórios --------------------------------------------------------------
create or replace function gestao_relatorio(p_de date, p_ate date, p_equipa uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  e   equipa := _exigir();
  c   definicoes := _cfg();
  d0  timestamptz;
  d1  timestamptz;
  v_eq uuid := case when _pode(e, 'relatorios_todos') then p_equipa else e.id end;
  r   jsonb;
begin
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then perform _erro('Intervalo de datas inválido.'); end if;
  d0 := p_de::timestamp at time zone c.fuso;
  d1 := (p_ate + 1)::timestamp at time zone c.fuso;

  create temp table if not exists _rel_m on commit drop as select * from marcacoes limit 0;
  truncate _rel_m;
  insert into _rel_m select * from marcacoes m
   where lower(m.periodo) >= d0 and lower(m.periodo) < d1 and (v_eq is null or m.equipa_id = v_eq);

  create temp table if not exists _rel_v on commit drop as select * from vendas limit 0;
  truncate _rel_v;
  insert into _rel_v select * from vendas v
   where v.criado_em >= d0 and v.criado_em < d1 and not v.anulada and (v_eq is null or v.equipa_id = v_eq);

  select jsonb_build_object(
    'de', p_de, 'ate', p_ate, 'equipa_id', v_eq,
    'totais', jsonb_build_object(
      'marcacoes',  (select count(*) from _rel_m where estado <> 'cancelada'),
      'concluidas', (select count(*) from _rel_m where estado = 'concluida'),
      'por_fazer',  (select count(*) from _rel_m where estado = 'marcada'),
      'faltas',     (select count(*) from _rel_m where estado = 'faltou'),
      'canceladas_cliente', (select count(*) from _rel_m where estado = 'cancelada' and cancelada_por = 'cliente'),
      'canceladas_equipa',  (select count(*) from _rel_m where estado = 'cancelada' and cancelada_por = 'equipa'),
      'online',     (select count(*) from _rel_m where estado <> 'cancelada' and origem = 'online'),
      'previsto_cent',   (select coalesce(sum(preco_cent), 0) from _rel_m where estado in ('marcada','concluida')),
      'registado_cent',  (select coalesce(sum(valor_cent), 0) from _rel_v),
      'servicos_cent',   (select coalesce(sum(valor_cent), 0) from _rel_v where tipo = 'servico'),
      'produtos_cent',   (select coalesce(sum(valor_cent), 0) from _rel_v where tipo <> 'servico'),
      'clientes',   (select count(distinct cliente_id) from _rel_m where estado in ('marcada','concluida')),
      'novos',      (select count(*) from (
                       select m.cliente_id from _rel_m m
                        where m.estado in ('marcada','concluida') and m.cliente_id is not null
                          and not exists (select 1 from marcacoes o
                                           where o.cliente_id = m.cliente_id and o.estado in ('marcada','concluida')
                                             and lower(o.periodo) < d0)
                        group by m.cliente_id) n),
      'antecedencia_horas', (select round(avg(extract(epoch from (lower(periodo) - criado_em)) / 3600)::numeric, 1)
                               from _rel_m where origem = 'online' and estado <> 'cancelada')
    ),
    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object(
                  'dia', g.d,
                  'marcacoes', (select count(*) from _rel_m m where m.estado <> 'cancelada'
                                  and (lower(m.periodo) at time zone c.fuso)::date = g.d),
                  'registado_cent', (select coalesce(sum(v.valor_cent), 0) from _rel_v v
                                       where (v.criado_em at time zone c.fuso)::date = g.d),
                  'previsto_cent', (select coalesce(sum(m.preco_cent), 0) from _rel_m m where m.estado in ('marcada','concluida')
                                      and (lower(m.periodo) at time zone c.fuso)::date = g.d)) order by g.d), '[]')
                 from (select generate_series(p_de, p_ate, interval '1 day')::date as d) g),
    'por_membro', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', x.id, 'nome', x.nome, 'cor', x.cor,
                     'marcacoes', (select count(*) from _rel_m m where m.equipa_id = x.id and m.estado <> 'cancelada'),
                     'faltas', (select count(*) from _rel_m m where m.equipa_id = x.id and m.estado = 'faltou'),
                     'registado_cent', (select coalesce(sum(v.valor_cent), 0) from _rel_v v where v.equipa_id = x.id),
                     'previsto_cent', (select coalesce(sum(m.preco_cent), 0) from _rel_m m where m.equipa_id = x.id and m.estado in ('marcada','concluida')),
                     'minutos_marcados', (select coalesce(sum(m.duracao_min), 0) from _rel_m m where m.equipa_id = x.id and m.estado <> 'cancelada'),
                     'minutos_horario', (
                        select coalesce(sum(extract(epoch from (h.fim - h.inicio)) / 60), 0)::int
                          from generate_series(p_de, p_ate, interval '1 day') g(d)
                          join horarios h on h.equipa_id = x.id and h.dia_semana = extract(dow from g.d)::int),
                     'minutos_bloqueados', (
                        select coalesce(sum(extract(epoch from (upper(t.per * b.periodo) - lower(t.per * b.periodo))) / 60), 0)::int
                          from (select tstzrange((g.d::date + h.inicio) at time zone c.fuso, (g.d::date + h.fim) at time zone c.fuso) per
                                  from generate_series(p_de, p_ate, interval '1 day') g(d)
                                  join horarios h on h.equipa_id = x.id and h.dia_semana = extract(dow from g.d)::int) t
                          join bloqueios b on (b.equipa_id is null or b.equipa_id = x.id) and b.periodo && t.per)
                   ) order by x.ordem, x.nome), '[]')
                    from equipa x where x.faz_cortes and (v_eq is null or x.id = v_eq)
                      and (x.ativo or exists (select 1 from _rel_m m where m.equipa_id = x.id))),
    'por_servico', (select coalesce(jsonb_agg(jsonb_build_object('servico', t.servico_nome, 'marcacoes', t.n, 'previsto_cent', t.p)
                       order by t.n desc, t.servico_nome), '[]')
                      from (select servico_nome, count(*) n, sum(preco_cent) p from _rel_m
                             where estado in ('marcada','concluida') group by servico_nome) t),
    'por_metodo', (select coalesce(jsonb_object_agg(t.metodo, t.total), '{}')
                     from (select metodo, sum(valor_cent) total from _rel_v group by metodo) t),
    'por_origem', (select coalesce(jsonb_object_agg(t.origem, t.n), '{}')
                     from (select origem, count(*) n from _rel_m where estado <> 'cancelada' group by origem) t),
    'mapa', (select coalesce(jsonb_agg(jsonb_build_object('dia_semana', t.dw, 'hora', t.hh, 'n', t.n)), '[]')
               from (select extract(dow from lower(periodo) at time zone c.fuso)::int dw,
                            extract(hour from lower(periodo) at time zone c.fuso)::int hh, count(*) n
                       from _rel_m where estado <> 'cancelada' group by 1, 2) t)
  ) into r;
  drop table if exists _rel_m;
  drop table if exists _rel_v;
  return r;
end $$;

-- Lista das marcações de um período (para exportar em CSV).
create or replace function gestao_exportar(p_de date, p_ate date) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('relatorios_todos', 'Não tens permissão para exportar.'); c definicoes := _cfg();
begin
  if p_ate < p_de or p_ate - p_de > 400 then perform _erro('Intervalo de datas inválido.'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'data', to_char(lower(m.periodo) at time zone c.fuso, 'YYYY-MM-DD'),
            'hora', to_char(lower(m.periodo) at time zone c.fuso, 'HH24:MI'),
            'barbeiro', (select x.nome from equipa x where x.id = m.equipa_id),
            'servico', m.servico_nome, 'minutos', m.duracao_min, 'preco', round(m.preco_cent / 100.0, 2),
            'cliente', m.nome, 'telemovel', _contacto(m.telemovel), 'email', _contacto(m.email),
            'estado', m.estado, 'origem', m.origem,
            'cobrado', round((select coalesce(sum(v.valor_cent), 0) from vendas v where v.marcacao_id = m.id and not v.anulada) / 100.0, 2))
            order by lower(m.periodo)), '[]')
            from marcacoes m
           where lower(m.periodo) >= p_de::timestamp at time zone c.fuso
             and lower(m.periodo) < (p_ate + 1)::timestamp at time zone c.fuso);
end $$;

create or replace function gestao_emails(p_limite int default 80) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('emails', 'Não tens permissão para ver os emails.');
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]')
            from (select id, tipo, para, estado, tentativas, erro, criado_em, enviado_em, enviar_depois, dados
                    from emails order by id desc limit greatest(1, least(coalesce(p_limite, 80), 300))) x);
end $$;

create or replace function gestao_reenviar_email(p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e equipa := _exigir_pode('emails', 'Não tens permissão para reenviar emails.');
begin
  if exists (select 1 from emails where id = p_id and tipo in ('convite', 'recuperar')) then
    perform _erro('Os convites reenviam-se na ficha da pessoa, em Mais → Equipa.', 'convite');
  end if;
  update emails set estado = 'pendente', erro = null, enviar_depois = now(), tentativas = 0 where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- Contas da equipa (só a função do servidor, com a chave secreta)
-- A função confirma o token de quem pede e passa aqui o id; daqui para a frente
-- é como se fosse essa pessoa a chamar (auth.uid()), com as mesmas regras.
-- ---------------------------------------------------------------------
create or replace function contas_convite(p_uid uuid, p_equipa uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);   -- versões antigas do auth.uid() leem esta
  return gestao_preparar_convite(p_equipa);
end $$;

-- Pedido de palavra-passe nova. Devolve null (sem dizer porquê) se o email não for de alguém
-- da equipa com acesso, ou se já pediu há menos de 2 minutos.
create or replace function contas_recuperar(p_email text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare x equipa; c definicoes := _cfg();
begin
  update equipa set recuperar_em = now()
   where lower(email) = lower(btrim(p_email)) and ativo and acesso
     and (recuperar_em is null or recuperar_em < now() - interval '2 minutes')
  returning * into x;
  if not found then return null; end if;
  return jsonb_build_object('equipa_id', x.id, 'nome', x.nome, 'email', x.email, 'tem_conta', x.user_id is not null,
                            'negocio', jsonb_build_object('nome', c.nome, 'site_url', c.site_url,
                            'morada', c.morada, 'telefone', c.telefone, 'email', c.email_contacto, 'fuso', c.fuso));
end $$;

-- Fica no registo de emails (sem o link, que é uma chave de entrada).
create or replace function contas_registar(p_tipo text, p_para text, p_nome text, p_ok bool, p_erro text default null) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  insert into emails (tipo, para, dados, estado, tentativas, erro, enviado_em)
  values (p_tipo, p_para, jsonb_build_object('nome', p_nome), case when p_ok then 'enviado' else 'erro' end, 1,
          left(p_erro, 500), case when p_ok then now() end);
end $$;

-- ---------------------------------------------------------------------
-- Envio de emails (só a função do servidor, com a chave secreta)
-- ---------------------------------------------------------------------
create or replace function emails_reclamar(p_limite int default 10) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare r jsonb;
begin
  -- lembretes e pedidos de opinião que já não fazem sentido
  update emails x set estado = 'ignorado', erro = 'a marcação mudou de estado'
    from marcacoes m
   where x.marcacao_id = m.id and x.estado = 'pendente'
     and ((x.tipo = 'lembrete' and (m.estado <> 'marcada' or lower(m.periodo) < now()))
       or (x.tipo = 'avaliacao' and m.estado <> 'concluida'));

  with fila as (
    select id from emails
     where (estado = 'pendente' and enviar_depois <= now())
        or (estado = 'a_enviar' and reclamado_em < now() - interval '10 minutes')
     order by id
     limit greatest(1, least(coalesce(p_limite, 10), 50))
     for update skip locked
  ), feito as (
    update emails x
       set estado = 'a_enviar', tentativas = x.tentativas + 1, reclamado_em = now(),
           dados = case when x.marcacao_id is not null and x.tipo <> 'regresso'
                        then x.dados || coalesce((select _marcacao_publica(m) from marcacoes m where m.id = x.marcacao_id), '{}')
                        else x.dados end
      from fila where x.id = fila.id
    returning x.id, x.tipo, x.para, x.dados
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'para', para, 'dados', dados) order by id), '[]')
    into r from feito;
  return r;
end $$;

create or replace function emails_resultado(p_id bigint, p_ok bool, p_erro text default null) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if p_ok then
    update emails set estado = 'enviado', enviado_em = now(), erro = null where id = p_id;
  else
    update emails
       set estado = case when tentativas >= 5 then 'erro' else 'pendente' end,
           erro = left(p_erro, 500),
           enviar_depois = now() + make_interval(mins => tentativas * tentativas)
     where id = p_id;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- O relógio: corre de minuto a minuto (pg_cron). Só põe emails na fila.
-- ---------------------------------------------------------------------
create or replace function tarefas_periodicas() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  c        definicoes := _cfg();
  v_agora  timestamp := now() at time zone c.fuso;
  n_lemb   int := 0;
  n_aval   int := 0;
  n_regr   int := 0;
  r        record;
begin
  -- 1. Lembretes: só para quem marcou com tempo (quem marcou há pouco já tem a confirmação fresca)
  for r in
    select m.id from marcacoes m
     where m.estado = 'marcada' and m.lembrete_em is null and m.email is not null
       and lower(m.periodo) > now() + interval '30 minutes'
       and lower(m.periodo) <= now() + make_interval(hours => c.lembrete_horas)
       and lower(m.periodo) - m.criado_em >= interval '6 hours'
     for update skip locked
  loop
    perform _enfileirar('lembrete', r.id);
    update marcacoes set lembrete_em = now() where id = r.id;
    n_lemb := n_lemb + 1;
  end loop;

  -- 2. Pedido de opinião na Google: uma vez por cliente, 2 h depois de um corte concluído
  if c.avaliacao_ativa and c.avaliacao_link is not null and extract(hour from v_agora) between 10 and 20 then
    for r in
      select distinct on (m.cliente_id) m.id, m.cliente_id from marcacoes m
        join clientes cl on cl.id = m.cliente_id
       where m.estado = 'concluida' and m.avaliacao_em is null and m.email is not null
         and upper(m.periodo) <= now() - interval '2 hours'
         and upper(m.periodo) >= now() - interval '2 days'
         and cl.pediu_avaliacao_em is null
       order by m.cliente_id, upper(m.periodo) desc
    loop
      perform _enfileirar('avaliacao', r.id);
      update marcacoes set avaliacao_em = now() where id = r.id;
      update clientes set pediu_avaliacao_em = now() where id = r.cliente_id;
      n_aval := n_aval + 1;
    end loop;
  end if;

  -- 3. "Está na hora do próximo corte": só a quem pediu, às 10h–18h, nunca mais de uma vez por ciclo
  if c.regresso_ativo and extract(hour from v_agora) between 10 and 18 then
    for r in
      select cl.id as cliente_id,
             (select m.id from marcacoes m where m.cliente_id = cl.id and m.estado in ('concluida','marcada')
                and upper(m.periodo) < now() order by lower(m.periodo) desc limit 1) as ultima_id
        from clientes cl
       where cl.aceita_regresso and not cl.bloqueado and cl.email is not null
         and (cl.ultimo_regresso_em is null or cl.ultimo_regresso_em < now() - make_interval(days => c.regresso_dias))
         and not exists (select 1 from marcacoes m where m.cliente_id = cl.id and m.estado = 'marcada' and lower(m.periodo) > now())
         and exists (select 1 from marcacoes m where m.cliente_id = cl.id and m.estado in ('concluida','marcada')
                       and upper(m.periodo) < now())
         and (select max(upper(m.periodo)) from marcacoes m where m.cliente_id = cl.id and m.estado in ('concluida','marcada')
                and upper(m.periodo) < now())
             between now() - interval '180 days' and now() - make_interval(days => c.regresso_dias)
       limit 50
    loop
      perform _enfileirar('regresso', r.ultima_id, now(), jsonb_build_object('dias', c.regresso_dias),
                          (select email from clientes where id = r.cliente_id));
      update clientes set ultimo_regresso_em = now() where id = r.cliente_id;
      n_regr := n_regr + 1;
    end loop;
  end if;

  return jsonb_build_object('lembretes', n_lemb, 'avaliacoes', n_aval, 'regressos', n_regr,
                            'pendentes', (select count(*) from emails where estado = 'pendente' and enviar_depois <= now()));
end $$;
