-- Safe to run again. Run as the owner, not as ulu_worker.
create table if not exists questions (id int primary key, text text not null);
alter table questions add column if not exists category text;
alter table questions add column if not exists checked date; -- when Claude last checked its answers
create table if not exists answers (
  question_id int not null references questions, key text not null, name text not null,
  points int not null, primary key (question_id, key));
alter table answers drop constraint if exists answers_points_check;
alter table answers add constraint answers_points_check check (points between 1 and 100);
create table if not exists puzzles (
  day date not null, position int not null check (position between 0 and 6),
  question_id int not null references questions, primary key (day, position));
-- papers from before approval existed count as approved; new ones start unapproved
alter table puzzles add column if not exists approved boolean not null default true;
alter table puzzles alter column approved set default false;
alter table puzzles add column if not exists note text; -- what the check added or doubted, for the brief
-- anonymous: no account, address or cookie. key is the normalised guess, at most 60 characters.
create table if not exists results (
  id bigint generated always as identity primary key, day date not null,
  question_id int not null references questions, key text not null, points int not null,
  created_at timestamptz not null default now());
create index if not exists results_by_question on results (question_id, key);

-- Rejected guesses that players say should count. Closed once the owner decides, and it stays closed.
create table if not exists disputes (
  id int generated always as identity primary key, question_id int not null references questions,
  key text not null, said text not null, votes int not null default 1, open boolean not null default true,
  unique (question_id, key));

-- How many phones opened, started and finished the game each day. Totals only: nothing about who.
create table if not exists counts (
  day date not null, event text not null check (event in ('visit', 'start', 'finish')), n int not null default 1,
  primary key (day, event));

-- How long plays took, from Begin to the report book, to the nearest 5 seconds. Totals only: nothing about who.
create table if not exists times (
  day date not null, seconds int not null check (seconds between 5 and 1800), n int not null default 1, primary key (day, seconds));

-- How many players ended each paper with each total, for the report's position in class. Nothing about who.
create table if not exists totals (
  day date not null, total int not null check (total between 0 and 700), n int not null default 1, primary key (day, total));

-- The Worker's login: runs the game, drafts papers and saves the owner's Telegram edits.
-- It reads results only for the owner's stats page.
-- Its password is set by tools/set-db-secret.mjs, never stored here.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ulu_worker') then create role ulu_worker nologin; end if;
end $$;
grant usage on schema public to ulu_worker;
grant select on questions, answers, puzzles to ulu_worker;
grant select, insert on results to ulu_worker;
grant select, insert, update (n) on counts, times, totals to ulu_worker;
grant select, insert, update (votes, open) on disputes to ulu_worker;
grant update (text, checked) on questions to ulu_worker;
grant insert, update (points), delete on answers to ulu_worker;
grant insert, update (question_id, approved, note) on puzzles to ulu_worker;
