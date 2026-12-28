"use strict";
// The page holds no answers: the server picks the questions and scores each guess.

const $ = (id) => document.getElementById(id);
let puzzle, i = 0, scores = [], timer, round;

// Town to ulu: share of the maximum score needed to reach each stop, and what the teacher writes there.
const STOPS = [
  [0, "Dhoby Ghaut", "Never left town. Please see me."],
  [0.12, "Toa Payoh", "Can do better. Explore more."],
  [0.25, "Bedok", "Fair effort. Some heartland knowledge."],
  [0.4, "Jurong East", "Good. Has clearly been past Clementi."],
  [0.55, "Tuas", "Very good. Knows the far corners."],
  [0.7, "Lim Chu Kang", "Outstanding. Extremely ulu."],
];
const GRADES = [[85, "A1"], [65, "B3"], [50, "C5"], [35, "D7"], [15, "E8"], [0, "F9"]];
const grade = (marks) => GRADES.find(([need]) => marks >= need)[1];

async function api(path, body) {
  const options = body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, options);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

function show() {
  let left = 20;
  const tick = () => {
    $("clock").textContent = `${left}s`;
    $("left").value = left;
    $("timer").classList.toggle("low", left <= 5);
  };
  $("count").textContent = `Question ${i + 1} of ${puzzle.questions.length}`;
  round = { expired: false, busy: false };
  tick();
  $("status").textContent = "";
  $("question").textContent = puzzle.questions[i];
  $("ask").hidden = $("form").hidden = $("timer").hidden = false;
  $("rules").hidden = true;
  $("suggest").hidden = $("next").hidden = true;
  $("answer").value = "";
  $("answer").focus();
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
      $("status").textContent = "Could not reach the server. Press Lock in to retry.";
      return;
    } finally {
      mine.busy = false;
    }
  }
  if (result.status === "scored") return score(result.name, result.points);
  if (mine.expired) return score(typed || "No answer", 0);
  if (!typed) return ($("status").textContent = "Type an answer first.");
  if (result.status === "suggest") {
    $("status").textContent = `Did you mean ${result.name}?`;
    $("yes").textContent = `Yes, submit ${result.name}`;
    $("yes").onclick = () => { $("answer").value = result.name; submit(); };
    $("suggest").hidden = false;
    $("yes").focus();
  } else {
    $("status").textContent = `"${typed}" is not on the list. Try another.`;
    $("answer").select();
  }
}

function score(name, points) {
  clearInterval(timer);
  round.done = true;
  scores.push(points);
  const row = $("results").insertRow();
  for (const text of [i + 1, name, points, grade(points)]) row.insertCell().textContent = text;
  $("form").hidden = $("suggest").hidden = true;
  $("next").hidden = false;
  $("status").textContent = points ? `${points} / 100` : "Time is up. 0 / 100";
  $("next").textContent = ++i < puzzle.questions.length ? "Next question" : "Collect report card";
  $("next").focus();
}

function finish() {
  const total = scores.reduce((a, b) => a + b, 0);
  const max = puzzle.questions.length * 100;
  const part = total / max;
  const stop = STOPS.findLast(([need]) => part >= need);
  const [, place, remarks] = stop;
  $("ask").hidden = $("timer").hidden = true;
  $("status").textContent = "";
  document.body.classList.add("done");
  $("title").textContent = "Report Card";
  $("subtitle").textContent = `Ulu examination, ${puzzle.day}`;
  $("report").hidden = false;
  $("total").textContent = `${total}/${max}`;
  $("grade").textContent = grade(part * 100);
  $("place").textContent = `How ulu: ${place}`;
  $("remarks").textContent = remarks;
  // next frame, so the marker is seen travelling out from town
  requestAnimationFrame(() => requestAnimationFrame(() => $("you").style.setProperty("--at", `${Math.min(part / 0.7, 1) * 100}%`)));
  const share = `Ulu ${total}/${max}, made it to ${place} ${scores.map((p) => (p >= 85 ? "🟥" : p >= 30 ? "🟨" : p ? "⬜" : "⬛")).join("")} ${location.origin}`;
  $("next").textContent = "Copy report card";
  $("next").onclick = () => navigator.clipboard.writeText(share)
    .then(() => ($("next").textContent = "Copied"), () => ($("status").textContent = share));
}

async function next() {
  if (!puzzle) {
    try {
      puzzle = await api("/api/puzzle");
    } catch {
      $("status").textContent = "Could not load today's puzzle. Try again.";
      return;
    }
  }
  if (i < puzzle.questions.length) show();
  else finish();
}

$("form").onsubmit = (e) => { e.preventDefault(); submit(); };
$("answer").oninput = () => ($("suggest").hidden = true);
$("no").onclick = () => { $("suggest").hidden = true; $("status").textContent = ""; $("answer").select(); };
$("next").onclick = next;
