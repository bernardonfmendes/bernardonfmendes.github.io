-- Testes da agenda. Correm numa base de dados limpa (ver correr.sh).
-- Cada bloco falha com uma mensagem clara se alguma regra não se cumprir.
\set ON_ERROR_STOP on
set search_path = public, extensions;
set client_min_messages = warning;

create or replace function pg_temp.espera_erro(p_sql text, p_esperado text) returns void
language plpgsql as $$
declare v_hint text; v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_state = returned_sqlstate, v_msg = message_text;
    if p_esperado is not null and coalesce(v_hint, '') <> p_esperado and v_state <> p_esperado then
      raise exception 'esperava "%" mas veio hint=% estado=% (%) em: %', p_esperado, v_hint, v_state, v_msg, p_sql;
    end if;
    return;
  end;
  raise exception 'esperava o erro "%" mas correu bem: %', p_esperado, p_sql;
end $$;

create or replace function pg_temp.ok(p bool, p_msg text) returns void language plpgsql as $$
begin
  if p is distinct from true then raise exception 'FALHOU: %', p_msg; end if;
end $$;

-- Datas de teste: a próxima terça-feira daqui a pelo menos 2 dias, e o sábado e domingo seguintes
select set_config('t.ter', (select d::date::text from generate_series(current_date + 2, current_date + 9, interval '1 day') d
                            where extract(dow from d) = 2 limit 1), false);
select set_config('t.qua', (current_setting('t.ter')::date + 1)::text, false);
select set_config('t.sab', (current_setting('t.ter')::date + 4)::text, false);
select set_config('t.dom', (current_setting('t.ter')::date + 5)::text, false);
select set_config('t.miguel', '00000000-0000-4000-a000-000000000001', false);
select set_config('t.tomas',  '00000000-0000-4000-a000-000000000002', false);
select set_config('t.corte',  '00000000-0000-4000-b000-000000000001', false);  -- 20 min
select set_config('t.lavar',  '00000000-0000-4000-b000-000000000003', false);  -- 30 min
select set_config('t.brasao', '00000000-0000-4000-b000-000000000010', false);  -- 60 min

create or replace function pg_temp.hora(p_dia text, p_hhmm text) returns timestamptz language sql as $$
  select (p_dia::date + p_hhmm::time) at time zone 'Europe/Lisbon'
$$;

-- 0. A regra anti-sobreposição tem de existir fora da demonstração
do $$ begin
  perform pg_temp.ok(exists (select 1 from pg_constraint where conname = 'sem_sobreposicao'), 'regra sem_sobreposicao ativa');
end $$;

-- 1. Telemóveis ----------------------------------------------------------
do $$ begin
  perform pg_temp.ok(_tel('912 345 678') = '+351912345678', 'telemóvel com espaços');
  perform pg_temp.ok(_tel('00351 912345678') = '+351912345678', 'telemóvel com 00351');
  perform pg_temp.ok(_tel('+44 7700 900123') = '+447700900123', 'telemóvel estrangeiro');
  perform pg_temp.ok(_tel('abc') is null, 'telemóvel inválido');
  perform pg_temp.ok(_tel('12345') is null, 'telemóvel curto');
  perform pg_temp.ok(_email_ok('ana@gmail.com') and not _email_ok('ana@') and not _email_ok('ana gmail.com'), 'emails');
end $$;

-- 2. Catálogo e horas livres ---------------------------------------------------
do $$
declare c jsonb := publico_catalogo(); h jsonb;
begin
  perform pg_temp.ok(jsonb_array_length(c -> 'servicos') = 10, 'há 10 serviços');
  perform pg_temp.ok(jsonb_array_length(c -> 'equipa') = 2, 'há 2 barbeiros');
  h := publico_horas(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid, current_setting('t.ter')::date);
  perform pg_temp.ok(h -> 0 ->> 'hora' = '09:30', 'terça começa às 9h30, veio ' || (h -> 0 ->> 'hora'));
  perform pg_temp.ok(h -> -1 ->> 'hora' = '18:30', 'último corte de 20 min às 18h30, veio ' || (h -> -1 ->> 'hora'));
  perform pg_temp.ok(jsonb_array_length(h) = 30, 'terça com pausa das 13h30 às 15h: 15 começos de manhã e 15 à tarde, vieram ' || jsonb_array_length(h));
  perform pg_temp.ok(h @> '[{"hora":"13:00"}]' and not h @> '[{"hora":"13:15"}]', 'pausa: o corte de 20 min das 13h00 cabe antes da pausa, o das 13h15 já não');
  perform pg_temp.ok(not h @> '[{"hora":"14:00"}]' and h @> '[{"hora":"15:00"}]', 'pausa: nada às 14h00, volta às 15h00');
  h := publico_horas(current_setting('t.corte')::uuid, null, current_setting('t.ter')::date);
  perform pg_temp.ok(jsonb_array_length(h -> 0 -> 'equipa') = 2, 'tanto faz: os dois livres às 9h30');
  h := publico_horas(current_setting('t.corte')::uuid, null, current_setting('t.dom')::date);
  perform pg_temp.ok(jsonb_array_length(h) = 0, 'domingo fechado');
  h := publico_horas(current_setting('t.brasao')::uuid, null, current_setting('t.sab')::date);
  perform pg_temp.ok(h -> -1 ->> 'hora' = '12:00' and h -> 0 ->> 'hora' = '10:00', 'sábado 10h–13h: Brasão (60 min) das 10h00 às 12h00, veio ' || (h -> 0 ->> 'hora') || '–' || (h -> -1 ->> 'hora'));
  perform pg_temp.ok(publico_horas(current_setting('t.corte')::uuid, null, current_date + 400) = '[]', 'fora da janela de marcação');
  perform pg_temp.ok(publico_horas(current_setting('t.corte')::uuid, null, current_date - 1) = '[]', 'no passado');
end $$;

-- 3. Marcar ------------------------------------------------------------------
do $$
declare r jsonb; h jsonb;
begin
  r := publico_marcar(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid,
                      pg_temp.hora(current_setting('t.ter'), '10:00'),
                      'Ana Teste', '912 000 001', 'Ana@Exemplo.pt', 'Primeira vez', true);
  perform set_config('t.token1', r ->> 'token', false);
  perform pg_temp.ok(r ->> 'equipa' = 'Miguel Teixeira', 'marcada com o Miguel');
  perform pg_temp.ok(length(r ->> 'token') = 64, 'link secreto com 64 caracteres');
  perform pg_temp.ok((select count(*) from emails where tipo = 'confirmacao' and para = 'ana@exemplo.pt') = 1, 'confirmação na fila');
  perform pg_temp.ok((select count(*) from emails where tipo = 'aviso_equipa' and para = 'barbeariateixeira.oeiras+marcacoes@gmail.com'
                       and dados ->> 'acao' = 'nova' and dados ->> 'nome' = 'Ana Teste') = 1, 'aviso da marcação online no email da barbearia');
  perform pg_temp.ok((select aceita_regresso from clientes where telemovel = '+351912000001'), 'pediu lembrete de regresso');

  -- a mesma hora com o Miguel já não dá
  perform pg_temp.espera_erro(format('select publico_marcar(%L, %L, %L, %L, %L, %L)',
    current_setting('t.corte'), current_setting('t.miguel'), pg_temp.hora(current_setting('t.ter'), '10:00'),
    'Bruno', '912000002', 'bruno@exemplo.pt'), 'hora_ocupada');

  -- tanto faz: vai para o Tomás
  r := publico_marcar(current_setting('t.corte')::uuid, null, pg_temp.hora(current_setting('t.ter'), '10:00'),
                      'Bruno Teste', '912000002', 'bruno@exemplo.pt');
  perform pg_temp.ok(r ->> 'equipa' = 'Tomás Figueiredo', 'tanto faz → Tomás, veio ' || (r ->> 'equipa'));

  -- 10h00 desaparece do Miguel e aparece 10h20 (logo a seguir ao corte)
  h := publico_horas(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid, current_setting('t.ter')::date);
  perform pg_temp.ok(not h @> '[{"hora":"10:00"}]', '10h00 do Miguel ocupada');
  perform pg_temp.ok(h @> '[{"hora":"10:20"}]', '10h20 oferecida (encostada ao corte anterior)');
  perform pg_temp.ok(not h @> '[{"hora":"09:45"}]', '9h45 (20 min) bate no corte das 10h00');
  h := publico_horas(current_setting('t.lavar')::uuid, current_setting('t.miguel')::uuid, current_setting('t.ter')::date);
  perform pg_temp.ok(h @> '[{"hora":"09:30"}]', '9h30 + 30 min acaba às 10h00 em ponto: cabe');
  perform pg_temp.ok(not h @> '[{"hora":"09:45"}]', '9h45 + 30 min não cabe');
end $$;

-- 4. Bloqueios ------------------------------------------------------------------
do $$
declare h jsonb; d jsonb;
begin
  insert into bloqueios (equipa_id, periodo, motivo)
  values (current_setting('t.miguel')::uuid,
          tstzrange(pg_temp.hora(current_setting('t.ter'), '12:00'), pg_temp.hora(current_setting('t.ter'), '13:00')), 'Almoço');
  h := publico_horas(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid, current_setting('t.ter')::date);
  perform pg_temp.ok(not h @> '[{"hora":"12:00"}]' and not h @> '[{"hora":"12:30"}]', 'almoço bloqueado');
  perform pg_temp.ok(not h @> '[{"hora":"11:45"}]', '11h45 + 20 min entra no almoço');
  perform pg_temp.ok(h @> '[{"hora":"13:00"}]', '13h00 livre outra vez');
  h := publico_horas(current_setting('t.corte')::uuid, current_setting('t.tomas')::uuid, current_setting('t.ter')::date);
  perform pg_temp.ok(h @> '[{"hora":"12:00"}]', 'o almoço do Miguel não bloqueia o Tomás');

  insert into bloqueios (equipa_id, periodo, motivo)
  values (null, tstzrange(pg_temp.hora(current_setting('t.qua'), '00:00'), pg_temp.hora(current_setting('t.qua'), '23:59')), 'Feriado');
  d := publico_dias(current_setting('t.corte')::uuid, null, current_setting('t.ter')::date, current_setting('t.sab')::date);
  perform pg_temp.ok(d -> 'dias' ? current_setting('t.ter'), 'terça tem vagas');
  perform pg_temp.ok(not (d -> 'dias' ? current_setting('t.qua')), 'quarta fechada (feriado)');
  perform pg_temp.ok(d -> 'dias' ? current_setting('t.sab'), 'sábado tem vagas');
end $$;

-- 5. Ver, remarcar e cancelar pelo link -------------------------------------------
do $$
declare r jsonb;
begin
  r := publico_ver(current_setting('t.token1'));
  perform pg_temp.ok((r ->> 'pode_alterar')::bool, 'pode alterar (faltam mais de 2 h)');
  r := publico_remarcar(current_setting('t.token1'), pg_temp.hora(current_setting('t.ter'), '15:00'), current_setting('t.miguel')::uuid);
  perform pg_temp.ok((r ->> 'inicio')::timestamptz = pg_temp.hora(current_setting('t.ter'), '15:00'), 'mudou para as 15h00');
  perform pg_temp.ok((select count(*) from emails where tipo = 'alteracao') = 1, 'email de alteração na fila');
  -- a hora antiga ficou livre
  perform pg_temp.ok(publico_horas(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid, current_setting('t.ter')::date)
                     @> '[{"hora":"10:00"}]', '10h00 livre depois de mudar');
  r := publico_cancelar(current_setting('t.token1'));
  perform pg_temp.ok(r ->> 'estado' = 'cancelada' and r ->> 'cancelada_por' = 'cliente', 'cancelada pelo cliente');
  perform pg_temp.espera_erro(format('select publico_cancelar(%L)', current_setting('t.token1')), 'estado');
  perform pg_temp.espera_erro('select publico_ver(''abc'')', 'token');
  perform pg_temp.espera_erro(format('select publico_ver(%L)', repeat('0', 64)), 'token');
  -- limite de 1 h: daqui a 50 min já não se cancela online
  insert into marcacoes (equipa_id, periodo, servico_nome, preco_cent, duracao_min, nome, token)
  values (current_setting('t.tomas')::uuid, tstzrange(now() + interval '50 minutes', now() + interval '70 minutes'),
          'Corte', 1700, 20, 'Tardio', repeat('a', 64));
  perform pg_temp.espera_erro(format('select publico_cancelar(%L)', repeat('a', 64)), 'tarde');
end $$;

-- 6. Limites e clientes bloqueados ------------------------------------------------------
do $$
begin
  perform publico_marcar(current_setting('t.corte')::uuid, null, pg_temp.hora(current_setting('t.sab'), '10:00'), 'Carla', '913000003', 'carla@exemplo.pt');
  perform publico_marcar(current_setting('t.corte')::uuid, null, pg_temp.hora(current_setting('t.sab'), '10:30'), 'Carla', '913000003', 'carla@exemplo.pt');
  perform publico_marcar(current_setting('t.corte')::uuid, null, pg_temp.hora(current_setting('t.sab'), '11:00'), 'Carla', '913000003', 'carla@exemplo.pt');
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:30'), 'Carla', '913000003', 'carla@exemplo.pt'), 'limite');
  update clientes set bloqueado = true where telemovel = '+351912000002';
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:30'), 'Bruno', '912000002', 'bruno@exemplo.pt'), 'bloqueado');
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:30'), 'D', '914000004', 'd@exemplo.pt'), 'nome');
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:30'), 'Diana', '123', 'd@exemplo.pt'), 'telemovel');
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:30'), 'Diana', '914000004', 'diana'), 'email');
  -- hora que não está na grelha nem encostada a nada
  perform pg_temp.espera_erro(format('select publico_marcar(%L, null, %L, %L, %L, %L)', current_setting('t.corte'),
    pg_temp.hora(current_setting('t.sab'), '11:37'), 'Diana', '914000004', 'd@exemplo.pt'), 'hora_ocupada');
end $$;

-- 7. Lembretes, opinião e envio ---------------------------------------------------------------
do $$
declare r jsonb; lote jsonb; v_id uuid;
begin
  -- marcada há 3 dias para daqui a 20 h → recebe lembrete
  insert into marcacoes (equipa_id, periodo, servico_nome, preco_cent, duracao_min, nome, email, criado_em)
  values (current_setting('t.miguel')::uuid, tstzrange(now() + interval '20 hours', now() + interval '20 hours 20 minutes'),
          'Corte', 1700, 20, 'Eva', 'eva@exemplo.pt', now() - interval '3 days')
  returning id into v_id;
  r := tarefas_periodicas();
  perform pg_temp.ok((r ->> 'lembretes')::int = 1, 'um lembrete posto na fila, vieram ' || (r ->> 'lembretes'));
  r := tarefas_periodicas();
  perform pg_temp.ok((r ->> 'lembretes')::int = 0, 'o lembrete não se repete');

  lote := emails_reclamar(50);
  perform pg_temp.ok(jsonb_array_length(lote) >= 5, 'emails reclamados para enviar');
  perform pg_temp.ok(emails_reclamar(50) = '[]', 'não se reclamam duas vezes');
  perform emails_resultado((lote -> 0 ->> 'id')::bigint, true);
  perform emails_resultado((lote -> 1 ->> 'id')::bigint, false, 'smtp em baixo');
  perform pg_temp.ok((select estado from emails where id = (lote -> 0 ->> 'id')::bigint) = 'enviado', 'marcado como enviado');
  perform pg_temp.ok((select estado from emails where id = (lote -> 1 ->> 'id')::bigint) = 'pendente', 'erro volta à fila');

  -- lembrete de uma marcação entretanto cancelada fica por enviar
  update marcacoes set lembrete_em = null where id = v_id;
  delete from emails where tipo = 'lembrete';
  perform tarefas_periodicas();
  update marcacoes set estado = 'cancelada' where id = v_id;
  perform emails_reclamar(50);
  perform pg_temp.ok((select estado from emails where tipo = 'lembrete') = 'ignorado', 'lembrete de marcação cancelada ignorado');
end $$;

-- 8. Segurança: o público não chega às tabelas nem às funções internas ---------------------------
set role anon;
do $$
begin
  perform pg_temp.ok(jsonb_array_length(publico_catalogo() -> 'servicos') = 10, 'anónimo vê o catálogo');
  perform pg_temp.espera_erro('select * from marcacoes', '42501');
  perform pg_temp.espera_erro('select * from clientes', '42501');
  perform pg_temp.espera_erro('select _enfileirar(''lembrete'', null)', '42501');
  perform pg_temp.espera_erro('select gestao_agenda(current_date, current_date)', '42501');
  perform pg_temp.espera_erro('select emails_reclamar(10)', '42501');
  perform pg_temp.espera_erro('select tarefas_periodicas()', '42501');
end $$;
reset role;

-- 9. A app: entrada pelo email, papéis e permissões ---------------------------------------------
update equipa set email = 'miguel@exemplo.pt' where id = '00000000-0000-4000-a000-000000000001';
update equipa set email = 'tomas@exemplo.pt'  where id = '00000000-0000-4000-a000-000000000002';

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","email":"estranho@exemplo.pt"}', false);
do $$ begin
  perform pg_temp.espera_erro('select gestao_eu()', 'sem_acesso');
  perform pg_temp.espera_erro('select * from clientes', '42501');
end $$;

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","email":"tomas@exemplo.pt"}', false);
do $$
declare r jsonb; v_id uuid;
begin
  r := gestao_eu();
  perform pg_temp.ok(r ->> 'papel' = 'barbeiro' and r ->> 'nome' = 'Tomás Figueiredo', 'Tomás entra como barbeiro');
  perform pg_temp.ok((r -> 'permissoes' ->> 'marcar_todos')::bool and not (r -> 'permissoes' ->> 'caixa_toda')::bool,
                     'Tomás tem as permissões de barbeiro');
  perform pg_temp.espera_erro(format('select gestao_guardar_servico(%L)', '{"nome":"X","duracao_min":20,"preco_cent":100}'), 'sem_permissao');
  perform pg_temp.espera_erro('select gestao_emails()', 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_bloquear(%L)', jsonb_build_object('equipa_id', null,
    'inicio', pg_temp.hora(current_setting('t.ter'), '16:00'), 'fim', pg_temp.hora(current_setting('t.ter'), '17:00'))), 'sem_permissao');
  perform pg_temp.espera_erro('select gestao_preparar_convite(''00000000-0000-4000-a000-000000000002'')', 'so_dono');
  perform pg_temp.ok((select x -> 'email' from jsonb_array_elements(gestao_catalogo() -> 'equipa') x limit 1) is null,
                     'só o dono vê os emails e as permissões da equipa');
  r := gestao_bloquear(jsonb_build_object('equipa_id', current_setting('t.tomas'),
    'inicio', pg_temp.hora(current_setting('t.ter'), '16:00'), 'fim', pg_temp.hora(current_setting('t.ter'), '17:00'), 'motivo', 'Consulta'));
  perform pg_temp.ok(r ->> 'motivo' = 'Consulta', 'Tomás bloqueia a sua agenda');
  -- relatório do Tomás é sempre só dele
  r := gestao_relatorio(current_date - 30, current_date + 30, current_setting('t.miguel')::uuid);
  perform pg_temp.ok(r ->> 'equipa_id' = current_setting('t.tomas'), 'relatório do barbeiro fica só com ele');
  -- tempo real: só as colunas sem dados do cliente, só leitura
  perform pg_temp.ok((select count(id) from marcacoes) > 0, 'equipa lê marcações (tempo real)');
  perform pg_temp.espera_erro('select telemovel from marcacoes', '42501');
  perform pg_temp.espera_erro('update marcacoes set nome = ''x''', '42501');
end $$;

select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","email":"miguel@exemplo.pt"}', false);
do $$
declare r jsonb; m jsonb; v_m uuid;
begin
  r := gestao_eu();
  perform pg_temp.ok(r ->> 'papel' = 'dono', 'Miguel entra como dono');
  -- marcação ao balcão, fora do horário, forçada
  m := gestao_marcar(jsonb_build_object('servico_id', current_setting('t.corte'), 'equipa_id', current_setting('t.miguel'),
        'inicio', pg_temp.hora(current_setting('t.ter'), '19:30'), 'nome', 'Fábio Balcão', 'telemovel', '915000005', 'forcar', true));
  perform pg_temp.ok(m ->> 'origem' = 'balcao', 'marcação ao balcão');
  v_m := (m ->> 'id')::uuid;
  perform pg_temp.espera_erro(format('select gestao_marcar(%L)', jsonb_build_object('servico_id', current_setting('t.corte'),
        'equipa_id', current_setting('t.miguel'), 'inicio', pg_temp.hora(current_setting('t.ter'), '19:40'),
        'nome', 'Outro', 'forcar', true)), 'hora_ocupada');
  perform pg_temp.espera_erro(format('select gestao_marcar(%L)', jsonb_build_object('servico_id', current_setting('t.corte'),
        'equipa_id', current_setting('t.miguel'), 'inicio', pg_temp.hora(current_setting('t.ter'), '19:30'),
        'nome', 'Outro')), 'hora_ocupada');
  -- mudar para as 11h00 e mudar de serviço
  m := gestao_atualizar(jsonb_build_object('id', v_m, 'inicio', pg_temp.hora(current_setting('t.ter'), '11:00'), 'servico_id', current_setting('t.lavar')));
  perform pg_temp.ok((m ->> 'duracao_min')::int = 30 and m ->> 'servico' = 'Corte e lavagem', 'serviço e duração mudaram');
  -- cobrar
  m := gestao_cobrar(jsonb_build_object('marcacao_id', v_m, 'valor_cent', 1900, 'metodo', 'mbway',
        'produtos', jsonb_build_array(jsonb_build_object('descricao', 'Pomada', 'valor_cent', 1200))));
  perform pg_temp.ok(m ->> 'estado' = 'concluida' and (m ->> 'pago_cent')::int = 3100, 'cobrado 19 € + 12 € de pomada');
  perform pg_temp.espera_erro(format('select gestao_cobrar(%L)', jsonb_build_object('marcacao_id', v_m, 'valor_cent', 1900)), 'cobrada');
  -- faltou e voltar atrás
  m := gestao_estado(v_m, 'faltou');
  perform pg_temp.ok(m ->> 'estado' = 'faltou', 'faltou');
  -- relatório
  r := gestao_relatorio(current_date, current_date + 10, null);
  perform pg_temp.ok((r -> 'totais' ->> 'registado_cent')::int = 3100, 'relatório soma o que se cobrou');
  perform pg_temp.ok((r -> 'totais' ->> 'faltas')::int = 1, 'relatório conta a falta');
  perform pg_temp.ok(jsonb_array_length(r -> 'por_membro') = 2, 'relatório por barbeiro');
  r := gestao_caixa(current_date);
  perform pg_temp.ok((r ->> 'total_cent')::int = 3100, 'caixa de hoje = 31 €');
  -- serviços e equipa
  r := gestao_guardar_servico(jsonb_build_object('nome', 'Sobrancelha', 'duracao_min', 10, 'preco_cent', 500,
        'categoria', 'Barba', 'equipa', jsonb_build_array(current_setting('t.tomas'))));
  perform pg_temp.ok((select jsonb_array_length(x -> 'equipa') from jsonb_array_elements(gestao_catalogo() -> 'servicos') x
                      where x ->> 'id' = r ->> 'id') = 1, 'serviço novo só do Tomás');
  r := gestao_guardar_membro(jsonb_build_object('id', current_setting('t.miguel'), 'nome', 'Miguel Teixeira',
        'papel', 'barbeiro', 'ativo', false, 'permissoes', '{}'::jsonb));
  perform pg_temp.ok(r ->> 'papel' = 'dono' and (r ->> 'ativo')::bool, 'o dono não perde o papel nem fica inativo pela app');
  perform pg_temp.espera_erro('select gestao_preparar_convite(''00000000-0000-4000-a000-000000000001'')', 'so_dono');
  r := gestao_guardar_membro(jsonb_build_object('id', current_setting('t.tomas'), 'nome', 'Tomás Figueiredo',
        'horarios', jsonb_build_array(jsonb_build_object('dia_semana', 2, 'inicio', '10:00', 'fim', '13:00'),
                                      jsonb_build_object('dia_semana', 2, 'inicio', '14:00', 'fim', '19:00'))));
  perform pg_temp.ok((select jsonb_array_length(x -> 'horarios') from jsonb_array_elements(gestao_catalogo() -> 'equipa') x
                      where x ->> 'id' = current_setting('t.tomas')) = 2, 'horário do Tomás com pausa');
  r := gestao_catalogo();
  perform pg_temp.ok(jsonb_array_length(r -> 'servicos') = 11, 'catálogo da app com o serviço novo');
  -- clientes
  r := gestao_clientes('912');
  perform pg_temp.ok(jsonb_array_length(r) >= 2, 'procurar clientes pelo telemóvel');
  r := gestao_cliente((gestao_clientes('915000005') -> 0 ->> 'id')::uuid);
  perform pg_temp.ok((r ->> 'faltas')::int = 1 and (r ->> 'gasto_cent')::int = 3100, 'ficha do cliente');
  perform gestao_apagar_cliente((r ->> 'id')::uuid);
  r := gestao_cliente((r ->> 'id')::uuid);
  perform pg_temp.ok(r ->> 'nome' = 'Cliente apagado' and r ->> 'telemovel' is null
                     and not exists (select 1 from jsonb_array_elements(r -> 'historico') h where h ->> 'nome' = 'Fábio Balcão'),
                     'cliente apagado (RGPD)');
  -- definições
  r := gestao_guardar_definicoes('{"passo_min": 20, "avisar_equipa_email": "barbearia@exemplo.pt"}');
  perform pg_temp.ok((r ->> 'passo_min')::int = 20, 'passo mudou para 20 min');
  perform pg_temp.espera_erro('select gestao_guardar_definicoes(''{"passo_min": 2}'')', 'limites');
  perform pg_temp.espera_erro('select gestao_guardar_definicoes(''{"avaliacao_ativa": true}'')', 'avaliacao_link');
  r := gestao_agenda(current_setting('t.ter')::date, current_setting('t.ter')::date);
  perform pg_temp.ok(jsonb_array_length(r -> 'marcacoes') >= 3 and jsonb_array_length(r -> 'bloqueios') >= 2, 'agenda do dia');
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- 9b. Colaboradores e permissões à escolha do dono ------------------------------------------------
do $$ begin
  perform pg_temp.espera_erro('insert into equipa (nome, papel) values (''Outro dono'', ''dono'')', '23505');
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","email":"miguel@exemplo.pt"}', false);
do $$
declare r jsonb;
begin
  -- a Ana (receção) entra sem nenhuma permissão
  r := gestao_guardar_membro(jsonb_build_object('nome', 'Ana Receção', 'email', 'Ana@Exemplo.pt', 'faz_cortes', false,
        'papel', 'dono', 'permissoes', '{"inventada": true}'::jsonb));
  perform pg_temp.ok(r ->> 'papel' = 'barbeiro' and not (r -> 'permissoes' ? 'inventada')
                     and not exists (select 1 from jsonb_each_text(r -> 'permissoes') x where x.value = 'true')
                     and (select count(*) from jsonb_object_keys(r -> 'permissoes')) = 14,
                     'colaboradora nova sem permissões e sem ser dona');
  perform set_config('t.ana', r ->> 'id', false);
  perform pg_temp.espera_erro(format('select gestao_guardar_membro(%L)', jsonb_build_object('id', r ->> 'id', 'nome', 'Ana Receção',
        'email', 'tomas@exemplo.pt')), 'email');
  r := gestao_preparar_convite((r ->> 'id')::uuid);
  perform pg_temp.ok(r ->> 'email' = 'ana@exemplo.pt' and r -> 'negocio' ->> 'nome' is not null, 'convite preparado pelo dono');
  perform pg_temp.ok((select x ->> 'convidado_em' from jsonb_array_elements(gestao_catalogo() -> 'equipa') x
                      where x ->> 'id' = current_setting('t.ana')) is not null, 'data do convite guardada');
end $$;

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","email":"ana@exemplo.pt"}', false);
do $$
declare r jsonb;
begin
  r := gestao_eu();
  perform pg_temp.ok(r ->> 'nome' = 'Ana Receção' and not (r -> 'permissoes' ->> 'agenda_todos')::bool, 'a Ana entra sem permissões');
  r := gestao_agenda(current_setting('t.ter')::date, current_setting('t.ter')::date);
  perform pg_temp.ok(jsonb_array_length(r -> 'equipa') = 1 and jsonb_array_length(r -> 'marcacoes') = 0,
                     'sem «ver a agenda de todos» só vê a sua coluna');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(gestao_clientes('')) x where x ->> 'telemovel' is not null) = 0,
                     'sem «contactos» não vê telemóveis');
  perform pg_temp.ok(jsonb_array_length(gestao_clientes('912')) = 0, 'sem «contactos» não procura por telemóvel');
  perform pg_temp.espera_erro(format('select gestao_marcar(%L)', jsonb_build_object('servico_id', current_setting('t.corte'),
        'equipa_id', current_setting('t.tomas'), 'inicio', pg_temp.hora(current_setting('t.qua'), '10:00'), 'nome', 'X')), 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_venda(%L)', '{"descricao":"Pomada","valor_cent":1200}'), 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_guardar_cliente(%L)', '{"nome":"Novo"}'), 'sem_permissao');
  perform pg_temp.espera_erro('select gestao_guardar_definicoes(''{"passo_min": 15}'')', 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_guardar_horario(%L, %L)', current_setting('t.tomas'), '[]'), 'sem_permissao');
  perform pg_temp.espera_erro('select gestao_exportar(current_date, current_date)', 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_apagar_cliente(%L)', gestao_clientes('') -> 0 ->> 'id'), 'sem_permissao');
  r := gestao_relatorio(current_date - 30, current_date + 30, current_setting('t.tomas')::uuid);
  perform pg_temp.ok(r ->> 'equipa_id' = current_setting('t.ana'), 'sem «relatórios de todos» só vê os seus números');
  r := gestao_caixa(current_date);
  perform pg_temp.ok((r ->> 'total_cent')::int = 0, 'sem «caixa toda» só vê as suas vendas');
  perform pg_temp.ok((select count(id) from marcacoes) = 0, 'tempo real: sem «agenda de todos» não recebe as dos outros');
end $$;

select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","email":"miguel@exemplo.pt"}', false);
do $$ begin
  perform gestao_guardar_membro(jsonb_build_object('id', current_setting('t.ana'), 'nome', 'Ana Receção',
        'permissoes', '{"agenda_todos": true, "clientes_contactos": true, "regras": true, "horarios_todos": true}'::jsonb));
end $$;

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","email":"ana@exemplo.pt"}', false);
do $$
declare r jsonb;
begin
  r := gestao_agenda(current_setting('t.ter')::date, current_setting('t.ter')::date);
  perform pg_temp.ok(jsonb_array_length(r -> 'marcacoes') > 0, 'com «ver a agenda de todos» vê as marcações dos barbeiros');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(gestao_clientes('')) x where x ->> 'telemovel' is not null) > 0,
                     'com «contactos» vê os telemóveis');
  perform gestao_guardar_horario(current_setting('t.tomas')::uuid,
    '[{"dia_semana": 2, "inicio": "10:00", "fim": "13:00"}, {"dia_semana": 2, "inicio": "14:00", "fim": "19:00"}]');
  perform pg_temp.ok((select jsonb_array_length(x -> 'horarios') from jsonb_array_elements(gestao_catalogo() -> 'equipa') x
                      where x ->> 'id' = current_setting('t.tomas')) = 2, 'com «horários de todos» muda o horário do Tomás');
  perform gestao_guardar_definicoes('{"passo_min": 15}');
  perform pg_temp.espera_erro(format('select gestao_marcar(%L)', jsonb_build_object('servico_id', current_setting('t.corte'),
        'equipa_id', current_setting('t.tomas'), 'inicio', pg_temp.hora(current_setting('t.qua'), '10:00'), 'nome', 'X')), 'sem_permissao');
  perform pg_temp.espera_erro(format('select gestao_guardar_membro(%L)', jsonb_build_object('id', current_setting('t.ana'),
        'nome', 'Ana', 'permissoes', '{"emails": true}'::jsonb)), 'so_dono');
  perform pg_temp.ok((select count(id) from marcacoes) > 0, 'tempo real com «agenda de todos»');
end $$;

select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","email":"miguel@exemplo.pt"}', false);
do $$ begin
  perform gestao_acesso(current_setting('t.ana')::uuid, false);
  perform pg_temp.espera_erro('select gestao_acesso(''00000000-0000-4000-a000-000000000001'', false)', 'so_dono');
end $$;
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","email":"ana@exemplo.pt"}', false);
do $$ begin
  perform pg_temp.espera_erro('select gestao_eu()', 'sem_acesso');
  perform pg_temp.ok((select count(id) from marcacoes) = 0, 'sem acesso deixa de receber o tempo real');
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- Contas: convite e palavra-passe nova (a função do servidor) --------------------------------------
do $$
declare r jsonb;
begin
  perform pg_temp.ok(contas_recuperar('ANA@exemplo.pt') is null, 'sem acesso não recebe link');
  update equipa set acesso = true where id = current_setting('t.ana')::uuid;
  r := contas_recuperar(' ANA@exemplo.pt ');
  perform pg_temp.ok(r ->> 'nome' = 'Ana Receção' and (r ->> 'tem_conta')::bool, 'pedido de palavra-passe nova');
  perform pg_temp.ok(contas_recuperar('ana@exemplo.pt') is null, 'segundo pedido logo a seguir fica sem resposta');
  perform pg_temp.ok(contas_recuperar('ninguem@exemplo.pt') is null, 'email que não é da equipa: sem resposta');
  r := contas_convite('33333333-3333-4333-8333-333333333333', current_setting('t.ana')::uuid);
  perform pg_temp.ok(r ->> 'email' = 'ana@exemplo.pt', 'convite pela função do servidor, em nome do dono');
  perform pg_temp.espera_erro(format('select contas_convite(%L, %L)', '22222222-2222-4222-8222-222222222222', current_setting('t.ana')), 'so_dono');
  perform set_config('request.jwt.claims', '', false);
  perform contas_registar('convite', 'ana@exemplo.pt', 'Ana Receção', true);
  perform pg_temp.ok(exists (select 1 from emails where tipo = 'convite' and estado = 'enviado' and not dados ? 'link'),
                     'convite no registo de emails, sem o link');
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","email":"miguel@exemplo.pt"}', false);
do $$ begin
  perform pg_temp.espera_erro(format('select gestao_reenviar_email(%s)',
    (select x ->> 'id' from jsonb_array_elements(gestao_emails()) x where x ->> 'tipo' = 'convite' limit 1)), 'convite');
end $$;
reset role;
select set_config('request.jwt.claims', '', false);
do $$ begin
  set local role anon;
  perform pg_temp.espera_erro('select contas_recuperar(''ana@exemplo.pt'')', '42501');
end $$;

-- 10. Mudança de hora (fim de março): segunda 13h00 em Lisboa = 12h00 UTC ----------------------
do $$
declare v_seg date; h jsonb;
begin
  v_seg := (select d::date from generate_series(date '2027-03-28', date '2027-04-04', interval '1 day') d where extract(dow from d) = 1 limit 1);
  h := (select jsonb_agg(v.hora order by v.hora) from _vagas(current_setting('t.corte')::uuid, current_setting('t.miguel')::uuid, v_seg, null, false) v);
  perform pg_temp.ok((h ->> 0)::timestamptz = timestamptz '2027-03-29 12:00:00+00', 'hora de verão: 13h00 Lisboa = 12h00 UTC, veio ' || (h ->> 0));
end $$;

select 'TODOS OS TESTES PASSARAM' as resultado;
