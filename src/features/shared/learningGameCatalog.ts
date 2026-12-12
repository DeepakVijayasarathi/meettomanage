/** Shapes and the built-in starter catalogue for the Learning Game Centre. The platform console can replace or extend these. */
export type GameCategory = "Phonics" | "Grammar" | "English" | "Abacus";
export const GAME_CATEGORIES: GameCategory[] = ["Phonics", "Grammar", "English", "Abacus"];

export interface ChoiceRound { prompt: string; visual: string; emoji: string; speech: string; answer: string; choices: string[] }
export interface LearningGameContent { rounds?: ChoiceRound[]; targets?: number[] }
export interface LearningGame {
  id?: string; slug: string; title: string; description: string; category: GameCategory;
  ageLabel: string; durationLabel: string; skill: string; gameType: "choice" | "abacus";
  content: LearningGameContent; isActive: boolean; sortOrder: number;
}

const round = (prompt: string, visual: string, answer: string, choices: string[], emoji = "", speech = ""): ChoiceRound => ({ prompt, visual, emoji, speech, answer, choices });
const game = (slug: string, title: string, category: GameCategory, description: string, skill: string, ageLabel: string, rounds: ChoiceRound[], sortOrder: number): LearningGame => ({
  slug, title, description, category, ageLabel, durationLabel: "3–5 min", skill, gameType: "choice", content: { rounds }, isActive: true, sortOrder,
});
const abacus = (slug: string, title: string, description: string, targets: number[], sortOrder: number): LearningGame => ({
  slug, title, description, category: "Abacus", ageLabel: "Ages 5–9", durationLabel: "4–6 min", skill: "Number sense", gameType: "abacus", content: { targets }, isActive: true, sortOrder,
});

const FIRST = "Which letter makes the first sound?";
const NEXT = "Which letter completes the word?";
const rhyme = (word: string, emoji: string, answer: string, choices: string[]) => round(`Which word rhymes with “${word}”?`, word, answer, choices, emoji, `${word}. Find the word that rhymes with ${word}.`);

export const BUILT_IN_GAMES: LearningGame[] = [
  game("sounds", "Beginning Sound Hero", "Phonics", "Listen to a word and choose its first sound.", "Sound recognition", "Ages 4–7", [
    round(FIRST, "sun", "S", ["S", "M", "F"], "☀️", "Sun starts with the sss sound"),
    round(FIRST, "moon", "M", ["N", "M", "B"], "🌙", "Moon starts with the mmm sound"),
    round(FIRST, "fish", "F", ["V", "T", "F"], "🐟", "Fish starts with the fff sound"),
    round(FIRST, "ball", "B", ["D", "B", "P"], "⚽", "Ball starts with the buh sound"),
    round(FIRST, "apple", "A", ["E", "O", "A"], "🍎", "Apple starts with the short a sound"),
  ], 10),
  game("builder", "Build the Word", "Phonics", "Find the missing first letter to complete each word.", "Letter–sound mapping", "Ages 5–8", [
    round(NEXT, "_at", "C", ["C", "B", "H"], "🐱", "cat"), round(NEXT, "_og", "D", ["T", "D", "G"], "🐶", "dog"),
    round(NEXT, "_en", "H", ["M", "F", "H"], "🐔", "hen"), round(NEXT, "_ig", "P", ["P", "B", "R"], "🐷", "pig"),
    round(NEXT, "_an", "V", ["W", "V", "F"], "🚐", "van"),
  ], 20),
  game("rhymes", "Rhyme Time", "Phonics", "Hear the target word and find the word that rhymes.", "Phonological awareness", "Ages 5–8", [
    rhyme("cat", "🐱", "hat", ["sun", "hat", "dog"]), rhyme("log", "🪵", "frog", ["frog", "fish", "cake"]),
    rhyme("bee", "🐝", "tree", ["moon", "tree", "book"]), rhyme("star", "⭐", "car", ["cup", "car", "pen"]),
    rhyme("cake", "🍰", "snake", ["snake", "ship", "ball"]),
  ], 30),
  game("ending-sounds", "Ending Sound Detective", "Phonics", "Listen to a word and choose the letter it ends with.", "Final sounds", "Ages 5–7", [
    round("Which letter does the word end with?", "cat", "T", ["T", "K", "P"], "🐱", "Cat. What sound do you hear at the end?"),
    round("Which letter does the word end with?", "dog", "G", ["D", "G", "B"], "🐶", "Dog. What sound do you hear at the end?"),
    round("Which letter does the word end with?", "sun", "N", ["M", "N", "S"], "☀️", "Sun. What sound do you hear at the end?"),
    round("Which letter does the word end with?", "bus", "S", ["S", "Z", "T"], "🚌", "Bus. What sound do you hear at the end?"),
    round("Which letter does the word end with?", "cup", "P", ["B", "P", "T"], "☕", "Cup. What sound do you hear at the end?"),
    round("Which letter does the word end with?", "pen", "N", ["N", "M", "D"], "🖊️", "Pen. What sound do you hear at the end?"),
  ], 40),
  game("short-vowels", "Short Vowel Fix", "Phonics", "Pick the vowel that completes each short word.", "Short vowels", "Ages 5–8", [
    round("Which vowel is missing?", "c_t", "A", ["A", "I", "U"], "🐱", "cat"), round("Which vowel is missing?", "p_g", "I", ["E", "I", "O"], "🐷", "pig"),
    round("Which vowel is missing?", "s_n", "U", ["U", "A", "E"], "☀️", "sun"), round("Which vowel is missing?", "h_n", "E", ["O", "E", "A"], "🐔", "hen"),
    round("Which vowel is missing?", "d_g", "O", ["O", "U", "I"], "🐶", "dog"), round("Which vowel is missing?", "b_s", "U", ["A", "U", "O"], "🚌", "bus"),
  ], 50),
  game("blends", "Blends and Digraphs", "Phonics", "Choose the letters that start each word: fr, dr, sh, cl, st, tr.", "Consonant blends", "Ages 6–9", [
    round("Which letters start the word?", "frog", "fr", ["fr", "br", "gr"], "🐸", "frog"), round("Which letters start the word?", "drum", "dr", ["tr", "dr", "br"], "🥁", "drum"),
    round("Which letters start the word?", "ship", "sh", ["ch", "sh", "th"], "🚢", "ship"), round("Which letters start the word?", "clap", "cl", ["cl", "pl", "fl"], "👏", "clap"),
    round("Which letters start the word?", "star", "st", ["sp", "sk", "st"], "⭐", "star"), round("Which letters start the word?", "tree", "tr", ["tr", "dr", "cr"], "🌳", "tree"),
  ], 60),
  game("a-or-an", "A or An?", "Grammar", "Choose the right article for each picture.", "Articles", "Ages 5–8", [
    round("Which word fits? “___ apple”", "apple", "an", ["a", "an"], "🍎", "Which word fits before apple?"), round("Which word fits? “___ dog”", "dog", "a", ["a", "an"], "🐶", "Which word fits before dog?"),
    round("Which word fits? “___ egg”", "egg", "an", ["a", "an"], "🥚", "Which word fits before egg?"), round("Which word fits? “___ umbrella”", "umbrella", "an", ["a", "an"], "☂️", "Which word fits before umbrella?"),
    round("Which word fits? “___ ball”", "ball", "a", ["a", "an"], "⚽", "Which word fits before ball?"), round("Which word fits? “___ orange”", "orange", "an", ["a", "an"], "🍊", "Which word fits before orange?"),
  ], 70),
  game("noun-or-verb", "Noun or Verb?", "Grammar", "Decide if each word names a thing or shows an action.", "Parts of speech", "Ages 7–10", [
    round("Is this word a noun or a verb?", "run", "Verb", ["Noun", "Verb"], "🏃", "run"), round("Is this word a noun or a verb?", "table", "Noun", ["Noun", "Verb"], "🪑", "table"),
    round("Is this word a noun or a verb?", "jump", "Verb", ["Noun", "Verb"], "🤸", "jump"), round("Is this word a noun or a verb?", "teacher", "Noun", ["Noun", "Verb"], "🧑‍🏫", "teacher"),
    round("Is this word a noun or a verb?", "sing", "Verb", ["Noun", "Verb"], "🎤", "sing"), round("Is this word a noun or a verb?", "river", "Noun", ["Noun", "Verb"], "🏞️", "river"),
  ], 80),
  game("plurals", "One or Many?", "Grammar", "Pick the correct plural for each word.", "Singular and plural", "Ages 6–9", [
    round("What is the plural of this word?", "box", "boxes", ["boxs", "boxes", "boxen"], "📦", "box"), round("What is the plural of this word?", "child", "children", ["childs", "childes", "children"], "🧒", "child"),
    round("What is the plural of this word?", "mouse", "mice", ["mouses", "mice", "mices"], "🐭", "mouse"), round("What is the plural of this word?", "bus", "buses", ["buses", "buss", "busen"], "🚌", "bus"),
    round("What is the plural of this word?", "foot", "feet", ["foots", "feets", "feet"], "🦶", "foot"), round("What is the plural of this word?", "leaf", "leaves", ["leafs", "leaves", "leafes"], "🍃", "leaf"),
  ], 90),
  game("past-tense", "Yesterday I…", "Grammar", "Complete each sentence with the past tense of the verb.", "Past tense", "Ages 7–10", [
    round("I ___ to school yesterday. (go)", "go", "went", ["goed", "went", "gone"], "🏫", "I blank to school yesterday."), round("She ___ an apple. (eat)", "eat", "ate", ["eated", "eat", "ate"], "🍎", "She blank an apple."),
    round("We ___ a rainbow. (see)", "see", "saw", ["saw", "seen", "seed"], "🌈", "We blank a rainbow."), round("They ___ football. (play)", "play", "played", ["played", "plaied", "plod"], "⚽", "They blank football."),
    round("He ___ very fast. (run)", "run", "ran", ["runned", "ran", "run"], "🏃", "He blank very fast."), round("I ___ a letter. (write)", "write", "wrote", ["writed", "wrote", "written"], "✉️", "I blank a letter."),
  ], 100),
  game("is-am-are", "Is, Am or Are?", "Grammar", "Choose the right form of “to be” for each sentence.", "Subject–verb agreement", "Ages 6–9", [
    round("She ___ happy.", "She ___ happy", "is", ["is", "am", "are"], "😊", "She blank happy."), round("I ___ a student.", "I ___ a student", "am", ["is", "am", "are"], "🎒", "I blank a student."),
    round("They ___ playing.", "They ___ playing", "are", ["is", "am", "are"], "🛝", "They blank playing."), round("He ___ tall.", "He ___ tall", "is", ["is", "am", "are"], "🧍", "He blank tall."),
    round("We ___ friends.", "We ___ friends", "are", ["is", "am", "are"], "🤝", "We blank friends."), round("The dogs ___ barking.", "The dogs ___ barking", "are", ["is", "are", "am"], "🐕", "The dogs blank barking."),
  ], 110),
  game("prepositions", "Where Is It?", "Grammar", "Pick the preposition that finishes each sentence.", "Prepositions", "Ages 5–8", [
    round("The cat is ___ the table.", "under", "under", ["on", "under", "in"], "🐱", "The cat is blank the table."), round("The book is ___ the bag.", "in", "in", ["in", "on", "under"], "🎒", "The book is blank the bag."),
    round("The bird sits ___ the tree.", "on", "on", ["under", "on", "at"], "🐦", "The bird sits blank the tree."), round("The ball is ___ the box and the wall.", "between", "between", ["between", "on", "in"], "⚽", "The ball is blank the box and the wall."),
    round("She walks ___ the school.", "to", "to", ["to", "of", "by"], "🏫", "She walks blank the school."), round("The lamp is ___ the sofa.", "behind", "behind", ["behind", "at", "to"], "🛋️", "The lamp is blank the sofa."),
  ], 120),
  game("opposites", "Opposite Words", "English", "Match each word with its opposite.", "Vocabulary", "Ages 5–9", [
    round("What is the opposite of this word?", "hot", "cold", ["cold", "warm", "red"], "🔥", "hot"), round("What is the opposite of this word?", "big", "small", ["tall", "small", "long"], "🐘", "big"),
    round("What is the opposite of this word?", "happy", "sad", ["sad", "glad", "kind"], "😊", "happy"), round("What is the opposite of this word?", "up", "down", ["over", "down", "top"], "⬆️", "up"),
    round("What is the opposite of this word?", "fast", "slow", ["quick", "slow", "late"], "🐇", "fast"), round("What is the opposite of this word?", "day", "night", ["night", "noon", "light"], "☀️", "day"),
  ], 130),
  game("synonyms", "Same Meaning", "English", "Pick the word that means almost the same.", "Synonyms", "Ages 7–10", [
    round("Which word means the same?", "big", "large", ["large", "tiny", "thin"], "🐘", "big"), round("Which word means the same?", "small", "tiny", ["tiny", "huge", "tall"], "🐜", "small"),
    round("Which word means the same?", "happy", "glad", ["angry", "glad", "tired"], "😄", "happy"), round("Which word means the same?", "quick", "fast", ["slow", "fast", "soft"], "⚡", "quick"),
    round("Which word means the same?", "begin", "start", ["start", "stop", "end"], "🏁", "begin"), round("Which word means the same?", "smart", "clever", ["clever", "silly", "shy"], "🧠", "smart"),
  ], 140),
  game("spelling", "Spelling Detective", "English", "Spot the correctly spelled word.", "Spelling", "Ages 7–11", [
    round("Which spelling is correct?", "friend", "friend", ["friend", "freind", "frend"], "🧑‍🤝‍🧑", "friend"), round("Which spelling is correct?", "because", "because", ["becuase", "because", "becouse"], "❓", "because"),
    round("Which spelling is correct?", "beautiful", "beautiful", ["beutiful", "beautifull", "beautiful"], "🌸", "beautiful"), round("Which spelling is correct?", "school", "school", ["scool", "school", "skool"], "🏫", "school"),
    round("Which spelling is correct?", "people", "people", ["poeple", "peaple", "people"], "👥", "people"), round("Which spelling is correct?", "answer", "answer", ["anser", "answer", "ansewr"], "✅", "answer"),
  ], 150),
  game("punctuation", "Punctuation Pro", "English", "Choose the mark that ends each sentence.", "Punctuation", "Ages 6–10", [
    round("What goes at the end? “How are you”", "How are you", "?", [".", "?", "!"], "💬", "How are you"), round("What goes at the end? “I like mangoes”", "I like mangoes", ".", [".", "?", "!"], "🥭", "I like mangoes"),
    round("What goes at the end? “Wow that is amazing”", "Wow that is amazing", "!", [".", "?", "!"], "🤩", "Wow that is amazing"), round("What goes at the end? “Where is my bag”", "Where is my bag", "?", ["?", ".", "!"], "🎒", "Where is my bag"),
    round("What goes at the end? “Close the door”", "Close the door", ".", [".", "!", "?"], "🚪", "Close the door"), round("What goes at the end? “Hooray we won”", "Hooray we won", "!", ["?", "!", "."], "🏆", "Hooray we won"),
  ], 160),
  abacus("abacus", "Abacus Number Builder", "Move beads to build the number shown in each round.", [3, 7, 5, 9, 4], 170),
  abacus("abacus-up-to-ten", "Abacus Big Numbers", "Build larger numbers up to ten on the top row of beads.", [6, 8, 10, 2, 7], 180),
  game("quick-sums", "Quick Sums", "Abacus", "Add and take away small numbers, then choose the answer.", "Mental addition and subtraction", "Ages 5–9", [
    round("What is the answer?", "3 + 4", "7", ["6", "7", "8"], "➕", "three plus four"), round("What is the answer?", "5 + 2", "7", ["6", "7", "9"], "➕", "five plus two"),
    round("What is the answer?", "8 − 3", "5", ["4", "5", "6"], "➖", "eight minus three"), round("What is the answer?", "6 + 6", "12", ["10", "11", "12"], "➕", "six plus six"),
    round("What is the answer?", "9 − 4", "5", ["5", "6", "4"], "➖", "nine minus four"), round("What is the answer?", "7 + 5", "12", ["12", "13", "11"], "➕", "seven plus five"),
  ], 190),
  game("number-neighbours", "Number Neighbours", "Abacus", "Find the number that comes before or after.", "Number order", "Ages 5–8", [
    round("What comes after this number?", "19", "20", ["18", "20", "21"], "➡️", "What comes after nineteen?"), round("What comes before this number?", "50", "49", ["49", "51", "40"], "⬅️", "What comes before fifty?"),
    round("What comes after this number?", "39", "40", ["38", "40", "49"], "➡️", "What comes after thirty nine?"), round("What comes before this number?", "10", "9", ["11", "9", "1"], "⬅️", "What comes before ten?"),
    round("What comes after this number?", "99", "100", ["90", "100", "98"], "➡️", "What comes after ninety nine?"), round("What comes before this number?", "30", "29", ["29", "31", "20"], "⬅️", "What comes before thirty?"),
  ], 200),
  game("place-value", "Tens and Ones", "Abacus", "Read the digits in a number and name their place.", "Place value", "Ages 6–9", [
    round("In this number, what is the 4?", "47", "Tens", ["Ones", "Tens"], "🔢", "In forty seven, what place is the four in?"), round("In this number, what is the 3?", "83", "Ones", ["Ones", "Tens"], "🔢", "In eighty three, what place is the three in?"),
    round("In this number, what is the 6?", "62", "Tens", ["Tens", "Ones"], "🔢", "In sixty two, what place is the six in?"), round("In this number, what is the 9?", "19", "Ones", ["Tens", "Ones"], "🔢", "In nineteen, what place is the nine in?"),
    round("In this number, what is the 5?", "54", "Tens", ["Ones", "Tens"], "🔢", "In fifty four, what place is the five in?"), round("In this number, what is the 7?", "27", "Ones", ["Ones", "Tens"], "🔢", "In twenty seven, what place is the seven in?"),
  ], 210),
];
