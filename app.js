"use strict";

// Each question: answers grouped by points. "a|b" = same answer, two spellings.
// ponytail: hand-picked tiers and exact matching. Upgrade to real play counts (needs a backend) once there are players.
const QUESTIONS = [
  ["Name a station on the East-West Line", {
    10: "Eunos,Changi Airport|Changi,Tanah Merah,Expo",
    15: "Tuas Link",
    30: "Jurong East,Outram Park|Outram,Raffles Place,City Hall,Pasir Ris,Paya Lebar,Bugis",
    60: "Clementi,Tampines,Buona Vista,Boon Lay,Dover,Commonwealth,Tanjong Pagar,Lavender,Joo Koon,Kallang",
    85: "Redhill,Bedok,Aljunied,Chinese Garden,Queenstown,Lakeside,Pioneer,Tiong Bahru,Simei,Kembangan,Tuas West Road|Tuas West Rd,Tuas Crescent",
    100: "Gul Circle" }],
  ["Name a hawker dish", {
    10: "Chicken Rice|Hainanese Chicken Rice,Laksa,Char Kway Teow,Nasi Lemak,Chilli Crab|Chili Crab",
    15: "Chwee Kueh",
    30: "Hokkien Mee,Bak Chor Mee,Satay,Roti Prata|Prata,Wanton Mee|Wonton Mee,Bak Kut Teh,Carrot Cake|Chai Tow Kway,Kaya Toast,Nasi Goreng,Curry Puff|Epok Epok,Ice Kacang",
    60: "Mee Rebus,Mee Siam,Lor Mee,Oyster Omelette|Orh Luak|Or Luak,Rojak,Mee Goreng,Economic Rice|Cai Fan|Cai Png,Yong Tau Foo,Nasi Padang,Fishball Noodles,Fish Head Curry,Murtabak,Dosa|Thosai,Chendol,Black Pepper Crab,Hokkien Prawn Mee|Prawn Noodles|Hae Mee",
    85: "Kway Chap,Popiah,Fish Soup,Duck Rice,Nasi Biryani|Biryani|Nasi Briyani|Briyani,Soto|Mee Soto,Char Siew Rice|Char Siu Rice,Sambal Stingray,Lontong,Otak Otak|Otah,Vadai,Roti John,Mee Pok,Appam,Cheng Tng,Tau Suan,Youtiao,Teochew Porridge|Teochew Muay,Satay Bee Hoon,Orh Nee,Sup Tulang|Sop Tulang|Soup Tulang,Putu Mayam,Turtle Soup,Ban Mian,Soon Kueh|Soon Kway,Ham Chim Peng,Min Chiang Kueh,Kueh Pie Tee|Pie Tee,Ayam Penyet,Ayam Buah Keluak,Pulut Hitam,Bubur Cha Cha,Ngoh Hiang,Har Cheong Gai,Frog Leg Porridge,Pig's Organ Soup,Cereal Prawns,Bak Chang,Crab Bee Hoon,Lapis Sagu",
    100: "Tutu Kueh|Kueh Tutu" }],
  ["Name an island that is part of Singapore (not the main one)", {
    10: "Sentosa|Pulau Blakang Mati|Blakang Mati,Pedra Branca,Jurong Island,Pulau Tekong|Tekong,Pulau Ubin|Ubin,St John's Island|St Johns|St John|Saint John's Island|Pulau Sakijang Bendera,Pulau Semakau|Semakau",
    15: "Lazarus Island|Lazarus|Pulau Sakijang Pelepah",
    30: "Coney Island|Pulau Serangoon,Kusu Island|Kusu,Pulau Sudong|Sudong,Pulau Brani|Brani,Pulau Bukom|Bukom,Pulau Bukom Kechil|Bukom Kechil,Pulau Senang|Senang,Sisters' Islands|Sisters Island|Big Sister's Island|Little Sister's Island|Pulau Subar Laut|Pulau Subar Darat,Pulau Pawai|Pawai,Pulau Palawan|Palawan",
    60: "Pulau Satumu|Satumu,Pulau Seletar|Seletar,Keppel Island|Pulau Keppel,Pulau Jong|Jong,Pulau Tekukor|Tekukor,Pulau Biola|Biola,Pulau Samulun|Samulun,Pulau Sekudu|Sekudu,Pulau Sarimbun|Sarimbun,Pulau Seringat|Seringat,Pulau Anak Bukom|Anak Bukom",
    85: "Batu Belalai,Coral Island,Pearl Island,Pulau Bajau|Bajau,Pulau Berkas|Berkas,Pulau Buloh|Buloh,Pulau Damar Laut|Damar Laut,Pulau Damien|Damien,Pulau Ketam|Ketam,Pulau Khatib Bongsu|Khatib Bongsu,Pulau Malang Siajar|Malang Siajar,Pulau Pergam|Pergam,Pulau Punggol Barat|Punggol Barat,Pulau Punggol Timor|Punggol Timor,Pulau Renggis|Renggis,Pulau Salu|Salu,Pulau Sebarok|Sebarok,Pulau Seringat Kechil|Seringat Kechil,Pulau Ular|Ular,Pulau Unum|Unum,Sandy Island,Sultan Shoal",
    100: "Pulau Hantu|Hantu" }],
  ["Name a Singlish word", {
    10: "Lah|La,Lor,Shiok,Kiasu,Chope",
    15: "Goondu",
    30: "Leh,Sia,Paiseh,Alamak,Walao|Wah Lao,Blur,Ang Mo|Ang Moh,Aiyo|Aiyoh|Aiya|Aiyah,Sian,Makan,Kena,Siao",
    60: "Bojio,Jialat,Atas,Ulu,Kaypoh|Kpo,Tapao|Dabao,Lepak,Meh,Sui|Swee,Suay,Botak,Hao Lian,Bo Chup|Boh Chup,Heng,Huat,Jio,Tahan,Ah Beng,Ah Lian,Act Blur",
    85: "Kiasi,Sabo,Chiong,Lobang,Liao,Steady,Buay Tahan,Chin Chai,Pang Seh,Belanja,Gahmen,Chao Keng,Buaya,Jelak,Rabak,Pon,Mati,Tekan,Paktor,Balik Kampung|Balik Kampong,Gabra,Kilat,Cabut,Agak Agak|Agak|Agakration,Suaku|Swaku,Cheem|Chim,Sotong,Obiang|Orbit,Abuden,Leh Chey,Mabuk,Garang,Eye Power,Sampat,Pai Kia,Chio Bu,Barang Barang,Chop Chop,Steady Pom Pi Pi",
    100: "Gostan" }],
  ["Name an HDB town", {
    10: "Tampines,Geylang,Ang Mo Kio|AMK",
    15: "Bukit Timah",
    30: "Central Area,Kallang/Whampoa|Kallang|Whampoa,Woodlands,Bukit Merah,Punggol",
    60: "Yishun,Bishan,Toa Payoh,Queenstown,Sembawang,Choa Chu Kang|CCK,Bedok,Clementi",
    85: "Hougang,Sengkang,Bukit Batok,Jurong East,Bukit Panjang,Pasir Ris,Serangoon,Marine Parade,Jurong West",
    100: "Tengah" }],
  ["Name a drink you can order at a kopitiam", {
    10: "Kopi|Coffee,Teh|Tea,Milo",
    15: "Michael Jackson",
    30: "Kopi O,Teh O,Teh Tarik,Bandung,Kopi C,Teh C,Kopi Peng|Iced Kopi,Milo Peng|Iced Milo",
    60: "Barley,Sugarcane|Sugarcane Juice,Chin Chow|Grass Jelly,Lime Juice,Milo Dinosaur,Yuan Yang|Kopi Cham|Cham,Kopi O Kosong,Teh O Kosong,Kopi O Peng,Teh O Peng,Kopi Kosong,Teh Kosong",
    85: "Kopi Gao,Teh Peng,Kopi Siew Dai,Teh Halia,Teh Siew Dai,Teh Gao,Kopi C Kosong,Teh C Kosong,Teh C Peng,Kopi C Peng,Tak Kiu,Kopi Gu You,Kopi Di Lo,Kopi Siew Siew Dai,Kopi Gah Dai,Kopi Poh,Teh Poh",
    100: "Diao Yu|Tiao Hir" }],
  ["Name a National Day song", {
    10: "Home,Count On Me Singapore|Count On Me",
    15: "Reach Out For The Skies",
    30: "We Are Singapore,Stand Up For Singapore,One People One Nation One Singapore",
    60: "Where I Belong,We Will Get There,Our Singapore,One United People,Shine for Singapore,The Road Ahead,Stronger Together,Shine Your Light,Not Alone,Here We Are",
    85: "My Island Home,There's No Place I'd Rather Be,One Singapore,Song for Singapore,In a Heartbeat,Tomorrow's Here Today,Because It's Singapore,Everything I Am,What Do You See,Giants,Sparkle,You'll Be Okay,Together,Love At First Light,Will You,Shine on Me,It's the Little Things",
    100: "Moments Of Magic" }],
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
