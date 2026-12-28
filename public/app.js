"use strict";
// The page holds no answers: the server picks the questions and scores each guess.

const $ = (id) => document.getElementById(id);
const SECONDS = 20;
let puzzle, i = 0, scores = [], timer, round;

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
const pick = (table, n) => table.find(([need]) => n >= need)[1];

async function api(path, body) {
  const options = body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, options);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

function eraser() {
  for (const tray of document.querySelectorAll(".erasers")) tray.append(document.createElement("i"));
}

async function begin(e) {
  e.preventDefault();
  if (puzzle) return;
  $("begin").disabled = true;
  try {
    puzzle = await api("/api/puzzle");
  } catch {
    $("coverStatus").textContent = "Could not load today's paper. Try again.";
    $("begin").disabled = false;
    return;
  }
  const date = new Date(`${puzzle.day}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
  $("pupil").textContent = $("rname").textContent = $("name").value.trim() || "Ah Boy";
  $("date").textContent = $("rdate").textContent = date;
  $("paper").hidden = false;
  $("cover").inert = true;
  $("cover").classList.add("open");
  setTimeout(() => ($("cover").hidden = true), 900);
  show();
}

function show() {
  let left = SECONDS;
  const tick = () => {
    $("left").textContent = left;
    $("margin").style.setProperty("--spent", 1 - left / SECONDS);
    $("paper").classList.toggle("low", left <= 5);
  };
  round = { expired: false, busy: false };
  $("count").textContent = `Question ${i + 1} of ${puzzle.questions.length}`;
  $("question").textContent = puzzle.questions[i];
  $("status").textContent = $("tries").textContent = "";
  $("form").hidden = $("clock").hidden = false;
  $("suggest").hidden = $("marked").hidden = true;
  $("answer").value = "";
  $("answer").focus({ preventScroll: true });
  scrollTo(0, 0);
  tick();
  timer = setInterval(() => {
    left--;
    tick();
    if (!left) {
      clearInterval(timer);
      round.expired = true;
      submit(); // whatever is in the box counts if it is exactly right
    }
  }, 1000);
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
  if (mine.expired) return score(typed || "No answer", 0);
  if (!typed) return ($("status").textContent = "Write an answer first.");
  if (result.status === "suggest") {
    $("status").textContent = `Did you mean ${result.name}?`;
    $("yes").textContent = `Yes, submit ${result.name}`;
    $("yes").onclick = () => { $("answer").value = result.name; submit(); };
    $("suggest").hidden = false;
    $("yes").focus();
  } else {
    // crossed out on the paper, like a real wrong answer
    const wrong = document.createElement("s");
    wrong.textContent = typed;
    $("tries").append(wrong, " ");
    $("status").textContent = "Not accepted. Try another.";
    $("answer").value = "";
    $("answer").focus();
  }
}

function score(name, points) {
  clearInterval(timer);
  round.done = true;
  scores.push(points);
  if (points) eraser();
  const row = $("results").insertRow();
  const subject = row.insertCell(), answer = document.createElement("span");
  subject.textContent = puzzle.questions[i].replace(/^Name an? (.)/, (_, c) => c.toUpperCase());
  answer.textContent = name;
  subject.append(answer);
  row.insertCell().textContent = 100;
  row.insertCell().textContent = points;

  $("form").hidden = $("suggest").hidden = $("clock").hidden = true;
  $("status").textContent = "";
  $("written").textContent = name;
  $("points").textContent = points;
  $("comment").textContent = pick(COMMENTS, points);
  $("next").textContent = ++i < puzzle.questions.length ? "Next question" : "Collect report book";
  $("marked").hidden = false;
  $("next").focus({ preventScroll: true });
}

function finish() {
  const total = scores.reduce((a, b) => a + b, 0);
  const max = puzzle.questions.length * 100;
  const part = total / max;
  const [, place, remark] = STOPS.findLast(([need]) => part >= need);
  for (const [, name] of STOPS) {
    const li = document.createElement("li");
    li.append(document.createElement(name === place ? "b" : "s"));
    li.firstChild.textContent = name;
    $("stops").append(li);
  }
  $("place").textContent = place;
  $("max").textContent = max;
  $("total").textContent = total;
  $("percent").textContent = `${Math.round(part * 100)}%`;
  $("grade").textContent = pick(GRADES, part * 100);
  $("remark").textContent = remark;
  $(part >= 0.5 ? "fail" : "pass").className = "struck";
  $("paper").hidden = true;
  $("report").hidden = false;
  scrollTo(0, 0);
  $("share").focus({ preventScroll: true });

  const squares = scores.map((p) => (p >= 85 ? "🟥" : p >= 30 ? "🟨" : p ? "⬜" : "⬛")).join("");
  const text = `Ulu ${total}/${max}. Posted to ${place} ${squares}`;
  $("share").onclick = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ text, url: location.origin });
      await navigator.clipboard.writeText(`${text} ${location.origin}`);
      $("share").textContent = "Copied";
    } catch (e) {
      if (e.name !== "AbortError") $("shareStatus").textContent = `${text} ${location.origin}`;
    }
  };
}

$("cover").onsubmit = begin;
$("form").onsubmit = (e) => { e.preventDefault(); submit(); };
$("answer").oninput = () => { $("suggest").hidden = true; $("status").textContent = ""; };
$("no").onclick = () => { $("suggest").hidden = true; $("status").textContent = ""; $("answer").select(); };
$("next").onclick = () => (i < puzzle.questions.length ? show() : finish());
