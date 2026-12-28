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
    10: "Chicken Rice|Hainanese Chicken Rice,Laksa,Char Kway Teow,Nasi Lemak,Chilli Crab|Chili Crab",
    30: "Hokkien Mee,Bak Chor Mee,Satay,Roti Prata|Prata,Wanton Mee|Wonton Mee,Bak Kut Teh,Carrot Cake|Chai Tow Kway,Kaya Toast,Nasi Goreng,Curry Puff|Epok Epok,Ice Kacang",
    60: "Mee Rebus,Mee Siam,Lor Mee,Oyster Omelette|Orh Luak|Or Luak,Rojak,Mee Goreng,Economic Rice|Cai Fan|Cai Png,Yong Tau Foo,Nasi Padang,Fishball Noodles,Fish Head Curry,Murtabak,Dosa|Thosai,Chendol,Black Pepper Crab,Hokkien Prawn Mee|Prawn Noodles|Hae Mee",
    85: "Kway Chap,Chwee Kueh,Popiah,Fish Soup,Duck Rice,Nasi Biryani|Biryani|Nasi Briyani|Briyani,Soto|Mee Soto,Char Siew Rice|Char Siu Rice,Sambal Stingray,Lontong,Otak Otak|Otah,Vadai,Roti John,Mee Pok,Appam,Cheng Tng,Tau Suan,Youtiao,Teochew Porridge|Teochew Muay",
    100: "Satay Bee Hoon,Tutu Kueh|Kueh Tutu,Orh Nee,Sup Tulang|Sop Tulang|Soup Tulang,Putu Mayam,Turtle Soup,Ban Mian,Soon Kueh|Soon Kway,Ham Chim Peng,Min Chiang Kueh,Kueh Pie Tee|Pie Tee,Ayam Penyet,Ayam Buah Keluak,Pulut Hitam,Bubur Cha Cha,Ngoh Hiang,Har Cheong Gai,Frog Leg Porridge,Pig's Organ Soup,Cereal Prawns,Bak Chang,Crab Bee Hoon,Lapis Sagu" }],
  ["Name an island that is part of Singapore (not the main one)", {
    10: "Sentosa|Pulau Blakang Mati|Blakang Mati,Pulau Ubin|Ubin",
    30: "St John's Island|St Johns|St John|Saint John's Island|Pulau Sakijang Bendera,Pulau Tekong|Tekong,Kusu Island|Kusu,Jurong Island",
    60: "Lazarus Island|Lazarus|Pulau Sakijang Pelepah,Sisters Islands|Sisters Island|Big Sister's Island|Little Sister's Island|Pulau Subar Laut|Pulau Subar Darat,Coney Island|Pulau Serangoon,Pulau Semakau|Semakau",
    85: "Pulau Hantu|Hantu,Pulau Bukom|Bukom,Pulau Brani|Brani,Pulau Seletar|Seletar,Pulau Tekukor|Tekukor,Pearl Island,Coral Island,Sandy Island,Pedra Branca",
    100: "Pulau Seringat|Seringat,Pulau Sudong|Sudong,Pulau Pawai|Pawai,Pulau Senang|Senang,Pulau Satumu|Satumu,Pulau Jong|Jong,Pulau Sebarok|Sebarok,Pulau Biola|Biola,Pulau Buloh|Buloh,Pulau Sarimbun|Sarimbun,Pulau Ketam|Ketam,Pulau Khatib Bongsu|Khatib Bongsu,Pulau Palawan|Palawan,Pulau Salu|Salu,Pulau Samulun|Samulun,Pulau Damar Laut|Damar Laut,Pulau Damien|Damien,Pulau Ular|Ular,Pulau Unum|Unum,Pulau Pergam|Pergam,Pulau Bajau|Bajau,Pulau Anak Bukom|Anak Bukom,Pulau Berkas|Berkas,Pulau Renggis|Renggis,Pulau Malang Siajar|Malang Siajar,Pulau Seringat Kechil|Seringat Kechil,Pulau Punggol Barat|Punggol Barat,Pulau Punggol Timor|Punggol Timor,Pulau Sekudu|Sekudu,Pulau Bukom Kechil|Bukom Kechil,Keppel Island|Pulau Keppel,Sultan Shoal,Batu Belalai" }],
  ["Name a Singlish word", {
    10: "Lah|La,Lor,Shiok,Kiasu,Chope",
    30: "Leh,Sia,Paiseh,Alamak,Walao|Wah Lao,Blur,Ang Mo|Ang Moh,Aiyo|Aiyoh|Aiya|Aiyah,Sian,Makan,Kena,Siao",
    60: "Bojio,Jialat,Atas,Ulu,Kaypoh|Kpo,Tapao|Dabao,Lepak,Meh,Sui|Swee,Suay,Botak,Hao Lian,Bo Chup|Boh Chup,Heng,Huat,Jio,Tahan,Ah Beng,Ah Lian,Act Blur",
    85: "Kiasi,Sabo,Chiong,Lobang,Liao,Steady,Buay Tahan,Chin Chai,Pang Seh,Belanja,Gahmen,Chao Keng,Buaya,Jelak,Rabak,Pon,Mati,Tekan,Paktor,Balik Kampung|Balik Kampong,Gabra,Kilat,Cabut",
    100: "Agak Agak|Agak|Agakration,Goondu,Suaku|Swaku,Cheem|Chim,Sotong,Obiang|Orbit,Gostan,Abuden,Leh Chey,Mabuk,Garang,Eye Power,Sampat,Pai Kia,Chio Bu,Barang Barang,Chop Chop,Steady Pom Pi Pi" }],
  ["Name an HDB town", {
    10: "Tampines,Woodlands,Yishun,Ang Mo Kio|AMK,Bedok",
    30: "Jurong West,Sengkang,Punggol,Hougang,Toa Payoh,Pasir Ris",
    60: "Bishan,Clementi,Choa Chu Kang|CCK,Bukit Batok,Queenstown,Serangoon,Sembawang,Jurong East",
    85: "Bukit Merah,Bukit Panjang,Geylang,Kallang/Whampoa|Kallang|Whampoa",
    100: "Tengah,Marine Parade,Central Area,Bukit Timah" }],
  ["Name a drink you can order at a kopitiam", {
    10: "Kopi|Coffee,Teh|Tea,Milo",
    30: "Kopi O,Teh O,Teh Tarik,Bandung,Kopi C,Teh C,Kopi Peng|Iced Kopi,Milo Peng|Iced Milo",
    60: "Barley,Sugarcane|Sugarcane Juice,Chin Chow|Grass Jelly,Lime Juice,Milo Dinosaur,Yuan Yang|Kopi Cham|Cham,Kopi O Kosong,Teh O Kosong,Kopi O Peng,Teh O Peng,Kopi Kosong,Teh Kosong",
    85: "Kopi Gao,Teh Peng,Kopi Siew Dai,Teh Halia,Michael Jackson,Teh Siew Dai,Teh Gao,Kopi C Kosong,Teh C Kosong,Teh C Peng,Kopi C Peng",
    100: "Tak Kiu,Diao Yu|Tiao Hir,Kopi Gu You,Kopi Di Lo,Kopi Siew Siew Dai,Kopi Gah Dai,Kopi Poh,Teh Poh" }],
  ["Name a National Day song", {
    10: "Home,Count On Me Singapore|Count On Me",
    30: "We Are Singapore,Stand Up For Singapore,One People One Nation One Singapore",
    60: "Where I Belong,We Will Get There,Our Singapore,One United People,Shine for Singapore,The Road Ahead,Stronger Together,Shine Your Light,Not Alone,Here We Are",
    85: "Reach Out For The Skies,My Island Home,There's No Place I'd Rather Be,One Singapore,Song for Singapore,In a Heartbeat,Tomorrow's Here Today,Because It's Singapore,Everything I Am,What Do You See,Giants,Sparkle,You'll Be Okay",
    100: "Together,Moments Of Magic,Love At First Light,Will You,Shine on Me,It's the Little Things" }],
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
