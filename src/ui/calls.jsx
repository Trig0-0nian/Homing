// The switchboard. Each caller stands somewhere real on the map; their answers are worked
// out from that spot, so nothing here is scripted beyond the first thing they say.
export const CALLS = {
  kolmipur: [
    { who: "A daughter", lang: "en", x: 84, y: 176, text: "My father fell down. We're behind the big mosque, there is a pond right beside the house." },
    { who: "A courier", lang: "en", x: -196, y: 16, text: "Bike's dead. I went past Rahim's tea stall and I'm not at the rail gate yet." },
    { who: "একজন মা", lang: "bn", x: 512, y: 118, text: "আমার ছেলের খুব জ্বর। আমরা নদীর ওপারে, মসজিদের কাছে।" },
    { who: "A visitor", lang: "en", x: 118, y: 104, text: "I'm standing where the old cinema used to be, I think. I can see a water tower." },
    { who: "Ekjon chhatro", lang: "rb", x: -452, y: 54, text: "Accident hoise vai. College er kache, station er oi pashe." },
    { who: "A shopkeeper", lang: "en", x: 246, y: -196, text: "Fire in the next room! Past the hospital, near the madrasa. If you see the pond you've gone too far." },
  ],
  higueron: [
    { who: "Una vecina", lang: "es", x: 80, y: 118, text: "De donde fue el cine, dos cuadras al lago y una arriba. Venga rápido." },
    { who: "Un chofer", lang: "es", x: 330, y: -28, text: "Estoy por donde estaba el higuerón, media cuadra arriba. Se ve el estadio." },
    { who: "A traveller", lang: "en", x: -392, y: 176, text: "I'm lost. There's a church in front of me and I can smell the lake, sort of. Near a bakery?" },
    { who: "Un estudiante", lang: "es", x: 44, y: -282, text: "Al norte del instituto, entre la pulpería La Bendición y la carretera." },
    { who: "Una abuela", lang: "es", x: -300, y: 66, text: "Vivo a la orilla del cauce, cerca de la repostería Norma." },
  ],
};

export const TRIES = {
  kolmipur: [
    ["English", "Two minutes past Rahim's tea stall. If you see the river you've gone too far."],
    ["বাংলা", "আমি নদীর ওপারে, মসজিদের পেছনে। একটা মোবাইল টাওয়ার দেখা যায়।"],
    ["Banglish", "station theke neme bot gacher kache, train er awaj shona jay"],
    ["By ear and nose", "I can hear trains. I can smell the brick kiln. I can't see the river."],
  ],
  higueron: [
    ["Español", "De donde fue el cine, dos cuadras al lago y una arriba"],
    ["English", "From the fig tree that fell, one block toward the lake. You can see the stadium."],
    ["Al otro lado", "Al otro lado del cauce, frente a la iglesia Santa Ana"],
  ],
  real: [["English", "Behind the school, near a park, I can hear the main road"]],
};
export const OPENING = "My father fell. We're behind the big mosque, there's a pond beside us.";
