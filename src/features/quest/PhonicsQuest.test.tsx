import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import PhonicsQuest from "./PhonicsQuest";
import QuestStep from "./QuestStep";
import { LEVELS, STEPS, questionsFor, type Question } from "./content";
import { getQuest, type QuestProgress } from "@/api/quest";

vi.mock("@/api/quest", () => ({ getQuest: vi.fn(), saveQuestStep: vi.fn(), buyQuestItem: vi.fn() }));
vi.mock("@/state/session", () => ({ useSession: () => ({ children: [{ id: "c1", name: "Asha" }], activeChildId: "c1" }) }));
vi.mock("@/lib/sounds", () => ({ playCelebration: vi.fn() }));
vi.mock("@/lib/speech", () => ({ bestVoice: () => null }));

const progress = (over: Partial<QuestProgress> = {}): QuestProgress => ({ enabled: true, steps: [], stars: 0, owned: [], sounds: [], ...over });
const open = () => render(<MemoryRouter><PhonicsQuest /></MemoryRouter>);
afterEach(() => vi.useRealTimers());

describe("quest content", () => {
  it("has a playable question for every step, using only sounds already taught", () => {
    LEVELS.forEach((level, i) => {
      const taught = LEVELS.slice(0, i + 1).flatMap((l) => l.sounds);
      level.words.forEach((word) => word.parts.forEach((part) => expect(taught, `level ${i + 1}: ${word.parts.join("")}`).toContain(part)));
      STEPS.forEach((_, j) => {
        const questions = questionsFor(i + 1, j + 1);
        expect(questions.length).toBeGreaterThan(0);
        questions.forEach((q: Question) => {
          if (q.kind === "pick") expect(q.choices.map((c) => c.value)).toContain(q.answer);
          else q.parts.forEach((part) => expect(q.tiles.filter((t) => t === part).length).toBeGreaterThanOrEqual(q.parts.filter((p) => p === part).length));
          expect(new Set(q.kind === "pick" ? q.choices.map((c) => c.value) : ["x"]).size).toBe(q.kind === "pick" ? q.choices.length : 1);
        });
      });
    });
  });
});

describe("playing a step", () => {
  it("charges a spelling slip to the sound that belonged there", () => {
    vi.useFakeTimers();
    const onFinish = vi.fn();
    const question: Question = { kind: "build", prompt: "Spell", say: "Spell sat", show: "🪑", parts: ["s", "a"], tiles: ["a", "s", "t"], sounds: ["s", "a"] };
    render(<QuestStep title="t" questions={[question]} onFinish={onFinish} onLeave={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "s" }));
    fireEvent.click(screen.getByRole("button", { name: "t" }));
    fireEvent.click(screen.getByRole("button", { name: "a" }));
    act(() => { vi.advanceTimersByTime(1300); });
    expect(onFinish).toHaveBeenCalledWith([{ sounds: ["s", "a"], missed: ["a"] }]);
  });
});

describe("level map", () => {
  it("opens only the first step for a new child", async () => {
    vi.mocked(getQuest).mockResolvedValue(progress());
    open();
    expect(((await screen.findByRole("button", { name: /Level 1 Sounds, ready/ })) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: /Level 1 Read, locked/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Level 2 Sounds, locked/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("only lets the shop sell what the stars can pay for", async () => {
    vi.mocked(getQuest).mockResolvedValue(progress({ stars: 6 }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Shop/ }));
    expect((screen.getByRole("button", { name: /Balloon/ }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: /Crown/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows nothing to play when the academy doesn't have it", async () => {
    vi.mocked(getQuest).mockResolvedValue(progress({ enabled: false }));
    open();
    expect(await screen.findByText(/isn't switched on/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Level 1/ })).toBeNull();
  });
});
