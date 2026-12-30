"use strict";
// The page holds no answers: the server picks the questions and scores each guess.

const $ = (id) => document.getElementById(id);
const SECONDS = 20;
let puzzle, i = 0, scores = [], timer, round;

// One paper a day per phone. The attempt is kept on this phone only, so a refresh continues it instead of restarting.
// ponytail: clearing site data or a private tab gets another go; stopping that needs accounts.
const KEY = "ulu-attempt";
// { day, name, marks: [[answer, points]], ends: when the open question's time is up, began: when Begin was pressed, wrong: [[question, guess, sent for review]] }
let attempt;
const sgDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
// a damaged copy counts as none: it must never stop the page from working
const recall = () => {
  try {
    const a = JSON.parse(localStorage.getItem(KEY));
    const good = typeof a.name === "string" && a.marks.every(([name, points]) => typeof name === "string" && Number.isInteger(points) && points >= 0 && points <= 100);
    if (!good) return null;
    if (!Number.isFinite(a.ends)) delete a.ends;
    if (!Array.isArray(a.wrong) || !a.wrong.every((w) => Array.isArray(w) && Number.isInteger(w[0]) && typeof w[1] === "string")) a.wrong = [];
    return a;
  } catch { return null; }
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(attempt)); } catch { /* storage blocked: play on */ } };

// Town to ulu: share of the maximum score needed to be posted there, and what the teacher writes.
const STOPS = [
  [0, "Dhoby Ghaut", "Never leaves town. Three MRT lines and still lost. Please see me."],
  [0.12, "Toa Payoh", "Can do better. Must explore beyond the dragon playground."],
  [0.25, "Bedok", "Fair effort. Shows some heartland knowledge."],
  [0.4, "Jurong East", "Getting there. Has clearly stayed on the train past Clementi."],
  [0.55, "Tuas", "Very good. Knows corners that buses forget."],
  [0.7, "Lim Chu Kang", "Outstanding. Extremely ulu. No phone signal, no problem."],
];
const GRADES = [[75, "A1"], [70, "A2"], [65, "B3"], [60, "B4"], [55, "C5"], [50, "C6"], [45, "D7"], [40, "E8"], [0, "F9"]];
const COMMENTS = [[85, "Wah, so ulu!"], [50, "Good. Not many know this."], [25, "Can go further."], [1, "Everybody also know."], [0, "Time's up. See me after class."]];
const NOTES = [[70, "Excellent! :)"], [40, "Good work!"], [25, "Can improve"], [0, "See me!"]]; // beside the total, by percentage
const pick = (table, n) => table.find(([need]) => n >= need)[1];

// The class is everyone who has finished this paper. Until ENOUGH others have, or if they cannot be loaded, it is an
// imagined class of 40, built from how likely each score is, and the page says so.
const CLASS = 40, ENOUGH = 10;
const sum = (list) => list.reduce((a, b) => a + b, 0);
// spread[t]: chance of a total of t, adding up to 1
function spreadOf(papers) {
  let chances = [1];
  for (const odds of papers) {
    const next = Array(chances.length + 100).fill(0);
    chances.forEach((c, t) => { for (const [points, chance] of odds) next[t + points] += c * chance; });
    chances = next;
  }
  const all = sum(chances);
  return chances.map((c) => c / all);
}
// Share of the class you are ahead of, counting half of those who tie with you.
const aheadOf = (total, spread) => sum(spread.slice(0, total)) + spread[total] / 2;
// The totals of your classmates, lowest first, spaced evenly through the spread.
function classmates(spread) {
  let t = 0, below = 0;
  return Array.from({ length: CLASS - 1 }, (_, n) => {
    while (below + spread[t] < (n + 0.5) / (CLASS - 1)) below += spread[t++];
    return t;
  });
}
// The other players' totals, from [[total, players], ...] which includes yours.
function othersIn(totals, mine) {
  const all = totals.flatMap(([total, n]) => Array(n).fill(total)), me = all.indexOf(mine);
  if (me >= 0) all.splice(me, 1);
  return all;
}
// Where a total stands among real players: place (a tie shares the better one) and the share you are ahead of, as above.
function standing(total, others) {
  const count = (test) => others.filter(test).length;
  return { place: 1 + count((t) => t > total), ahead: (count((t) => t < total) + count((t) => t === total) / 2) / others.length };
}
// Lowest, lower quartile, median, upper quartile, highest.
function fiveNumbers(totals) {
  const sorted = totals.toSorted((a, b) => a - b);
  return [0, 0.25, 0.5, 0.75, 1].map((share) => {
    const at = share * (sorted.length - 1), below = Math.floor(at);
    return sorted[below] + (at - below) * (sorted[Math.ceil(at)] - sorted[below]);
  });
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");

async function api(path, body) {
  const options = body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(path, { ...options, signal: AbortSignal.timeout(8000) }); // a dead connection must not hang the page
      if (res.ok) return await res.json();
      throw Object.assign(new Error(res.status), { final: res.status < 500 && res.status !== 429 });
    } catch (err) {
      if (err.final || attempt === 2) throw err;
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

// Tells the server that a phone opened, started or finished today: once a day each, and nothing about who.
let told = "";
function count(event, seconds) {
  try { told = localStorage.getItem("ulu-count") ?? told; } catch { /* storage blocked: remembered until the page closes */ }
  if (!told.startsWith(sgDay())) told = sgDay();
  if (told.includes(event)) return;
  told += ` ${event}`;
  try { localStorage.setItem("ulu-count", told); } catch { /* as above */ }
  fetch("/api/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, seconds }), keepalive: true }).catch(() => {});
}

// Everyone's totals for this paper. The first call adds this player's, once per paper.
let classTotals;
const loadClass = () => classTotals ??= (async () => {
  try {
    if (attempt.sent) return await api(`/api/class?day=${puzzle.day}`);
    const totals = await api("/api/class", { day: puzzle.day, total: sum(scores) });
    attempt.sent = true;
    save();
    return totals;
  } catch { return []; }
})();

const calm = matchMedia("(prefers-reduced-motion: reduce)");
// Leaves a copy of the finished page on top, which turns over to show what is underneath.
function turnPage() {
  if (calm.matches) return;
  const sheet = $("paper").cloneNode(true);
  sheet.inert = true;
  sheet.classList.add("turning");
  sheet.style.top = `${-scrollY}px`;
  document.body.append(sheet); // after the real page, so $() still finds the real one
  setTimeout(() => sheet.remove(), 550);
}

const KUTI = 5; // designs in index.html, plainest first
function addKuti() {
  for (const tray of document.querySelectorAll(".kuti")) {
    const piece = document.createElementNS("http://www.w3.org/2000/svg", "svg"), use = document.createElementNS(piece.namespaceURI, "use");
    use.setAttribute("href", `#kuti${Math.min(tray.childElementCount + 1, KUTI)}`);
    piece.append(use);
    tray.append(piece);
  }
}

async function begin(e) {
  e?.preventDefault();
  if (puzzle) return;
  $("begin").disabled = true;
  try {
    puzzle = await api("/api/puzzle");
  } catch {
    $("coverStatus").textContent = "Could not load today's paper. Try again.";
    $("begin").disabled = false;
    return;
  }
  const saved = recall();
  attempt = saved?.day === puzzle.day && saved.marks.length <= puzzle.questions.length ? saved : { day: puzzle.day, name: $("name").value.trim() || "Ah Boy", marks: [], wrong: [], began: Date.now() };
  if (!attempt.done) count("start");
  const date = new Date(`${puzzle.day}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
  $("pupil").textContent = $("rname").textContent = attempt.name;
  $("rdate").textContent = date;
  for (const [name, points] of attempt.marks) mark(name, points);
  $("cover").inert = true;
  $("cover").classList.add("open");
  setTimeout(() => ($("cover").hidden = true), 900);
  if (i === puzzle.questions.length) return finish();
  $("paper").hidden = false;
  show();
}

function show() {
  // timed by the clock, so closing or refreshing the page does not buy more time
  attempt.ends ??= Date.now() + SECONDS * 1000 + (calm.matches ? 0 : 700); // the clock waits for the page to turn
  save();
  let left;
  const tick = () => {
    left = Math.min(SECONDS, Math.max(0, Math.ceil((attempt.ends - Date.now()) / 1000)));
    if ($("left").textContent !== String(left)) {
      $("left").textContent = left;
      if (left <= 5 && !calm.matches) $("left").animate({ scale: [1.3, 1] }, { duration: 350, easing: "ease-out" });
    }
    $("ruler").style.setProperty("--left", left / SECONDS); // 20 cm, 20 seconds
    $("paper").classList.toggle("low", left <= 5);
  };
  round = { expired: false, busy: false };
  $("count").textContent = `Page ${i + 1} of ${puzzle.questions.length}`;
  $("turn").textContent = i + 1 < puzzle.questions.length ? "(Go on to the next page)" : "End of paper";
  $("number").textContent = `${i + 1}.`;
  $("got").textContent = "";
  $("question").textContent = puzzle.questions[i];
  $("status").textContent = $("tries").textContent = "";
  $("form").hidden = $("clock").hidden = false;
  $("suggest").hidden = $("marked").hidden = true;
  $("answer").value = "";
  $("answer").readOnly = false;
  $("answer").focus({ preventScroll: true });
  scrollTo(0, 0);
  const run = () => {
    tick();
    if (left) return;
    clearInterval(timer);
    round.expired = $("answer").readOnly = true;
    submit(); // whatever is in the box counts if it is right
  };
  timer = setInterval(run, 250);
  run();
}

// Kept for the report, where the player can say it should have counted.
function reject(typed) {
  if (!attempt.wrong.some(([n, guess]) => n === i && guess.toLowerCase() === typed.toLowerCase())) attempt.wrong.push([i, typed]);
  save();
}

// A round ends only on a correct answer or when time is up. Wrong guesses can be retried.
async function submit() {
  const mine = round;
  if (mine.busy || mine.done) return;
  const typed = $("answer").value.trim();
  $("suggest").hidden = true;
  let result = { status: "unknown" };
  if (typed) {
    mine.busy = true;
    try {
      result = await api("/api/answer", { day: puzzle.day, n: i, answer: typed });
    } catch {
      $("status").textContent = "Could not reach the server. Press Submit to retry.";
      return;
    } finally {
      mine.busy = false;
    }
  }
  if (result.status === "scored") return score(result.name, result.points);
  // a near miss written in time can still be confirmed after the clock stops, but not changed
  if (mine.expired && result.status !== "suggest") {
    if (typed) reject(typed);
    return score(typed || "No answer", 0);
  }
  if (!typed) return ($("status").textContent = "Write an answer first.");
  if (result.status === "suggest") {
    $("status").textContent = `Did you mean ${result.name}?`;
    $("yes").textContent = `Yes, submit ${result.name}`;
    $("yes").onclick = () => { $("answer").value = result.name; submit(); };
    $("suggest").hidden = false;
    $("yes").focus();
    $("no").textContent = mine.expired ? "No" : "No, let me retype";
    $("no").onclick = () => { reject(typed); if (mine.expired) return score(typed, 0); $("suggest").hidden = true; $("status").textContent = ""; $("answer").select(); };
  } else if (result.status === "vague") {
    $("status").textContent = "Be more specific.";
    $("answer").focus();
  } else {
    reject(typed);
    // crossed out on the paper, like a real wrong answer
    const wrong = document.createElement("s");
    wrong.textContent = typed;
    $("tries").append(wrong, " ");
    $("status").textContent = "Not accepted. Try another.";
    $("answer").value = "";
    $("answer").focus();
  }
}

const subjectOf = (n) => puzzle.questions[n].replace(/^Name an? (.)/, (_, c) => c.toUpperCase());
// Writes one answer into the report book.
function mark(name, points) {
  scores.push(points);
  if (points) addKuti();
  const row = $("results").insertRow();
  const subject = row.insertCell(), answer = document.createElement("span");
  subject.textContent = subjectOf(i);
  answer.textContent = name;
  subject.append(answer);
  row.insertCell().textContent = points;
  i++;
}

function score(name, points) {
  clearInterval(timer);
  round.done = true;
  mark(name, points);
  attempt.marks.push([name, points]);
  delete attempt.ends;
  save();

  $("form").hidden = $("suggest").hidden = $("clock").hidden = true;
  $("status").textContent = "";
  $("written").textContent = name;
  $("points").textContent = $("got").textContent = points;
  $("prize").replaceChildren(...(points ? [document.querySelector(".kuti").lastChild.cloneNode(true)] : []));
  $("marked").classList.toggle("wah", points >= 85);
  $("comment").textContent = pick(COMMENTS, points);
  $("next").textContent = i < puzzle.questions.length ? "Next question" : "Collect report book";
  if (i === puzzle.questions.length) loadClass(); // ready by the time the report opens
  $("marked").hidden = false;
  $("next").focus({ preventScroll: true });
}

// Under each question: the player's rejected guesses, each with a small flag that reports it to the owner as correct.
function showWrong() {
  const rows = [...$("results").rows];
  for (const guess of attempt.wrong) {
    const cell = rows[guess[0]]?.cells[0];
    if (!cell) continue;
    const line = document.createElement("div"), said = document.createElement("s"), button = document.createElement("button");
    line.className = "wrong";
    said.textContent = guess[1];
    button.type = "button";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg"), use = document.createElementNS(icon.namespaceURI, "use");
    use.setAttribute("href", "#flag");
    icon.setAttribute("aria-hidden", "true");
    icon.append(use);
    button.append(icon);
    const label = (text) => { button.title = text; button.setAttribute("aria-label", `${text}: ${guess[1]}`); };
    const sent = () => { label("Reported"); button.disabled = true; button.classList.add("sent"); };
    label("Report: this should count");
    if (guess[2]) sent();
    button.onclick = async () => {
      button.disabled = true;
      $("sheetStatus").textContent = "";
      try {
        await api("/api/dispute", { day: puzzle.day, n: guess[0], answer: guess[1] });
      } catch {
        button.disabled = false;
        $("sheetStatus").textContent = "Could not report it. Try again.";
        return;
      }
      guess[2] = true;
      save();
      sent();
      $("sheetStatus").textContent = `Reported "${guess[1]}" as a correct answer. Today's marks stay the same.`;
    };
    line.append(said, button);
    cell.append(line);
  }
}

// Fetched only now: the page holds no answers while the paper is open.
async function showSheet() {
  let sheet;
  try {
    sheet = await api(`/api/sheet?day=${puzzle.day}`);
  } catch {
    $("sheetStatus").textContent = "Could not load the accepted answers. Refresh the page to try again.";
    return;
  }
  const rows = [...$("results").rows];
  sheet.forEach((bands, n) => {
    const row = document.createElement("tr"), cell = row.insertCell(), key = document.createElement("details");
    const title = document.createElement("summary"), list = document.createElement("dl");
    const [[top, best]] = bands;
    if (attempt.marks[n][1] < top) {
      const missed = document.createElement("p"), name = document.createElement("b");
      missed.className = "best";
      name.textContent = best.join(", ");
      missed.append(`Top answer, ${top} marks: `, name);
      rows[n].cells[0].append(missed);
    }
    row.className = "key";
    cell.colSpan = 2;
    title.textContent = "Accepted answers";
    title.setAttribute("aria-label", `Accepted answers: ${subjectOf(n)}`);
    for (const [points, names] of bands) {
      const marks = document.createElement("dt"), line = document.createElement("dd");
      marks.textContent = points;
      names.forEach((name, k) => {
        let entry = name;
        if (points === attempt.marks[n][1] && name === attempt.marks[n][0]) {
          entry = document.createElement("b");
          entry.textContent = `${name} (yours)`;
        }
        line.append(k ? ", " : "", entry);
      });
      list.append(marks, line);
    }
    key.append(title, list);
    cell.append(key);
    rows[n].after(row);
  });
}

// The shared picture: the report book as a 1080 x 1350 image. No questions or answers, so it spoils nothing.
async function drawReport({ name, date, place, marks, total, max, position, remark }) {
  const wide = "Archivo, Arial, sans-serif", student = "Student, cursive", teacher = "Teacher, cursive";
  await Promise.all([document.fonts.load(`800 expanded 40px ${wide}`), document.fonts.load(`40px ${student}`), document.fonts.load(`40px ${teacher}`)]);
  const W = 1080, H = 1350, L = 100, R = 980;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H }), c = canvas.getContext("2d");
  const text = (words, x, y, font, colour, align = "left") => { c.font = font; c.fillStyle = colour; c.textAlign = align; c.fillText(words, x, y);
    if (font.includes("Teacher")) { c.strokeStyle = colour; c.lineWidth = 2; c.strokeText(words, x, y); } }; // a fine pen, thickened as on the page
  const line = (x1, y1, x2, y2, colour, width = 2) => { c.strokeStyle = colour; c.lineWidth = width; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  // a printed label, then handwriting on a line, made smaller if it is too long
  const field = (label, words, x, end, y) => {
    text(label, x, y, "34px Arial, sans-serif", "#4d443c");
    const from = x + c.measureText(label).width + 16;
    line(from, y + 6, end, y + 6, "#4d443c");
    c.font = `68px ${student}`;
    text(words, from + 6, y - 4, `${Math.min(68, 68 * (end - from - 10) / c.measureText(words).width)}px ${student}`, "#1b3a9c");
  };

  // red cloth cover, cream page
  c.fillStyle = "#c23e2d";
  c.fillRect(0, 0, W, H);
  for (let n = 0; n < H; n += 3) line(0, n, W, n, "#0000000d", 1);
  for (let n = 0; n < W; n += 3) line(n, 0, n, H, "#0000000d", 1);
  c.fillStyle = "#f1ead9";
  c.fillRect(44, 44, W - 88, H - 88);
  text("Ulu Primary School", L, 136, `800 expanded 47px ${wide}`, "#1c1513");
  field("Name", name, L, 570, 240);
  field("Date", date, 590, R, 240);
  text("Posted to", L, 330, `800 expanded 38px ${wide}`, "#1c1513");

  // rubber stamp: on one line or two, whichever is bigger, on its own canvas so the ink can be patchy
  const stamp = Object.assign(document.createElement("canvas"), { width: 900, height: 330 }), s = stamp.getContext("2d");
  const words = place.toUpperCase().split(" "), STAMP = (size) => `900 ${size}px ${wide}`;
  s.font = STAMP(100);
  const best = [[words.join(" ")], [words.slice(0, -1).join(" "), words.at(-1)]].filter((lines) => lines[0]).map((lines) => {
    const across = Math.max(...lines.map((l) => s.measureText(l).width)) / 100;
    return { lines, across, size: Math.min(205, 780 / across, 205 / (lines.length * .84)) };
  }).reduce((a, b) => (b.size > a.size ? b : a));
  const { lines, size } = best, high = lines.length * size * .84 + 40, across = best.across * size + 64;
  s.translate(8, 165);
  s.rotate(-.045);
  s.strokeStyle = s.fillStyle = "#5b2a86";
  s.lineWidth = 11;
  s.lineJoin = "round";
  s.strokeRect(10, -high / 2 + 12, across, high);
  s.font = STAMP(size);
  lines.forEach((l, n) => s.fillText(l, 42, -high / 2 + 32 + size * (.78 + n * .84)));
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.globalCompositeOperation = "destination-out";
  for (let n = 0; n < 5000; n++) { s.globalAlpha = Math.random() * .7; s.fillRect(Math.random() * 900, Math.random() * 330, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5); }
  c.drawImage(stamp, L - 8, 325);

  // marks
  for (const y of [650, 657, 846, 853]) line(L, y, R, y, "#4d443c");
  line(L, 716, R, 716, "#b9ab92");
  const cell = (R - L) / marks.length;
  marks.forEach((points, n) => {
    if (n) line(L + n * cell, 660, L + n * cell, 843, "#b9ab92");
    text(`Q${n + 1}`, L + (n + .5) * cell, 699, "700 34px Arial, sans-serif", "#4d443c", "center");
    text(points, L + (n + .5) * cell, 813, `92px ${teacher}`, "#cf1f1f", "center");
  });
  field("Total", `${total} / ${max}`, L, 520, 940);
  field("Position", position, 540, R, 940);

  // teacher's remark
  c.font = `70px ${teacher}`;
  let row = "", y = 1024;
  for (const word of remark.split(" ")) {
    if (row && c.measureText(`${row} ${word}`).width > R - L) { text(row, L, y, c.font, "#cf1f1f"); row = word; y += 62; }
    else row = row ? `${row} ${word}` : word;
  }
  text(row, L, y, c.font, "#cf1f1f");

  // the kuti-kuti won
  const won = marks.filter(Boolean).length, step = Math.min(108, 540 / won);
  for (let n = 1; n <= won; n++) {
    const piece = new Image(), drawn = [$("gold"), ...$(`kuti${Math.min(n, KUTI)}`).children];
    piece.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 64 64">${drawn.map((part) => new XMLSerializer().serializeToString(part)).join("")}</svg>`)}`;
    await piece.decode();
    c.drawImage(piece, L + (n - 1) * step, 1158, step - 10, step - 10);
  }
  text("How ulu can you go?", R, 1202, "700 32px Arial, sans-serif", "#4d443c", "right");
  text(location.host, R, 1246, "700 32px Arial, sans-serif", "#4d443c", "right");
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

// Box and whisker: lowest to highest, the middle half boxed, a line at the median, and you in red.
function drawClass(total, max, others) {
  const [low, lower, median, upper, high] = fiveNumbers([...others, total]);
  const put = (id, from, to = from) => {
    $(id).style.left = `${(from / max) * 100}%`;
    $(id).style.width = to > from ? `${((to - from) / max) * 100}%` : "";
  };
  put("whisker", low, high);
  put("box", lower, upper);
  put("middle", median);
  put("me", total);
  put("meLabel", total);
  $("meLabel").style.translate = `${(-total / max) * 100}%`; // stays inside the graph at either end
  $("meLabel").textContent = `You: ${total}`;
  $("scale").replaceChildren(...[0, 1, 2, 3, 4, 5].map((n) => {
    const tick = document.createElement("span");
    tick.textContent = (max * n) / 5;
    return tick;
  }));
  $("summary").replaceChildren(...[["Low", low], ["Lower quartile", lower], ["Median", median], ["Upper quartile", upper], ["High", high]].map(([label, marks]) => {
    const pair = document.createElement("div"), name = document.createElement("dt"), value = document.createElement("dd");
    name.textContent = label;
    value.textContent = Math.round(marks);
    pair.append(name, value);
    return pair;
  }));
}

async function finish() {
  showWrong();
  showSheet();
  if (!attempt.done) count("finish", Math.round((Date.now() - attempt.began) / 1000)); // no start time gives NaN, which is sent as null
  attempt.done = true;
  save();
  $("again").textContent = puzzle.day < sgDay() ? "Today's paper is late. Check back soon." : "One paper a day. The next one opens at 12am.";
  const total = sum(scores);
  const max = puzzle.questions.length * 100;
  const part = total / max;
  const [, place, remark] = STOPS.findLast(([need]) => part >= need);
  let struck = 0;
  for (const [, name] of STOPS) {
    const li = document.createElement("li");
    li.append(document.createElement(name === place ? "b" : "s"));
    if (name !== place) li.firstChild.style.setProperty("--n", struck++);
    li.firstChild.textContent = name;
    $("stops").append(li);
  }
  $("place").textContent = place;
  $("max").textContent = $("outOf").textContent = max;
  $("total").textContent = $("score").textContent = total;
  $("percent").textContent = `${Math.round(part * 100)}%`;
  $("grade").textContent = pick(GRADES, part * 100);
  $("note").textContent = pick(NOTES, part * 100);
  $("remark").textContent = remark;
  $(part >= 0.5 ? "fail" : "pass").className = "struck";
  $("paper").hidden = true;
  $("report").hidden = false;
  scrollTo(0, 0);
  $("share").focus({ preventScroll: true });

  // the rest waits for the class, but not for long
  let others = othersIn(await Promise.race([loadClass(), new Promise((done) => setTimeout(done, 4000, []))]), total), rank;
  const real = others.length >= ENOUGH;
  if (real) rank = standing(total, others);
  else {
    const spread = spreadOf(puzzle.odds), ahead = aheadOf(total, spread);
    others = classmates(spread);
    rank = { place: 1 + Math.round((CLASS - 1) * (1 - ahead)), ahead };
  }
  $("position").textContent = `${ordinal(rank.place)} out of ${others.length + 1}`;
  const percentile = Math.min(99, Math.max(1, Math.round(rank.ahead * 100)));
  $("percentile").textContent = ordinal(percentile);
  $("ahead").textContent = `ahead of ${percentile}% of the class`;
  $("compared").textContent = real ? `Compared with ${others.length} other players so far.` : "Estimated class. Real players show here once enough have finished.";
  drawClass(total, max, others);

  const squares = scores.map((p) => (p >= 85 ? "🟥" : p >= 30 ? "🟨" : p ? "⬜" : "⬛")).join("");
  const text = `Ulu ${total}/${max}. Posted to ${place} ${squares}`;
  // drawn before the button is pressed: phones open the share sheet only straight after a tap
  let picture;
  drawReport({ name: attempt.name, date: $("rdate").textContent, place, marks: scores, total, max, position: $("position").textContent, remark })
    .then((blob) => {
      picture = new File([blob], "ulu-report.png", { type: "image/png" });
      const reader = new FileReader(); // the page's security policy allows data: images only
      reader.onload = () => { $("picture").src = reader.result; };
      reader.readAsDataURL(blob);
    })
    .catch(() => {}); // no picture: the text is shared instead
  $("copyImage").hidden = !window.ClipboardItem;
  $("copyImage").onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
      $("copyImage").textContent = "Image copied";
    } catch { $("copyImage").textContent = "Could not copy"; }
  };
  $("saveImage").onclick = () => {
    const link = document.createElement("a");
    link.href = $("picture").src;
    link.download = `ulu-${attempt.day}.png`;
    link.click();
  };
  $("share").onclick = async () => {
    const words = `${text} ${location.origin}`;
    if ($("picture").src) {
      $("picture").alt = `Report book: ${text}`;
      $("shared").hidden = false;
      $("shared").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
    }
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        const withPicture = { text: words, files: [picture] };
        return await navigator.share(picture && navigator.canShare?.(withPicture) ? withPicture : { text, url: location.origin });
      }
      if (picture && window.ClipboardItem) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": picture, "text/plain": new Blob([words], { type: "text/plain" }) })]);
          $("share").textContent = "Picture copied";
          return;
        } catch { /* this browser copies text only */ }
      }
      await navigator.clipboard.writeText(words);
      $("share").textContent = "Copied";
    } catch (e) {
      if (e.name !== "AbortError") $("shareStatus").textContent = words;
    }
  };
}

$("cover").onsubmit = begin;
$("form").onsubmit = (e) => { e.preventDefault(); submit(); };
$("answer").oninput = () => { $("suggest").hidden = true; $("status").textContent = ""; };
$("next").onclick = () => {
  turnPage();
  if (i < puzzle.questions.length) return show();
  $("report").classList.add("fresh"); // not on a revisit, where the result is old news
  finish();
};
// won pieces can be flicked, as in the real game
document.onclick = (e) => {
  const piece = e.target.closest(".kuti svg");
  if (!piece || calm.matches) return;
  piece.animate([
    { transform: "translateY(0) rotateX(0)", easing: "ease-out" },
    { transform: "translateY(-2.5rem) rotateX(270deg)", easing: "ease-in" },
    { transform: "translateY(0) rotateX(540deg)" },
  ], 500);
};

count("visit");
// Already played today: straight to the report. Half done: carry on.
const saved = recall();
if (saved) $("name").value = saved.name; // regulars do not write their name again
if (saved?.day === sgDay()) {
  $("begin").textContent = "Continue examination";
  if (saved.done) begin();
}
// a tab left open overnight picks up the new paper
document.onvisibilitychange = () => { if (!document.hidden && !$("report").hidden && puzzle.day !== sgDay()) location.reload(); };
