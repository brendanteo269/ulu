"use strict";

// Each question: answers grouped by points. "a|b" = same answer, two spellings.
// ponytail: hand-picked tiers and exact matching. Upgrade to real play counts (needs a backend) once there are players.
const QUESTIONS = [
  ["Name a station on the East-West Line", {
    10: "Bugis,City Hall,Raffles Place,Jurong East,Tampines,Bedok,Changi Airport|Changi",
    30: "Pasir Ris,Clementi,Paya Lebar,Outram Park|Outram,Tanjong Pagar,Buona Vista,Boon Lay,Tanah Merah",
    60: "Simei,Eunos,Aljunied,Kallang,Lavender,Tiong Bahru,Redhill,Queenstown,Pioneer,Joo Koon,Expo,Lakeside",
    85: "Kembangan,Commonwealth,Dover,Chinese Garden,Tuas Link",
    100: "Gul Circle,Tuas Crescent,Tuas West Road|Tuas West Rd" }],
  ["Name a hawker dish", {
    10: "Chicken Rice,Laksa,Char Kway Teow,Nasi Lemak,Chilli Crab",
    30: "Hokkien Mee,Bak Chor Mee,Satay,Roti Prata|Prata,Wanton Mee|Wonton Mee,Bak Kut Teh,Carrot Cake|Chai Tow Kway",
    60: "Mee Rebus,Mee Siam,Lor Mee,Oyster Omelette|Orh Luak,Rojak,Mee Goreng,Economic Rice|Cai Fan|Cai Png,Yong Tau Foo,Nasi Padang",
    85: "Kway Chap,Chwee Kueh,Popiah,Fish Soup,Duck Rice,Nasi Biryani|Biryani,Soto|Mee Soto",
    100: "Satay Bee Hoon,Tutu Kueh,Orh Nee,Sup Tulang|Sop Tulang,Putu Mayam,Turtle Soup,Ban Mian" }],
  ["Name an island that is part of Singapore (not the main one)", {
    10: "Sentosa,Pulau Ubin|Ubin",
    30: "St John's Island|St Johns,Pulau Tekong|Tekong,Kusu Island|Kusu,Jurong Island",
    60: "Lazarus Island|Lazarus,Sisters Islands|Sisters Island,Coney Island|Pulau Serangoon,Pulau Semakau|Semakau",
    85: "Pulau Hantu|Hantu,Pulau Bukom|Bukom,Pulau Brani|Brani",
    100: "Pulau Seringat|Seringat,Pulau Sudong|Sudong,Pulau Pawai|Pawai,Pulau Senang|Senang,Pulau Satumu|Satumu,Pulau Jong|Jong,Pulau Sebarok|Sebarok,Pulau Biola|Biola" }],
  ["Name a Singlish word", {
    10: "Lah,Lor,Shiok,Kiasu,Chope",
    30: "Leh,Sia,Paiseh,Alamak,Walao|Wah Lao,Blur,Sian,Makan",
    60: "Bojio,Jialat,Atas,Ulu,Kaypoh|Kpo,Tapao|Dabao,Lepak,Meh",
    85: "Kiasi,Sabo,Chiong,Lobang,Liao,Steady,Buay Tahan",
    100: "Agak Agak|Agak,Goondu,Suaku,Cheem,Sotong,Obiang,Gostan" }],
  ["Name an HDB town", {
    10: "Tampines,Woodlands,Yishun,Ang Mo Kio|AMK,Bedok",
    30: "Jurong West,Sengkang,Punggol,Hougang,Toa Payoh,Pasir Ris",
    60: "Bishan,Clementi,Choa Chu Kang|CCK,Bukit Batok,Queenstown,Serangoon,Sembawang,Jurong East",
    85: "Bukit Merah,Bukit Panjang,Geylang,Kallang/Whampoa|Kallang|Whampoa",
    100: "Tengah,Marine Parade,Central Area" }],
  ["Name a drink you can order at a kopitiam", {
    10: "Kopi,Teh,Milo",
    30: "Kopi O,Teh O,Teh Tarik,Bandung,Kopi C,Teh C",
    60: "Barley,Sugarcane|Sugarcane Juice,Chin Chow|Grass Jelly,Lime Juice,Milo Dinosaur,Yuan Yang",
    85: "Kopi Gao,Teh Peng,Kopi Siew Dai,Teh Halia,Michael Jackson",
    100: "Tak Kiu,Diao Yu,Kopi Gu You,Kopi Di Lo" }],
  ["Name a National Day song", {
    10: "Home,Count On Me Singapore|Count On Me",
    30: "We Are Singapore,Stand Up For Singapore,One People One Nation One Singapore",
    60: "Where I Belong,We Will Get There,Our Singapore",
    85: "Reach Out For The Skies,My Island Home,There's No Place I'd Rather Be",
    100: "Together,Shine For Singapore,Moments Of Magic,Love At First Light,Will You" }],
];

const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function buildLookup(questions) {
  return questions.map(([, tiers]) => {
    const map = new Map();
    for (const [points, list] of Object.entries(tiers))
      for (const entry of list.split(",")) {
        const names = entry.split("|");
        for (const n of names) {
          if (map.has(norm(n))) throw new Error("duplicate answer: " + n);
          map.set(norm(n), [names[0], +points]);
        }
      }
    return map;
  });
}

function start() {
  const lookup = buildLookup(QUESTIONS);
  const $ = id => document.getElementById(id);
  let i = 0, scores = [], timer;

  function show() {
    let left = 20;
    const status = () => $("status").textContent = `Question ${i + 1} of ${QUESTIONS.length} · ${left}s`;
    status();
    $("question").textContent = QUESTIONS[i][0];
    $("question").hidden = $("form").hidden = false;
    $("next").hidden = true;
    $("answer").value = "";
    $("answer").focus();
    timer = setInterval(() => { left--; status(); if (!left) lock(); }, 1000);
  }

  function lock() {
    clearInterval(timer);
    const typed = $("answer").value.trim();
    const [name, points] = lookup[i].get(norm(typed)) ?? [typed || "No answer", 0];
    scores.push(points);
    const li = document.createElement("li");
    li.textContent = `${name}: ${points}`;
    $("results").append(li);
    $("form").hidden = true;
    $("next").hidden = false;
    $("status").textContent = points ? `+${points}` : "0. Not on the list.";
    $("next").textContent = ++i < QUESTIONS.length ? "Next" : "See how ulu";
  }

  function finish() {
    const total = scores.reduce((a, b) => a + b, 0);
    const rank = total >= 500 ? "Lim Chu Kang level ulu" : total >= 300 ? "Quite ulu" : total >= 150 ? "Heartlander" : "Orchard Road tourist";
    $("question").hidden = true;
    $("status").textContent = `${total}/700. ${rank}.`;
    const share = `Ulu ${total}/700 ${scores.map(p => p >= 85 ? "🟥" : p >= 30 ? "🟨" : p ? "⬜" : "⬛").join("")}`;
    $("next").textContent = "Copy result";
    $("next").onclick = () => navigator.clipboard.writeText(share)
      .then(() => $("next").textContent = "Copied", () => $("status").textContent = share);
  }

  $("form").onsubmit = e => { e.preventDefault(); lock(); };
  $("next").onclick = () => i < QUESTIONS.length ? show() : finish();
}

if (typeof document === "undefined") module.exports = { QUESTIONS, norm, buildLookup };
else start();
