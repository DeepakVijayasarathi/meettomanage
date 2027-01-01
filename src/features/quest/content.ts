/*
 * The phonics quest's own words, pictures and story. Levels follow the usual synthetic-phonics order,
 * and every word to be sounded out uses only sounds taught by that level.
 */

export interface PickQuestion {
  kind: "pick";
  prompt: string;
  /** Read aloud when the question appears and from the speaker button. */
  say: string;
  /** Shown large above the choices; empty when the child must rely on listening. */
  show: string;
  choices: { label: string; value: string }[];
  answer: string;
  /** What this question practises, for the report by sound. */
  sounds: string[];
}

export interface BuildQuestion {
  kind: "build";
  prompt: string;
  say: string;
  show: string;
  /** The right tiles in order. */
  parts: string[];
  tiles: string[];
  sounds: string[];
}

export type Question = PickQuestion | BuildQuestion;

interface Word { parts: string[]; picture: string }
interface Sentence { text: string; picture: string }
export interface Level {
  friend: string;
  face: string;
  sounds: string[];
  words: Word[];
  tricky: string[];
  sentences: Sentence[];
}

export const STEPS = [
  { name: "Sounds", icon: "👂" },
  { name: "Read", icon: "📖" },
  { name: "Spell", icon: "🔤" },
  { name: "Tricky words", icon: "✨" },
  { name: "Spell tricky", icon: "🪄" },
  { name: "Sentences", icon: "💬" },
] as const;

/** A sound said with a word that starts or ends with it: a computer voice can't say a bare sound well. */
const SPOKEN: Record<string, string> = {
  s: "sss, as in sun", a: "a, as in apple", t: "t, as in tap", p: "p, as in pin", i: "i, as in insect", n: "nnn, as in net",
  m: "mmm, as in moon", d: "d, as in dog", g: "g, as in goat", o: "o, as in orange", c: "k, as in cat", k: "k, as in kite",
  ck: "k, as at the end of duck", e: "e, as in egg", u: "u, as in umbrella", r: "rrr, as in rat", h: "h, as in hat",
  b: "b, as in bat", f: "fff, as in fish", l: "lll, as in leg", sh: "shh, as in ship", ch: "ch, as in chick",
  th: "th, as in thumb", ng: "ng, as at the end of ring",
};

const w = (parts: string, picture: string): Word => ({ parts: parts.split("-"), picture });

export const LEVELS: Level[] = [
  {
    friend: "Pip the hedgehog", face: "🦔", sounds: ["s", "a", "t", "p"],
    words: [w("t-a-p", "🚰"), w("p-a-t", "✋"), w("s-a-t", "🪑")],
    tricky: ["the", "to"],
    sentences: [{ text: "a tap", picture: "🚰" }, { text: "pat, pat", picture: "✋" }, { text: "sat", picture: "🪑" }],
  },
  {
    friend: "Bo the rabbit", face: "🐰", sounds: ["i", "n", "m", "d"],
    words: [w("m-a-n", "👨"), w("m-a-p", "🗺️"), w("p-i-n", "📌"), w("p-a-n", "🍳"), w("a-n-t", "🐜")],
    tricky: ["I", "no"],
    sentences: [{ text: "a man and a map", picture: "👨🗺️" }, { text: "an ant in a pan", picture: "🐜🍳" }, { text: "a pin in a map", picture: "📌🗺️" }],
  },
  {
    friend: "Tilly the turtle", face: "🐢", sounds: ["g", "o", "c", "k"],
    words: [w("d-o-g", "🐶"), w("c-a-t", "🐱"), w("p-i-g", "🐷"), w("p-o-t", "🍲"), w("c-a-p", "🧢")],
    tricky: ["go", "into"],
    sentences: [{ text: "a dog and a cat", picture: "🐶🐱" }, { text: "a pig in a cap", picture: "🐷🧢" }, { text: "a cat in a pot", picture: "🐱🍲" }],
  },
  {
    friend: "Momo the monkey", face: "🐵", sounds: ["ck", "e", "u", "r"],
    words: [w("d-u-ck", "🦆"), w("s-u-n", "☀️"), w("r-a-t", "🐀"), w("s-o-ck", "🧦"), w("c-u-p", "🥤"), w("p-e-n", "🖊️")],
    tricky: ["he", "she"],
    sentences: [{ text: "a duck in the sun", picture: "🦆☀️" }, { text: "a rat in a sock", picture: "🐀🧦" }, { text: "a pen in a cup", picture: "🖊️🥤" }],
  },
  {
    friend: "Finn the fox", face: "🦊", sounds: ["h", "b", "f", "l"],
    words: [w("h-a-t", "🎩"), w("b-u-s", "🚌"), w("b-e-d", "🛏️"), w("l-e-g", "🦵"), w("f-r-o-g", "🐸"), w("b-a-t", "🦇")],
    tricky: ["we", "me"],
    sentences: [{ text: "a frog on a bed", picture: "🐸🛏️" }, { text: "a cat on a bus", picture: "🐱🚌" }, { text: "a bat in a hat", picture: "🦇🎩" }],
  },
  {
    friend: "Luna the whale", face: "🐳", sounds: ["sh", "ch", "th", "ng"],
    words: [w("sh-i-p", "🚢"), w("f-i-sh", "🐟"), w("r-i-ng", "💍"), w("ch-i-ck", "🐤"), w("b-a-th", "🛁"), w("k-i-ng", "🤴")],
    tricky: ["was", "you"],
    sentences: [{ text: "a fish and a ship", picture: "🐟🚢" }, { text: "a chick in a bath", picture: "🐤🛁" }, { text: "the king has a ring", picture: "🤴💍" }],
  },
];

export const SHOP = [
  { key: "balloon", name: "Balloon", picture: "🎈", cost: 5 },
  { key: "flower", name: "Flower", picture: "🌸", cost: 6 },
  { key: "glasses", name: "Glasses", picture: "👓", cost: 8 },
  { key: "hat", name: "Top hat", picture: "🎩", cost: 12 },
  { key: "crown", name: "Crown", picture: "👑", cost: 20 },
  { key: "rocket", name: "Rocket", picture: "🚀", cost: 25 },
];

type Random = () => number;

function shuffle<T>(items: T[], random: Random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const plain = (value: string) => ({ label: value, value });

/** The questions for one step of one level (both counted from 1). */
export function questionsFor(level: number, step: number, random: Random = Math.random): Question[] {
  const here = LEVELS[level - 1];
  const taught = LEVELS.slice(0, level).flatMap((l) => l.sounds);
  const allTricky = LEVELS.flatMap((l) => l.tricky);
  const others = <T,>(pool: T[], not: T, count: number) => shuffle(pool.filter((x) => x !== not), random).slice(0, count);
  const withChoices = (answer: string, pool: string[]) => shuffle([answer, ...others(pool, answer, 2)], random).map(plain);

  switch (step) {
    case 1:
      return shuffle(here.sounds, random).map((sound) => ({
        kind: "pick", prompt: "Tap the sound you hear", say: `Tap the letters that say ${SPOKEN[sound]}`, show: "",
        choices: withChoices(sound, taught), answer: sound, sounds: [sound],
      }));
    case 2:
      return shuffle(here.words, random).slice(0, 4).map((word) => ({
        kind: "pick", prompt: "Sound it out, then tap the picture", say: "Sound out the word, then tap its picture.", show: word.parts.join(""),
        choices: shuffle([word, ...others(here.words, word, 2)], random).map((x) => ({ label: x.picture, value: x.parts.join("") })),
        answer: word.parts.join(""), sounds: word.parts,
      }));
    case 3:
      return shuffle(here.words, random).slice(0, 3).map((word) => ({
        kind: "build", prompt: "Spell the word", say: `Spell the word ${word.parts.join("")}`, show: word.picture,
        parts: word.parts, sounds: word.parts,
        tiles: shuffle([...word.parts, ...shuffle(taught.filter((s) => !word.parts.includes(s)), random).slice(0, 2)], random),
      }));
    case 4:
      return shuffle([...here.tricky, ...here.tricky], random).map((word) => ({
        kind: "pick", prompt: "Tap the word you hear", say: `Tap the word, ${word}`, show: "",
        choices: withChoices(word, allTricky), answer: word, sounds: [`word:${word}`],
      }));
    case 5:
      return shuffle(here.tricky, random).map((word) => {
        const parts = word.split("");
        const extra = shuffle("abcdefghilmnoprstuwy".split("").filter((l) => !parts.includes(l)), random).slice(0, 2);
        return { kind: "build", prompt: "Spell the tricky word", say: `Spell the word ${word}`, show: "", parts, tiles: shuffle([...parts, ...extra], random), sounds: [`word:${word}`] };
      });
    default:
      return shuffle(here.sentences, random).map((sentence) => ({
        kind: "pick", prompt: "Read, then tap the picture", say: "Read the sentence, then tap its picture.", show: sentence.text,
        choices: shuffle(here.sentences, random).map((x) => ({ label: x.picture, value: x.text })),
        answer: sentence.text, sounds: ["sentences"],
      }));
  }
}

/** Where a step sits on the map: steps open one after another, level by level. */
export const stepIndex = (level: number, step: number) => (level - 1) * STEPS.length + step - 1;
export const TOTAL_STEPS = LEVELS.length * STEPS.length;
