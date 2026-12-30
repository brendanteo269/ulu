// Every query. `sql` is passed in, so this runs on Neon or on any Postgres client with the same template tag.

// Kept while this Worker instance lives, so Neon can sleep. Safe because a paper is locked once its day starts.
// Holds finished values only: Workers may not wait on another request's promise.
const cache = new Map(); // day -> { paper, until }
const KEEP = 10; // papers per instance

const toMaps = (paper) => ({ ...paper, questions: paper.questions.map((q) => ({ ...q, answers: new Map(q.answers) })) });

// `store` is Workers KV: it holds the newest live paper, so the game keeps running if the database is down.
export function makeDb(sql, store) {
  const list = async (id) => {
    const rows = await sql`select key, name, points from answers where question_id = ${id} order by points desc, name`;
    return new Map(rows.map(({ key, name, points }) => [key, { name, points }]));
  };
  return {
    // --- the game: approved papers only ---
    async puzzle(day) {
      const kept = cache.get(day);
      if (kept && kept.until > Date.now()) return kept.paper;
      const keep = (paper) => {
        // an older paper is standing in until today's is approved, so ask again in a minute
        cache.delete(day);
        cache.set(day, { paper, until: paper.day === day ? Infinity : Date.now() + 60e3 });
        if (cache.size > KEEP) cache.delete(cache.keys().next().value);
        return paper;
      };
      const stored = await store?.get("paper", "json").catch((err) => console.error("KV read", err.message));
      if (stored?.day === day) return keep(toMaps(stored));
      let rows;
      try {
        rows = await sql`
          select to_char(p.day, 'YYYY-MM-DD') as day, q.id, q.text,
            (select json_agg(json_build_array(a.key, json_build_object('name', a.name, 'points', a.points)) order by a.points desc, a.name)
              from answers a where a.question_id = q.id) as answers
          from puzzles p join questions q on q.id = p.question_id
          where p.day = (select max(day) from puzzles where approved and day <= ${day}::date) order by p.position`;
      } catch (err) {
        console.error("database down", err.message);
        const spare = stored?.day < day ? toMaps(stored) : kept?.paper;
        if (!spare) throw err;
        return keep(spare);
      }
      if (!rows.length) return null;
      const paper = { day: rows[0].day, questions: rows.map(({ id, text, answers }) => ({ id, text, answers: answers ?? [] })) };
      if (store && paper.day === day && !(stored?.day > day))
        await store.put("paper", JSON.stringify(paper)).catch((err) => console.error("KV write", err.message));
      return keep(toMaps(paper));
    },
    // stops at about 200 MB, so a flood of guesses cannot fill the database and block the owner's edits
    record: ({ day, questionId, key, points }) =>
      sql`insert into results (day, question_id, key, points)
        select ${day}::date, ${questionId}::int, ${key}::text, ${points}::int where pg_relation_size('results') < 200000000`
        .catch((err) => console.error("result not saved", err.message)),

    // one row per day and event, so it cannot fill the database
    count: (day, event) => sql`
      insert into counts (day, event) values (${day}::date, ${event}) on conflict (day, event) do update set n = counts.n + 1`
      .catch((err) => console.error("count not saved", err.message)),
    // at most 360 rows a day
    time: (day, seconds) => sql`
      insert into times (day, seconds) values (${day}::date, ${seconds}::int) on conflict (day, seconds) do update set n = times.n + 1`
      .catch((err) => console.error("time not saved", err.message)),

    // Errors are not swallowed: the page then shows the estimate and sends its total again next time.
    addTotal: (day, total) => sql`
      insert into totals (day, total) values (${day}::date, ${total}::int) on conflict (day, total) do update set n = totals.n + 1`,
    totals: async (day) => (await sql`select total, n from totals where day = ${day}::date order by total`).map(({ total, n }) => [total, n]),

    // one row per guess, however many players claim it. Stops at about 20 MB, like results above.
    dispute: ({ questionId, key, said }) => sql`
      insert into disputes (question_id, key, said)
      select ${questionId}::int, ${key}::text, ${said}::text where pg_relation_size('disputes') < 20000000
      on conflict (question_id, key) do update set votes = disputes.votes + 1`,

    // --- the owner's side: always fresh ---
    // `day` is the one opened, `until` is today. Plays are at least this many: the most right answers to any one question,
    // because a play can score a question only once.
    // ponytail: reads two weeks of results each time. Add an index on day if the page gets slow.
    async stats(day, until) {
      const [[overall], days, questions, wrong, hours] = await Promise.all([
        // every day since counting began; the middle half of plays took between `quick` and `slow` seconds
        sql`
          select to_char(min(day), 'YYYY-MM-DD') as since,
            coalesce(sum(n) filter (where event = 'visit'), 0)::int as visits,
            coalesce(sum(n) filter (where event = 'start'), 0)::int as starts,
            coalesce(sum(n) filter (where event = 'finish'), 0)::int as finishes,
            (select json_build_object('plays', count(*), 'quick', percentile_disc(0.25) within group (order by seconds),
              'middle', percentile_disc(0.5) within group (order by seconds), 'slow', percentile_disc(0.75) within group (order by seconds))
              from times cross join generate_series(1, times.n)) as took
          from counts`,
        sql`
          select to_char(d, 'YYYY-MM-DD') as day,
            coalesce((select max(n) from (select count(*)::int as n from results where day = d::date and points > 0 group by question_id) x), 0) as plays,
            (select n from counts where day = d::date and event = 'visit') as visits,
            (select n from counts where day = d::date and event = 'start') as starts,
            (select n from counts where day = d::date and event = 'finish') as finishes
          from generate_series(greatest(${until}::date - 13, (select min(day) from puzzles where approved)), ${until}::date, interval '1 day') d order by d`,
        sql`
          select p.position + 1 as n, q.text, count(r.id)::int as guesses, (count(r.id) filter (where r.points = 0))::int as wrong,
            (round(avg(r.points) filter (where r.points > 0)))::int as average
          from puzzles p join questions q on q.id = p.question_id left join results r on r.day = p.day and r.question_id = p.question_id
          where p.day = ${day}::date and p.approved group by p.position, q.text order by p.position`,
        // not the ones added to the answers since
        sql`
          select p.position + 1 as n, r.key, count(*)::int as times
          from results r join puzzles p on p.day = r.day and p.question_id = r.question_id
          where r.day = ${day}::date and r.points = 0
            and not exists (select 1 from answers a where a.question_id = r.question_id and a.key = r.key)
          group by p.position, r.key order by times desc, p.position, r.key limit 10`,
        sql`
          select extract(hour from created_at at time zone 'Asia/Singapore')::int as hour, count(*)::int as guesses
          from results where day > ${until}::date - 14 group by 1 order by 1`,
      ]);
      return { overall, days, questions, wrong, hours };
    },
    disputes: () => sql`
      select d.id, d.question_id as "questionId", d.said, d.votes, q.text from disputes d join questions q on q.id = d.question_id
      where d.open order by d.votes desc, d.id limit 10`,
    openDispute: async (id) => (await sql`
      select id, question_id as "questionId", key, said from disputes where id = ${id}::int and open`)[0],
    closeDispute: (id) => sql`update disputes set open = false where id = ${id}::int`,
    list,
    async paper() { // the latest paper, approved or not
      const rows = await sql`
        select to_char(p.day, 'YYYY-MM-DD') as day, p.approved, p.note, to_char(q.checked, 'YYYY-MM-DD') as checked, q.id, q.text, q.category
        from puzzles p join questions q on q.id = p.question_id
        where p.day = (select max(day) from puzzles) order by p.position`;
      if (!rows.length) return null;
      return { day: rows[0].day, approved: rows[0].approved, questions: rows.map(({ id, text, category, note, checked }) => ({ id, text, category, note, checked })) };
    },
    pool: () => sql`
      select q.id, q.category, to_char(max(p.day), 'YYYY-MM-DD') as last
      from questions q left join puzzles p on p.question_id = q.id and p.approved
      where exists (select 1 from answers a where a.question_id = q.id) group by q.id`,
    create: (day, ids) => sql`
      insert into puzzles (day, position, question_id)
      select ${day}::date, n - 1, id from unnest(${`{${ids}}`}::int[]) with ordinality t(id, n)
      on conflict (day, position) do nothing`,
    // a swapped-in question has not been seen yet, so the paper needs approving again
    swap: (day, position, id) => sql`
      update puzzles set approved = false,
        note = case when position = ${position}::int then null else note end,
        question_id = case when position = ${position}::int then ${id}::int else question_id end
      where day = ${day}::date`,
    approve: (day) => sql`update puzzles set approved = true where day = ${day}::date`,
    setText: (id, text) => sql`update questions set text = ${text} where id = ${id}`,
    setPoints: (id, name, points) => sql`update answers set points = ${points} where question_id = ${id} and name = ${name}`,
    addSpelling: (id, key, name, points) => sql`insert into answers (question_id, key, name, points) values (${id}, ${key}, ${name}, ${points})`,
    // One statement, so the additions and the note about them are saved together or not at all, and only while the
    // paper is unapproved and this question has no note yet. False means nothing was saved.
    saveCheck: async ({ day, position, id, note, on, rows }) => {
      const [{ saved }] = await sql`
        with noted as (
          update puzzles set note = ${note}
          where day = ${day}::date and position = ${position}::int and question_id = ${id}::int and not approved and note is null
          returning question_id),
        dated as (update questions set checked = ${on}::date where id in (select question_id from noted)),
        added as (
          insert into answers (question_id, key, name, points)
          select noted.question_id, r.key, r.name, r.points
          from noted, jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as r(key text, name text, points int)
          on conflict (question_id, key) do nothing)
        select count(*)::int as saved from noted`;
      return saved > 0;
    },
    // what players typed and did not score, since each question was last checked. Most common first, at most 60 a question.
    missed: (ids) => sql`
      select id, key, times from (
        select q.id, r.key, count(*)::int as times, row_number() over (partition by q.id order by count(*) desc, r.key) as rank
        from results r join questions q on q.id = r.question_id
        where q.id = any(${`{${ids}}`}::int[]) and r.points = 0 and (q.checked is null or r.day >= q.checked)
          and not exists (select 1 from answers a where a.question_id = q.id and a.key = r.key)
        group by q.id, r.key) x
      where rank <= 60 order by id, rank`,
    remove: (id, name) => sql`delete from answers where question_id = ${id} and name = ${name}`,
  };
}
