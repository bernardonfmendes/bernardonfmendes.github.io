-- Só fora da Supabase (modo demonstração e testes): imita auth.uid() e auth.jwt().
-- Na Supabase estas funções já existem e NÃO se corre este ficheiro.
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
