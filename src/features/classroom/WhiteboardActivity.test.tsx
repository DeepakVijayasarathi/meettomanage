import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WhiteboardActivity from "./WhiteboardActivity";
import type { LearningGame } from "@/features/shared/learningGameCatalog";
import { freshState, type GameShare } from "./gameTurn";

const choice = (slug: string, title: string, category: LearningGame["category"], sortOrder: number): LearningGame => ({
  slug, title, category, description: "", ageLabel: "Ages 5–8", durationLabel: "3 min", skill: "Skill", gameType: "choice", isActive: true, sortOrder,
  content: { rounds: [
    { prompt: "Pick the plural", visual: "cat", emoji: "🐱", speech: "", answer: "cats", choices: ["cats", "cates"] },
    { prompt: "Pick the plural", visual: "dog", emoji: "🐶", speech: "", answer: "dogs", choices: ["dogs", "doges"] },
  ] },
});
const abacus: LearningGame = { slug: "abacus", title: "Abacus Builder", category: "Abacus", description: "", ageLabel: "Ages 5–9", durationLabel: "4 min", skill: "Numbers", gameType: "abacus", isActive: true, sortOrder: 3, content: { targets: [2] } };
const GAMES = [choice("plurals", "One or Many?", "Grammar", 1), choice("sounds", "Beginning Sound Hero", "Phonics", 2), abacus];

vi.mock("@/features/shared/useLearningCatalog", () => ({ useLearningCatalog: () => ({ games: GAMES, subjects: ["Phonics", "Grammar", "English", "Abacus"] }) }));
vi.mock("@/lib/sounds", () => ({ playCelebration: vi.fn(), primeAudioUnlock: () => () => undefined, startGameMusic: () => () => undefined }));
vi.mock("@/lib/speech", () => ({ bestVoice: () => null }));

function open(mode: "teacher" | "student", extra: Partial<React.ComponentProps<typeof WhiteboardActivity>> = {}) {
  const onSelectionChange = vi.fn();
  const onAllMatched = vi.fn();
  const { unmount } = render(<WhiteboardActivity activities={[]} mode={mode} onClose={() => undefined} onAllMatched={onAllMatched} selection={{ source: "plugins" }} onSelectionChange={onSelectionChange} {...extra} />);
  return { onSelectionChange, onAllMatched, unmount };
}

describe("in-class learning game picker", () => {
  it("has no H5P option and counts the catalogue", () => {
    open("teacher");
    expect(screen.queryByText(/h5p/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Learning games \(3\)/ })).toBeTruthy();
  });

  it("filters by subject chip and by search", () => {
    open("teacher");
    fireEvent.click(screen.getByRole("tab", { name: /Grammar/ }));
    expect(screen.getByText("One or Many?")).toBeTruthy();
    expect(screen.queryByText("Beginning Sound Hero")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /All/ }));
    fireEvent.change(screen.getByLabelText("Search learning games"), { target: { value: "sound" } });
    expect(screen.getByText("Beginning Sound Hero")).toBeTruthy();
    expect(screen.queryByText("One or Many?")).toBeNull();
  });

  it("lets a teacher pick a game and shares its slug", () => {
    const { onSelectionChange } = open("teacher");
    fireEvent.click(screen.getByText("One or Many?"));
    expect(onSelectionChange).toHaveBeenCalledWith(expect.objectContaining({ source: "plugins", pluginId: "plurals" }));
  });

  it("shows students a waiting screen instead of a list they cannot pick from", () => {
    open("student", { selection: { source: "plugins" } });
    expect(screen.getByRole("status").textContent).toMatch(/your teacher is choosing a game/i);
    expect(screen.queryByText("One or Many?")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Search learning games" })).toBeNull();
  });

  it("stops reading aloud when the game is closed", () => {
    const cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", { cancel, resume: vi.fn(), speak: vi.fn(), getVoices: () => [] });
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    const { unmount } = open("student", { selection: { source: "plugins", pluginId: "plurals" } });
    cancel.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("follows the teacher's chosen game and plays it to the end", () => {
    vi.useFakeTimers();
    const { onAllMatched } = open("student", { selection: { source: "plugins", pluginId: "plurals" } });
    expect(screen.getAllByText("Pick the plural").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "cates" })); // wrong first
    expect(screen.getByRole("status").textContent).toMatch(/almost/i);
    fireEvent.click(screen.getByRole("button", { name: "cats" }));
    act(() => { vi.advanceTimersByTime(1300); });
    fireEvent.click(screen.getByRole("button", { name: "dogs" })); // right first time
    expect(screen.getByText(/1 of 2 right first time/)).toBeTruthy();
    expect(onAllMatched).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("scores the abacus game from the number of beads moved", () => {
    vi.useFakeTimers();
    const { onAllMatched } = open("student", { selection: { source: "plugins", pluginId: "abacus" } });
    fireEvent.click(screen.getByRole("button", { name: "Bead 1" }));
    fireEvent.click(screen.getByRole("button", { name: /^Check/ }));
    expect(screen.getByRole("status").textContent).toMatch(/moved 1/i);
    fireEvent.click(screen.getByRole("button", { name: "Bead 2" }));
    fireEvent.click(screen.getByRole("button", { name: /^Check/ }));
    expect(screen.getByText(/0 of 1 right first time/)).toBeTruthy();
    expect(onAllMatched).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("give turn", () => {
  const players = [
    { connectionId: "a", name: "Asha", role: "student" as const, handRaised: false },
    { connectionId: "r", name: "Ravi", role: "student" as const, handRaised: false },
  ];
  const share = (over: Partial<GameShare> = {}): GameShare => ({
    turn: { connectionId: "a", name: "Asha" }, state: freshState("plurals"), myTurn: false, players, connected: true,
    give: vi.fn(), stop: vi.fn(), update: vi.fn(), ...over,
  });

  it("lets the teacher give the turn to a named child", () => {
    const shared = share({ turn: null, state: null });
    open("teacher", { selection: { source: "plugins", pluginId: "plurals" }, share: shared });
    fireEvent.click(screen.getByRole("button", { name: "Ravi" }));
    expect(shared.give).toHaveBeenCalledWith("r", expect.objectContaining({ slug: "plurals", round: 0 }));
  });

  it("only lets a watching child watch", () => {
    const shared = share();
    open("student", { share: shared });
    expect(screen.getByText(/Asha is playing/)).toBeTruthy();
    const answer = screen.getByRole("button", { name: "cats" }) as HTMLButtonElement;
    expect(answer.disabled).toBe(true);
    fireEvent.click(answer);
    expect(shared.update).not.toHaveBeenCalled();
  });

  it("sends the move of the child whose turn it is", () => {
    const shared = share({ myTurn: true });
    open("student", { share: shared });
    expect(screen.getByText(/Your turn, Asha/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "cates" }));
    expect(shared.update).toHaveBeenCalledWith(expect.objectContaining({ wrong: ["cates"], slipped: true }));
  });

  it("gives the star only to the child who had the turn", () => {
    const done = { ...freshState("plurals"), round: 1, score: 2, solved: true, done: true };
    const watching = open("student", { share: share({ state: done }) });
    expect(watching.onAllMatched).not.toHaveBeenCalled();
  });

  it("shows the classic screens and no turn picker when the academy doesn't have it", () => {
    open("teacher", { selection: { source: "plugins", pluginId: "plurals" } });
    expect(screen.queryByText(/Give turn to/)).toBeNull();
    expect(screen.queryByRole("img", { name: /lanterns/ })).toBeNull();
    expect(screen.getByRole("button", { name: "cats" })).toBeTruthy();
  });
});
