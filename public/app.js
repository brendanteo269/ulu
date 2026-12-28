"use strict";
// The page holds no answers: the server picks the questions and scores each guess.

const $ = (id) => document.getElementById(id);
let puzzle, i = 0, scores = [], timer, round;

// Town to ulu: share of the maximum score needed to reach each stop.
const STOPS = [[0, "Dhoby Ghaut"], [0.12, "Toa Payoh"], [0.25, "Bedok"], [0.4, "Jurong East"], [0.55, "Tuas"], [0.7, "Lim Chu Kang"]];

// Moves the marker and returns the furthest stop reached.
function travel() {
  const share = scores.reduce((a, b) => a + b, 0) / (puzzle.questions.length * 100);
  const place = STOPS.findLast(([need]) => share >= need)[1];
  $("you").style.setProperty("--at", `${Math.min(share / 0.7, 1) * 100}%`);
  $("place").textContent = `You're at ${place}`;
  return place;
}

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
  $("question").hidden = $("form").hidden = $("timer").hidden = false;
  $("tagline").hidden = true;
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
  const li = document.createElement("li");
  const who = document.createElement("span"), worth = document.createElement("span");
  who.textContent = name;
  worth.textContent = points;
  li.append(who, worth);
  $("results").append(li);
  $("form").hidden = $("suggest").hidden = true;
  $("next").hidden = false;
  travel();
  $("status").textContent = points ? `+${points}` : "Time is up. 0.";
  $("next").textContent = ++i < puzzle.questions.length ? "Next" : "See how ulu";
  $("next").focus();
}

function finish() {
  const total = scores.reduce((a, b) => a + b, 0);
  const max = puzzle.questions.length * 100;
  const place = travel();
  $("question").hidden = $("timer").hidden = true;
  $("status").textContent = `${total} of ${max} points.`;
  const share = `Ulu ${total}/${max}, made it to ${place} ${scores.map((p) => (p >= 85 ? "🟥" : p >= 30 ? "🟨" : p ? "⬜" : "⬛")).join("")} ${location.origin}`;
  $("next").textContent = "Copy result";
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
