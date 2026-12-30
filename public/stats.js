"use strict";
// The owner's stats. Opened from the Telegram bot, which adds a signed note of who opened it to the address.
// Players' guesses are shown here, so everything is written as text, never as HTML.
const $ = (id) => document.getElementById(id);
const signed = new URLSearchParams(location.hash.slice(1)).get("tgWebAppData") ?? "";
const make = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
const date = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-SG", { timeZone: "UTC", ...options });
const hourName = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "es"}`;
let open; // the day on screen, or nothing for today

const time = (s) => (s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ""}`);

// The whole run so far: how many get to each step, and how many are lost on the way.
function drawOverall({ since, visits, starts, finishes, took }) {
  $("since").textContent = since ? `Since ${date(since, { day: "numeric", month: "short", year: "numeric" })}. Each phone counts once a day.` : "Nothing counted yet.";
  const steps = [["Visited", visits], ["Started", starts, "left without starting"], ["Finished", finishes, "started but did not finish"]];
  const most = Math.max(1, visits, starts, finishes);
  $("funnel").replaceChildren(...steps.map(([name, n, lost], k) => {
    const row = make("li", name), line = make("div", "", "bar"), track = make("div", "", "track"), bar = make("i");
    bar.style.width = `${(100 * n) / most}%`;
    track.append(bar);
    line.append(track, make("b", n.toLocaleString("en-SG")));
    row.append(line);
    const before = steps[k - 1]?.[1], gone = Math.max(0, before - n);
    if (before) row.append(make("p", `Drop-off ${Math.round((100 * gone) / before)}%: ${gone.toLocaleString("en-SG")} ${lost}`, "note"));
    return row;
  }));
  $("took").replaceChildren(...(took.plays
    ? ["Typical time to finish: ", make("b", time(took.middle)), make("span", `Half take ${time(took.quick)} to ${time(took.slow)}.`, "note")]
    : ["Time to finish: none recorded yet."]));
}

function draw({ overall, day, today, days, questions, wrong, hours }) {
  drawOverall(overall);
  $("title").textContent = `${day === today ? "Today" : date(day, { weekday: "long" })}, ${date(day, { day: "numeric", month: "short" })}`;
  const { visits, starts, finishes } = days.find((d) => d.day === day) ?? {};
  const counted = (visits ?? starts ?? finishes ?? null) !== null;
  for (const [id, n] of Object.entries({ visits, starts, finishes })) $(id).textContent = counted ? n ?? 0 : "–";
  $("rate").textContent = starts ? `${Math.min(100, Math.round((100 * (finishes ?? 0)) / starts))}%` : "–";
  $("uncounted").hidden = counted;

  const top = Math.max(1, ...days.map((d) => d.plays));
  $("days").replaceChildren(...days.map((d) => {
    const button = make("button"), bar = make("i"), picked = d.day === day;
    button.type = "button";
    button.setAttribute("aria-pressed", picked);
    button.setAttribute("aria-label", `${date(d.day, { day: "numeric", month: "long" })}: at least ${d.plays} plays`);
    bar.style.height = `${(75 * d.plays) / top}%`;
    button.append(...(picked || d.plays === top ? [make("b", d.plays)] : []), bar, make("span", date(d.day, { day: "numeric" })));
    button.onclick = () => { open = d.day === today ? undefined : d.day; load(); };
    return button;
  }));

  $("questions").replaceChildren(...questions.map((q) => {
    const row = make("li", `${q.n}. ${q.text}`), line = make("div", "", "bar"), track = make("div", "", "track"), bar = make("i");
    const share = q.guesses ? Math.round((100 * q.wrong) / q.guesses) : 0;
    bar.style.width = `${share}%`;
    track.append(bar);
    line.append(track, make("b", q.guesses ? `${share}%` : "–"));
    row.append(line, make("p", `${many(q.guesses, "guess")}${q.average === null ? "" : `, right answers average ${q.average} marks`}`, "note"));
    return row;
  }));

  $("wrong").replaceChildren(...(wrong.length ? wrong : [{ key: "None yet." }]).map(({ n, key, times }) => {
    const row = make("tr");
    row.append(make("td", n ? `Q${n}` : ""), make("td", key), make("td", times ? `${times}x` : ""));
    return row;
  }));

  const byHour = Array.from({ length: 24 }, (_, h) => hours.find((x) => x.hour === h)?.guesses ?? 0), most = Math.max(...byHour);
  $("peak").textContent = most ? `Last 14 days. Busiest at ${hourName(byHour.indexOf(most))}: ${many(most, "guess")}.` : "No guesses in the last 14 days.";
  $("hours").setAttribute("aria-label", byHour.map((n, h) => `${hourName(h)}: ${n}`).join(", "));
  $("hours").replaceChildren(...byHour.map((n, h) => {
    const slot = make("div"), bar = make("i", "", n && n === most ? "top" : "");
    slot.title = `${hourName(h)}: ${many(n, "guess")}`;
    bar.style.height = `${most && (100 * n) / most}%`;
    slot.append(bar);
    return slot;
  }));
  $("status").textContent = "";
  $("all").hidden = false;
}

let latest = 0;
async function load() {
  const mine = ++latest;
  try {
    const res = await fetch(`/api/stats${open ? `?day=${open}` : ""}`, { headers: { "X-Telegram-Init-Data": signed }, signal: AbortSignal.timeout(10e3) });
    if (res.status === 404) {
      $("all").hidden = true; // signed out: Telegram's note lasts a day
      $("status").textContent = 'Open this from your Ulu bot on Telegram: send it "stats" and press the button.';
      return;
    }
    if (!res.ok) throw new Error(res.status);
    const stats = await res.json();
    if (mine === latest) draw(stats); // a slower, older tap must not replace a newer one
  } catch {
    if (mine === latest) $("status").textContent = "Could not load the stats. Close this and open it again.";
  }
}
document.onvisibilitychange = () => { if (!document.hidden) load(); };
window.TelegramWebviewProxy?.postEvent("web_app_expand", "{}"); // full height on a phone
load();
