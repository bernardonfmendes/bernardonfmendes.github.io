-- =====================================================================
-- Agenda da Barbearia Teixeira · 05 · Dados iniciais da barbearia
-- Serviços e preços da Buk (dez. 2026), durações da Agenda Flow.
-- Pode correr-se outra vez: atualiza sem duplicar.
-- =====================================================================
set search_path = public, extensions;

update definicoes set
  nome = 'Barbearia Teixeira',
  telefone = '924 424 847',
  morada = 'Rua Ernesto Veiga de Oliveira, 10C, 2780-052 Oeiras',
  email_contacto = 'barbeariateixeira.oeiras@gmail.com',
  -- o Miguel quer um email por cada marcação online (7 dez). Vai para o próprio Gmail com "+marcacoes":
  -- o Gmail esconde da caixa de entrada o que a conta manda a si própria, por isso é preciso um filtro
  -- (Para: ...+marcacoes@gmail.com → Nunca enviar para spam + etiqueta "Marcações online"). Ver README.
  avisar_equipa_email = 'barbeariateixeira.oeiras+marcacoes@gmail.com',
  site_url = 'https://bernardonfmendes.github.io/barbeariateixeira/',
  fuso = 'Europe/Lisbon',
  passo_min = 15,
  antecedencia_min = 30,      -- marcar online até 30 min antes (Miguel, 7 dez)
  janela_dias = 45,
  cancelar_ate_horas = 1,     -- mudar ou cancelar online até 1 h antes (Miguel, 7 dez)
  lembrete_horas = 24,
  regresso_ativo = true,
  regresso_dias = 28
where id = 1;

insert into equipa (id, nome, papel, faz_cortes, cor, email, ordem) values
  ('00000000-0000-4000-a000-000000000001', 'Miguel Teixeira',  'dono',     true, '#FECC17', null, 10),
  ('00000000-0000-4000-a000-000000000002', 'Tomás Figueiredo', 'barbeiro', true, '#5FB0E6', null, 20)
on conflict (id) do update set nome = excluded.nome, papel = excluded.papel, cor = excluded.cor, ordem = excluded.ordem;

-- Horário da loja (Google) com a pausa que o Miguel indicou a 7 dez:
-- segunda 13h–19h; terça a sexta 9h30–13h30 e 15h–19h (pausa das 13h30 às 15h); sábado 10h–13h
delete from horarios where equipa_id in ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002');
insert into horarios (equipa_id, dia_semana, inicio, fim)
select e.id, h.dia, h.ini::time, h.fim::time
  from (values ('00000000-0000-4000-a000-000000000001'::uuid), ('00000000-0000-4000-a000-000000000002'::uuid)) e(id)
 cross join (values (1, '13:00', '19:00'),
                    (2, '09:30', '13:30'), (3, '09:30', '13:30'), (4, '09:30', '13:30'), (5, '09:30', '13:30'),
                    (2, '15:00', '19:00'), (3, '15:00', '19:00'), (4, '15:00', '19:00'), (5, '15:00', '19:00'),
                    (6, '10:00', '13:00')) h(dia, ini, fim);

insert into servicos (id, nome, descricao, categoria, duracao_min, preco_cent, destaque, ordem) values
  ('00000000-0000-4000-b000-000000000001', 'Corte clássico ou moda',        'Adaptado ao teu estilo, clássico ou tendência.',                         'Cabelo',         20, 1700, false, 10),
  ('00000000-0000-4000-b000-000000000002', 'Corte à máquina',               'Prático e uniforme, com acabamento limpo.',                              'Cabelo',         15, 1400, false, 20),
  ('00000000-0000-4000-b000-000000000003', 'Corte e lavagem',               'Lavagem relaxante e depois o corte à medida.',                           'Cabelo',         30, 1900, false, 30),
  ('00000000-0000-4000-b000-000000000004', 'Criança até aos 12',            'Feito com paciência e acabamento cuidado.',                              'Cabelo',         25, 1300, false, 40),
  ('00000000-0000-4000-b000-000000000005', 'Corte e barba',                 'Corte à medida e barba tratada, tudo alinhado.',                         'Cabelo e barba', 30, 2200, false, 50),
  ('00000000-0000-4000-b000-000000000006', 'Aparar e alinhar',              'Aparar, contornar e alinhar, sem perder a forma.',                       'Barba',          15, 1200, false, 60),
  ('00000000-0000-4000-b000-000000000007', 'Tirar a barba toda',            'Barbear completo, para mudar de visual.',                                'Barba',          20, 1500, false, 70),
  ('00000000-0000-4000-b000-000000000008', 'Pai e filho, só cabelo',        'Um momento a dois, um corte para cada um.',                              'Pai e filho',    45, 3000, false, 80),
  ('00000000-0000-4000-b000-000000000009', 'Pai e filho, com barba do pai', 'Cabelo e barba para o pai, cabelo para o filho.',                         'Pai e filho',    50, 3500, false, 90),
  ('00000000-0000-4000-b000-000000000010', 'Brasão Teixeira',               'Consultoria de imagem e corte à medida, com lavagem, styling e finalização.', 'Da casa',  60, 5000, true, 100)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, categoria = excluded.categoria,
  duracao_min = excluded.duracao_min, preco_cent = excluded.preco_cent, destaque = excluded.destaque, ordem = excluded.ordem;

insert into servicos_equipa (servico_id, equipa_id)
select s.id, e.id from servicos s cross join equipa e
 where s.id::text like '00000000-0000-4000-b000-%' and e.id::text like '00000000-0000-4000-a000-%'
on conflict do nothing;
