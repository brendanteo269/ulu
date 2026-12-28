create table if not exists questions (id int primary key, text text not null);
create table if not exists answers (
  question_id int not null references questions, key text not null, name text not null,
  points int not null check (points in (10, 15, 30, 60, 85, 100)),
  primary key (question_id, key));
create table if not exists puzzles (
  day date not null, position int not null check (position between 0 and 6),
  question_id int not null references questions, primary key (day, position));
-- anonymous: no account, address or cookie. key is the normalised guess, at most 60 characters.
create table if not exists results (
  id bigint generated always as identity primary key, day date not null,
  question_id int not null references questions, key text not null, points int not null,
  created_at timestamptz not null default now());
create index if not exists results_by_question on results (question_id, key);

-- The Worker's login: reads puzzles, adds results, nothing else.
-- Its password is set by tools/set-db-secret.mjs, never stored here.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ulu_worker') then create role ulu_worker nologin; end if;
end $$;
grant usage on schema public to ulu_worker;
grant select on questions, answers, puzzles to ulu_worker;
grant insert on results to ulu_worker;
