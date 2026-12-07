-- =====================================================================
-- Agenda da Barbearia Teixeira · 01 · Tabelas
-- Corre na Supabase (Postgres 17) e no modo demonstração (PGlite).
-- Tudo o que o site e a app fazem passa pelas funções de 02_funcoes.sql;
-- ninguém de fora lê ou escreve nestas tabelas diretamente.
-- =====================================================================

create schema if not exists extensions;
-- btree_gist permite a regra "o mesmo barbeiro nunca tem duas marcações sobrepostas" (em baixo).
-- Na Supabase existe sempre; no modo demonstração (PGlite) pode faltar, e aí a regra fica só nas funções.
do $$ begin
  create extension if not exists btree_gist with schema extensions;
exception when others then
  raise notice 'btree_gist indisponível: sem a regra de sobreposição na tabela (só na demonstração)';
end $$;
set search_path = public, extensions;

-- Uma linha só: as regras do negócio, editáveis na app (Definições).
create table if not exists definicoes (
  id                    int primary key default 1 check (id = 1),
  nome                  text not null default 'Barbearia Teixeira',
  telefone              text,
  morada                text,
  email_contacto        text,
  site_url              text,                       -- base dos links nos emails
  fuso                  text not null default 'Europe/Lisbon',
  passo_min             int  not null default 15 check (passo_min between 5 and 60),
  antecedencia_min      int  not null default 60 check (antecedencia_min between 0 and 2880),
  janela_dias           int  not null default 45 check (janela_dias between 1 and 365),
  cancelar_ate_horas    int  not null default 2  check (cancelar_ate_horas between 0 and 168),
  max_marcacoes_futuras int  not null default 3  check (max_marcacoes_futuras between 1 and 20),
  lembrete_horas        int  not null default 24 check (lembrete_horas between 1 and 168),
  regresso_ativo        bool not null default true,
  regresso_dias         int  not null default 28 check (regresso_dias between 7 and 180),
  avaliacao_ativa       bool not null default false,
  avaliacao_link        text,
  avisar_equipa_email   text,                       -- recebe um aviso de cada marcação online
  atualizado_em         timestamptz not null default now()
);

-- Quem trabalha na barbearia. Quem tem user_id entra na app.
create table if not exists equipa (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(btrim(nome)) between 1 and 60),
  papel       text not null default 'barbeiro' check (papel in ('dono','barbeiro')),
  faz_cortes  bool not null default true,           -- aparece na marcação online
  cor         text not null default '#FECC17' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  foto_url    text,
  email       text,                                 -- email com que entra na app
  user_id     uuid unique,                          -- auth.users.id
  ordem       int  not null default 0,
  ativo       bool not null default true,
  criado_em   timestamptz not null default now()
);

-- Horário semanal de cada um. Vários intervalos no mesmo dia = pausas (almoço).
create table if not exists horarios (
  id         uuid primary key default gen_random_uuid(),
  equipa_id  uuid not null references equipa(id) on delete cascade,
  dia_semana int  not null check (dia_semana between 0 and 6),   -- 0 = domingo
  inicio     time not null,
  fim        time not null,
  check (fim > inicio)
);
create index if not exists horarios_equipa_dia on horarios (equipa_id, dia_semana);

create table if not exists servicos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(btrim(nome)) between 1 and 80),
  descricao   text,
  categoria   text not null default 'Cabelo',
  duracao_min int  not null check (duracao_min between 5 and 480),
  preco_cent  int  not null check (preco_cent between 0 and 1000000),
  destaque    bool not null default false,
  ordem       int  not null default 0,
  ativo       bool not null default true,
  criado_em   timestamptz not null default now()
);

-- Que barbeiro faz que serviço.
create table if not exists servicos_equipa (
  servico_id uuid not null references servicos(id) on delete cascade,
  equipa_id  uuid not null references equipa(id)  on delete cascade,
  primary key (servico_id, equipa_id)
);

create table if not exists clientes (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null,
  telemovel          text unique,                 -- formato +351912345678
  email              text,
  notas              text,                        -- notas da equipa (ex.: "degradé 2 dos lados")
  aceita_regresso    bool not null default false, -- pediu para ser avisado do próximo corte
  bloqueado          bool not null default false, -- não pode marcar online
  pediu_avaliacao_em timestamptz,
  ultimo_regresso_em timestamptz,
  criado_em          timestamptz not null default now()
);
create index if not exists clientes_email on clientes (lower(email));
create index if not exists clientes_nome  on clientes (lower(nome));

create table if not exists marcacoes (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid references clientes(id) on delete set null,
  equipa_id      uuid not null references equipa(id),
  servico_id     uuid references servicos(id) on delete set null,
  periodo        tstzrange not null check (not isempty(periodo) and not lower_inf(periodo) and not upper_inf(periodo)),
  estado         text not null default 'marcada' check (estado in ('marcada','concluida','faltou','cancelada')),
  origem         text not null default 'online'  check (origem in ('online','balcao','telefone','instagram','outro')),
  -- cópia do que foi marcado (o serviço pode mudar de nome ou preço depois)
  servico_nome   text not null,
  preco_cent     int  not null,
  duracao_min    int  not null,
  nome           text not null,
  telemovel      text,
  email          text,
  notas_cliente  text,
  notas_internas text,
  -- link secreto do cliente para ver, mudar ou cancelar
  token          text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  cancelada_por  text check (cancelada_por in ('cliente','equipa')),
  cancelada_em   timestamptz,
  lembrete_em    timestamptz,
  avaliacao_em   timestamptz,
  ip_hash        text,
  criado_por     uuid references equipa(id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
-- A garantia principal: o mesmo barbeiro nunca tem duas marcações sobrepostas,
-- nem que duas pessoas carreguem em "Marcar" no mesmo segundo.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'btree_gist')
     and not exists (select 1 from pg_constraint where conname = 'sem_sobreposicao') then
    alter table marcacoes add constraint sem_sobreposicao
      exclude using gist (equipa_id with =, periodo with &&) where (estado <> 'cancelada');
  end if;
end $$;
create index if not exists marcacoes_inicio  on marcacoes (lower(periodo));
create index if not exists marcacoes_cliente on marcacoes (cliente_id);
create index if not exists marcacoes_tel     on marcacoes (telemovel) where estado = 'marcada';

-- Horas fechadas: pausa, férias, consulta, feriado. equipa_id vazio = a barbearia toda.
create table if not exists bloqueios (
  id         uuid primary key default gen_random_uuid(),
  equipa_id  uuid references equipa(id) on delete cascade,
  periodo    tstzrange not null check (not isempty(periodo) and not lower_inf(periodo) and not upper_inf(periodo)),
  motivo     text,
  criado_por uuid references equipa(id) on delete set null,
  criado_em  timestamptz not null default now()
);
create index if not exists bloqueios_periodo on bloqueios using gist (periodo);

-- Registo interno do que se cobrou (não é faturação certificada).
create table if not exists vendas (
  id            uuid primary key default gen_random_uuid(),
  marcacao_id   uuid references marcacoes(id) on delete set null,
  cliente_id    uuid references clientes(id)  on delete set null,
  equipa_id     uuid references equipa(id)    on delete set null,
  tipo          text not null check (tipo in ('servico','produto','outro')),
  descricao     text not null,
  valor_cent    int  not null check (valor_cent between 0 and 1000000),
  metodo        text not null check (metodo in ('dinheiro','mbway','cartao','transferencia','outro')),
  anulada       bool not null default false,
  anulada_em    timestamptz,
  registado_por uuid references equipa(id) on delete set null,
  criado_em     timestamptz not null default now()
);
create index if not exists vendas_criado   on vendas (criado_em);
create index if not exists vendas_marcacao on vendas (marcacao_id);

-- Caixa de saída dos emails. A base de dados põe aqui; a função de envio tira e envia.
create table if not exists emails (
  id            bigint generated always as identity primary key,
  tipo          text not null check (tipo in ('confirmacao','alteracao','cancelamento','lembrete','regresso','avaliacao','aviso_equipa','convite','recuperar')),
  para          text not null,
  marcacao_id   uuid references marcacoes(id) on delete set null,
  cliente_id    uuid references clientes(id)  on delete set null,
  dados         jsonb not null default '{}',
  estado        text not null default 'pendente' check (estado in ('pendente','a_enviar','enviado','erro','ignorado')),
  tentativas    int  not null default 0,
  erro          text,
  enviar_depois timestamptz not null default now(),
  reclamado_em  timestamptz,
  enviado_em    timestamptz,
  criado_em     timestamptz not null default now()
);
create index if not exists emails_fila on emails (estado, enviar_depois);

-- ---------------------------------------------------------------------
-- Quem pode fazer o quê (7 dez 2026). O dono é um só e pode tudo; é ele quem
-- convida os colaboradores e escolhe as permissões de cada um.
-- Estas linhas também servem para atualizar uma base de dados já instalada.
-- ---------------------------------------------------------------------
-- Por omissão, um colaborador novo fica com as permissões de barbeiro (as que o Tomás tinha):
-- vê e mexe na agenda de todos, vê os contactos, edita fichas e cobra; os números e as definições são do dono.
alter table equipa add column if not exists permissoes jsonb not null
  default '{"agenda_todos": true, "marcar_todos": true, "clientes_contactos": true, "clientes_editar": true, "cobrar": true}';
alter table equipa add column if not exists acesso bool not null default true;     -- false = o dono tirou o acesso à app
alter table equipa add column if not exists convidado_em timestamptz;              -- último convite enviado
alter table equipa add column if not exists recuperar_em timestamptz;              -- último pedido de palavra-passe nova
create unique index if not exists equipa_so_um_dono on equipa (papel) where papel = 'dono';
create unique index if not exists equipa_email_unico on equipa (lower(email)) where email is not null;
alter table emails drop constraint if exists emails_tipo_check;
alter table emails add constraint emails_tipo_check
  check (tipo in ('confirmacao','alteracao','cancelamento','lembrete','regresso','avaliacao','aviso_equipa','convite','recuperar'));

insert into definicoes (id) values (1) on conflict (id) do nothing;
