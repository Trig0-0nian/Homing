// "a couple of minutes", "দুইশ মিটার", "cuadra y media" -> metres.

const N = {};
const put = (v, words) => words.split(" ").forEach((w) => (N[w] = v));
put(1, "a an one ek ekta এক একটা una uno un first 1st prothom প্রথম primera la");
put(2, "two dui du duita duto দুই দুইটা dos second 2nd ditiyo দ্বিতীয় segunda couple par");
put(3, "three tin tinta তিন তিনটা tres third 3rd tritiyo তৃতীয় tercera few koyek কয়েক");
put(4, "four char চার cuatro fourth 4th cuarta"); put(5, "five pach panch পাঁচ cinco fifth 5th"); put(6, "six choy chhoy ছয় seis"); put(7, "seven shat sat সাত siete");
put(8, "eight aat at আট ocho"); put(9, "nine noy নয় nueve"); put(10, "ten dosh দশ diez"); put(12, "twelve baro বারো doce"); put(15, "fifteen ponero পনেরো quince");
put(20, "twenty bish বিশ veinte"); put(30, "thirty trish ত্রিশ treinta"); put(50, "fifty ponchash পঞ্চাশ cincuenta"); put(100, "hundred eksho একশ একশো cien ciento"); put(200, "duisho দুইশ দুইশো doscientos"); put(300, "tinsho তিনশ trescientos"); put(500, "pachsho পাঁচশ quinientos");
put(0.5, "half adha আধা media medio ½"); put(1.5, "1½ der দেড়"); put(2.5, "arai আড়াই");

const MINUTE = /^(min|mins|minute|minutes|minit|miniter|minuto|minutos|মিনিট|মিনিটের)$/;
const HOUSE = /^(house|houses|door|doors|building|buildings|gate|casa|casas|puerta|বাড়ি|বাড়ির|বাসা|bari|barir|basha|basa|দোকান|dokan)$/;
const BLOCK = /^(block|blocks|cuadra|cuadras|cuadrita|cuadritas|c|calles)$/;
const LANE = /^(street|streets|lane|lanes|গলি|goli)$/;
const RIDE = /^(rickshaw|drive|driving|ride|car|bike|cng|auto|রিকশায়|rickshay)$/;
const LONG = /^(km|kilometre|kilometer|kilometres|kilometers|kilo|kilometro|kilómetro|কিলোমিটার|কিলো)$/;

export const BLOCK_METRES = 92;

export function parseDistance(words, block = BLOCK_METRES) {
  const list = words.map((w) => w.toLowerCase().replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)));
  let n = null, vague = false, unit = null;
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (/^\d+-\d+$/.test(w)) { const [a, b] = w.split("-").map(Number); n = (a + b) / 2; vague = true; continue; }
    if (/^\d+([.,]\d+)?$/.test(w)) { const v = parseFloat(w.replace(",", ".")); n = n && n < 10 && v === 2 && list[i - 1] === "1" ? n : n === null ? v : (vague = true, (n + v) / 2); continue; }
    if (w in N && !(w === "c")) {
      const v = N[w];
      if (n === null) n = v === 0.5 && unit ? 1.5 : v;       // "cuadra y media" is one and a half
      else if (v === 100 && n < 20) n *= 100;
      else if (v === 0.5) n += 0.5;                       // "cuadra y media", "one and a half"
      else if (n === 1 && ["couple", "few", "par"].includes(w)) n = v;
      else if (v > 1) { n = (n + v) / 2; vague = true; }    // "two or three"
    }
    if (/^(couple|few|koyek|কয়েক|about|around|maybe|like|unos|como|par|some)$/.test(w)) vague = true;
    if (MINUTE.test(w)) unit = "minute";
    else if (RIDE.test(w) && unit === "minute") unit = "ride";
    else if (LONG.test(w)) unit = "km";
    else if (/^miles?$/.test(w)) unit = "mile";
    else if (HOUSE.test(w)) unit ||= "house";
    else if (BLOCK.test(w)) unit = "block";
    else if (LANE.test(w)) unit = "lane";
    else if (/^(feet|foot|ফুট)$/.test(w)) unit ||= "foot";
    else if (/^(vara|varas|vrs)$/.test(w)) unit = "vara";
    else if (/^(steps|paces|pasos|কদম|kodom)$/.test(w)) unit = "step";
    else if (/^(হাত|hat)$/.test(w)) unit = "hand";
    else if (/^(m|mts|metre|metres|meter|meters|metro|metros|মিটার|mitar|yard|yards|গজ|goj)$/.test(w)) unit = "metre";
  }
  if (unit === null && n === null) return null;
  if (n === null) n = 1;
  const bare = unit === null; // "two blocks north, one east": the unit is carried over by the parser
  if (bare) unit = n >= 20 ? "metre" : "minute";
  const size = { minute: 75, ride: 210, km: 1000, mile: 1609, house: 13, block, lane: 55, foot: 0.305, vara: 0.84, step: 0.72, hand: 0.46, metre: 1 }[unit];
  return { metres: Math.max(4, n * size), n, unit, bare, vague: vague || unit === "minute" || unit === "ride", time: unit === "minute" || unit === "ride" };
}
