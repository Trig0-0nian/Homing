// One plain noun per landmark kind, for places that have no name of their own.
export const NOUN = {
  mosque: ["mosque", "মসজিদ", "mosjid", "la mezquita"], temple: ["temple", "মন্দির", "mondir", "el templo"], church: ["church", "গির্জা", "girja", "la iglesia"],
  school: ["school", "স্কুল", "school", "la escuela"], market: ["market", "বাজার", "bazar", "el mercado"], shop: ["grocery shop", "মুদি দোকান", "mudi dokan", "la pulpería"],
  teastall: ["tea stall", "চায়ের দোকান", "cha er dokan", "el puesto de café"], pharmacy: ["pharmacy", "ফার্মেসি", "farmacy", "la farmacia"], hospital: ["clinic", "হাসপাতাল", "hospital", "la clínica"],
  bank: ["bank", "ব্যাংক", "bank", "el banco"], petrol: ["petrol pump", "পেট্রোল পাম্প", "petrol pump", "la gasolinera"], busstand: ["bus stand", "বাস স্ট্যান্ড", "bus stand", "la parada de buses"],
  station: ["train station", "রেল স্টেশন", "rail station", "la estación de tren"], railway: ["railway line", "রেললাইন", "rail line", "la línea del tren"], bridge: ["bridge", "ব্রিজ", "bridge", "el puente"],
  river: ["river", "নদী", "nodi", "el río"], pond: ["pond", "পুকুর", "pukur", "la laguna"], lake: ["lake", "লেক", "lake", "el lago"], tree: ["banyan tree", "বটগাছ", "bot gach", "el árbol"],
  field: ["playing field", "মাঠ", "math", "la cancha"], watertower: ["water tower", "পানির ট্যাংক", "panir tank", "el tanque de agua"], mobiletower: ["mobile tower", "মোবাইল টাওয়ার", "mobile tower", "la antena"],
  chimney: ["brick kiln", "ইটভাটা", "it bhata", "la chimenea"], graveyard: ["graveyard", "কবরস্থান", "koborsthan", "el cementerio"], cinema: ["cinema", "সিনেমা হল", "cinema hall", "el cine"],
  police: ["police station", "থানা", "thana", "la policía"], postoffice: ["post office", "পোস্ট অফিস", "post office", "el correo"], tubewell: ["tube well", "টিউবওয়েল", "tubewell", "el pozo"],
  statue: ["monument", "শহীদ মিনার", "shohid minar", "la estatua"], bakery: ["bakery", "বেকারি", "bakery", "la panadería"], barber: ["barber shop", "সেলুন", "selun", "la barbería"],
  restaurant: ["restaurant", "ভাতের হোটেল", "vater hotel", "el restaurante"], crossing: ["crossing", "মোড়", "mor", "los semáforos"], park: ["park", "পার্ক", "park", "el parque"],
  road: ["main road", "মেইন রোড", "main road", "la carretera"], hotel: ["hotel", "আবাসিক হোটেল", "abashik hotel", "el hotel"], garage: ["garage", "গ্যারেজ", "garage", "el taller"], canal: ["canal", "খাল", "khal", "el cauce"],
};
export const LANGS = { en: 0, bn: 1, rb: 2, es: 3 };

export function noun(L, lang) {
  const own = L.say?.[lang];
  if (own) return own;
  const base = (NOUN[L.cat] || NOUN.shop)[LANGS[lang]];
  // One of several with no name of its own: "a tea stall", not "the tea stall".
  const some = L.unique === false;
  if (lang === "en") return (some ? (/^[aeiou]/.test(base) ? "an " : "a ") : "the ") + base;
  if (lang === "es" && some) return base.replace(/^la /, "una ").replace(/^el /, "un ").replace(/^los /, "unos ");
  return base;
}

// Words that name a kind of place rather than one place.
export const COMMON = new Set(Object.values(NOUN).flat().flatMap((s) => s.toLowerCase().split(" ")).concat("the and a an el la los las de del road street mosque masjid jame ghat bazaar bazar big old new small boro choto main central primary high girls north south east west water bus rail train gate line tower hall stand stall shop store house home".split(" ")));
