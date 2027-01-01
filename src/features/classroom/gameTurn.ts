import type { HubGameTurn, HubParticipant } from "@/lib/classroomHub";
import type { LearningGame } from "@/features/shared/learningGameCatalog";

/** Everything needed to draw a game, so every screen in a shared game can show the same thing. */
export interface GameState {
  slug: string;
  round: number;
  /** Rounds answered right the first time. */
  score: number;
  /** A wrong try has happened in this round. */
  slipped: boolean;
  /** Choices already tried and found wrong this round. */
  wrong: string[];
  /** Beads moved on the abacus. */
  moved: number[];
  /** Number of beads moved at the last wrong abacus check. */
  missed: number | null;
  /** This round is answered and the next one is about to appear. */
  solved: boolean;
  done: boolean;
}

export interface GameShare {
  /** Null while everyone plays their own copy. */
  turn: HubGameTurn | null;
  state: GameState | null;
  myTurn: boolean;
  players: HubParticipant[];
  connected: boolean;
  give: (connectionId: string | null, state: GameState) => void;
  stop: () => void;
  update: (state: GameState) => void;
}

export const freshState = (slug: string): GameState => ({
  slug, round: 0, score: 0, slipped: false, wrong: [], moved: [], missed: null, solved: false, done: false,
});

export const targetsOf = (game: LearningGame) => (game.content.targets ?? []).map((n) => Math.min(10, Math.max(0, n)));
export const totalRounds = (game: LearningGame) => game.gameType === "abacus" ? targetsOf(game).length : game.content.rounds?.length ?? 0;

/** A right answer: the last round finishes the game, any other waits a moment before moving on. */
function correct(game: LearningGame, state: GameState): GameState {
  const score = state.score + (state.slipped ? 0 : 1);
  return state.round >= totalRounds(game) - 1 ? { ...state, score, solved: true, done: true } : { ...state, score, solved: true };
}

export function chooseAnswer(game: LearningGame, state: GameState, choice: string): GameState {
  const item = game.content.rounds?.[state.round];
  if (!item || state.solved || state.wrong.includes(choice)) return state;
  if (choice.toLowerCase() === item.answer.toLowerCase()) return correct(game, state);
  return { ...state, slipped: true, wrong: [...state.wrong, choice] };
}

export function toggleBead(state: GameState, index: number): GameState {
  if (state.solved) return state;
  const moved = state.moved.includes(index) ? state.moved.filter((i) => i !== index) : [...state.moved, index];
  return { ...state, moved, missed: null };
}

export function checkBeads(game: LearningGame, state: GameState): GameState {
  if (state.solved) return state;
  if (state.moved.length === targetsOf(game)[state.round]) return correct(game, state);
  return { ...state, slipped: true, missed: state.moved.length };
}

export const nextRound = (state: GameState): GameState => ({ ...freshState(state.slug), round: state.round + 1, score: state.score });

export function parseGameState(json: string): GameState | null {
  try {
    const value = JSON.parse(json) as Partial<GameState>;
    return typeof value.slug === "string" ? { ...freshState(value.slug), ...value } : null;
  } catch {
    return null;
  }
}
