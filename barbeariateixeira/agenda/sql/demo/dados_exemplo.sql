-- Só para o modo demonstração: clientes e marcações inventados à volta de hoje,
-- para a agenda, a caixa e os relatórios terem que mostrar. Nunca correr na Supabase.
set search_path = public, extensions;

-- Contas de demonstração (entrar como Miguel ou como Tomás)
update equipa set user_id = 'd0000000-0000-4000-a000-000000000001', email = 'miguel@demo.pt' where id = '00000000-0000-4000-a000-000000000001';
update equipa set user_id = 'd0000000-0000-4000-a000-000000000002', email = 'tomas@demo.pt'  where id = '00000000-0000-4000-a000-000000000002';
update definicoes set avisar_equipa_email = 'barbeariateixeira.oeiras+marcacoes@gmail.com',
                      avaliacao_ativa = true,
                      avaliacao_link = 'https://www.google.com/maps/search/?api=1&query=Barbearia%20Teixeira%20Oeiras'
 where id = 1;

do $$
declare
  prim text[] := array['João','Tiago','Rui','Pedro','André','Diogo','Ricardo','Miguel','Bruno','Hugo','Nuno','Gonçalo',
    'Francisco','Duarte','Rodrigo','Tomás','Afonso','Martim','Vasco','Henrique','Carlos','Paulo','Jorge','Luís','Fábio',
    'Sérgio','Rafael','Leonardo','Gabriel','Salvador','Simão','Lourenço','Manuel','José','Daniel','Filipe','Marco',
    'Samuel','David','Alexandre','Bernardo','Guilherme','Vicente','Santiago','Mateus','Dinis'];
  apel text[] := array['Almeida','Ferreira','Santos','Costa','Martins','Pereira','Sousa','Rodrigues','Carvalho','Lopes',
    'Gomes','Ribeiro','Pinto','Marques','Moreira','Correia','Cardoso','Mendes','Nunes','Rocha','Antunes','Fonseca',
    'Vieira','Monteiro','Barbosa','Coelho','Matos','Faria','Cunha','Reis','Azevedo','Simões','Batista','Leite','Moura'];
  v_nome  text;
  c       definicoes := _cfg();
  v_hoje  date := (now() at time zone c.fuso)::date;
  d       date;
  e       record;
  h       record;
  s       servicos;
  t       timestamptz;
  t_fim   timestamptz;
  v_cli   clientes;
  v_m     marcacoes;
  v_est   text;
  v_orig  text;
  v_met   text;
  r       float;
  i       int;
  k       int;
  servs   uuid[];
  pesos   float[] := array[0.30, 0.10, 0.07, 0.07, 0.20, 0.08, 0.04, 0.05, 0.04, 0.05];
  acum    float;
begin
  perform setseed(0.42);
  select array_agg(id order by ordem) into servs from servicos where ativo;

  for i in 1 .. 260 loop
    v_nome := prim[1 + floor(random() * array_length(prim, 1))::int] || ' ' || apel[1 + floor(random() * array_length(apel, 1))::int];
    insert into clientes (nome, telemovel, email, aceita_regresso, notas)
    values (v_nome,
            '+3519' || (array['1','2','3','6'])[1 + (i % 4)] || lpad(((i * 7919 + 1234567) % 10000000)::text, 7, '0'),
            case when i % 6 = 0 then null
                 else lower(translate(replace(v_nome, ' ', '.'), 'áàâãéêíóôõúçÁÉÍÓÚÇ', 'aaaaeeiooouc')) || i || '@exemplo.pt' end,
            i % 3 <> 0,
            case i when 1 then 'Degradé baixo, 2 dos lados. Gosta de falar de futebol.'
                   when 4 then 'Barba sempre com navalha no fim.'
                   when 9 then 'Pele sensível: nada de álcool na barba.'
                   when 15 then 'Vem com o filho (8 anos) ao sábado.'
                   else null end);
  end loop;

  d := v_hoje - 56;
  while d <= v_hoje + 12 loop
    for e in select id from equipa where faz_cortes and ativo order by ordem loop
      for h in select * from horarios where equipa_id = e.id and dia_semana = extract(dow from d)::int order by inicio loop
        t := (d + h.inicio) at time zone c.fuso;
        t_fim := (d + h.fim) at time zone c.fuso;
        while true loop
          -- buracos entre marcações: mais vazio no futuro, cheio ao sábado
          r := random();
          if d > v_hoje then
            if r < 0.55 then t := t + interval '15 minutes'; end if;
            if r < 0.30 then t := t + interval '30 minutes'; end if;
          elsif extract(dow from d) <> 6 and r < 0.34 then
            t := t + interval '15 minutes';
          end if;
          -- serviço sorteado com pesos
          r := random(); acum := 0; k := 1;
          while k < array_length(servs, 1) loop
            acum := acum + pesos[k];
            exit when r <= acum;
            k := k + 1;
          end loop;
          select * into s from servicos where id = servs[k];
          exit when t + make_interval(mins => s.duracao_min) > t_fim;

          select * into v_cli from clientes
           where telemovel is not null and (random() < 0.5 or nome < 'M') order by random() limit 1;
          r := random();
          v_est := case when upper(tstzrange(t, t + make_interval(mins => s.duracao_min))) > now() then 'marcada'
                        when r < 0.05 then 'faltou'
                        when r < 0.11 then 'cancelada'
                        else 'concluida' end;
          if v_est = 'marcada' and random() < 0.04 then v_est := 'cancelada'; end if;
          r := random();
          v_orig := case when r < 0.62 then 'online' when r < 0.86 then 'balcao' when r < 0.96 then 'telefone' else 'instagram' end;

          insert into marcacoes (cliente_id, equipa_id, servico_id, periodo, estado, origem, servico_nome, preco_cent,
                                 duracao_min, nome, telemovel, email, cancelada_por, cancelada_em, criado_em,
                                 lembrete_em)
          values (v_cli.id, e.id, s.id, tstzrange(t, t + make_interval(mins => s.duracao_min)), v_est, v_orig,
                  s.nome, s.preco_cent, s.duracao_min, v_cli.nome, v_cli.telemovel, v_cli.email,
                  case when v_est = 'cancelada' then (case when random() < 0.8 then 'cliente' else 'equipa' end) end,
                  case when v_est = 'cancelada' then t - interval '5 hours' end,
                  t - make_interval(hours => (6 + floor(random() * 240))::int),
                  case when t < now() + interval '20 hours' then t - interval '1 day' end)
          returning * into v_m;

          if v_est = 'concluida' then
            r := random();
            v_met := case when r < 0.45 then 'dinheiro' when r < 0.82 then 'mbway' else 'cartao' end;
            insert into vendas (marcacao_id, cliente_id, equipa_id, tipo, descricao, valor_cent, metodo, registado_por, criado_em)
            values (v_m.id, v_cli.id, e.id, 'servico', s.nome, s.preco_cent, v_met, e.id, upper(v_m.periodo));
            if random() < 0.09 then
              insert into vendas (marcacao_id, cliente_id, equipa_id, tipo, descricao, valor_cent, metodo, registado_por, criado_em)
              values (v_m.id, v_cli.id, e.id, 'produto', 'Pomada mate', 1200, v_met, e.id, upper(v_m.periodo));
            end if;
          end if;
          t := upper(v_m.periodo);
        end loop;
      end loop;
    end loop;
    d := d + 1;
  end loop;

  -- algumas horas fechadas
  insert into bloqueios (equipa_id, periodo, motivo)
  select '00000000-0000-4000-a000-000000000002',
         tstzrange((g::date + time '13:00') at time zone c.fuso, (g::date + time '14:00') at time zone c.fuso), 'Almoço'
    from generate_series(v_hoje + 1, v_hoje + 12, interval '1 day') g
   where extract(dow from g) between 2 and 5
     and not exists (select 1 from marcacoes m where m.equipa_id = '00000000-0000-4000-a000-000000000002' and m.estado <> 'cancelada'
                       and m.periodo && tstzrange((g::date + time '13:00') at time zone c.fuso, (g::date + time '14:00') at time zone c.fuso));
  delete from marcacoes m
   where m.estado = 'marcada' and m.equipa_id = '00000000-0000-4000-a000-000000000001'
     and lower(m.periodo) >= ((v_hoje + 9) + time '00:00') at time zone c.fuso
     and lower(m.periodo) <  ((v_hoje + 10) + time '00:00') at time zone c.fuso;
  insert into bloqueios (equipa_id, periodo, motivo)
  values ('00000000-0000-4000-a000-000000000001',
          tstzrange(((v_hoje + 9) + time '00:00') at time zone c.fuso, ((v_hoje + 10) + time '00:00') at time zone c.fuso),
          'Formação em Lisboa');

  -- histórico de emails (já enviados) das marcações online recentes
  insert into emails (tipo, para, marcacao_id, cliente_id, dados, estado, tentativas, enviado_em, criado_em, enviar_depois)
  select 'confirmacao', m.email, m.id, m.cliente_id, _marcacao_publica(m), 'enviado', 1, m.criado_em + interval '40 seconds',
         m.criado_em, m.criado_em
    from marcacoes m
   where m.origem = 'online' and m.email is not null and m.criado_em > now() - interval '4 days'
   order by m.criado_em;
  insert into emails (tipo, para, marcacao_id, cliente_id, dados, estado, tentativas, enviado_em, criado_em, enviar_depois)
  select 'lembrete', m.email, m.id, m.cliente_id, _marcacao_publica(m), 'enviado', 1, m.lembrete_em, m.lembrete_em, m.lembrete_em
    from marcacoes m
   where m.lembrete_em is not null and m.email is not null and m.lembrete_em > now() - interval '2 days' and m.lembrete_em < now()
     and m.estado in ('marcada','concluida');
end $$;
