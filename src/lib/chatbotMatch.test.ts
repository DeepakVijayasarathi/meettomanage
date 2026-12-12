import { describe, expect, it } from "vitest";
import { findBestFaqMatch, findSmallTalkReply } from "./chatbotMatch";

const faqs = [
  { id: "fees", question: "How do I pay my fees?", keywords: "payment invoice upi" },
  { id: "sched", question: "How can I reschedule a class?", keywords: "schedule timing change" },
  { id: "rec", question: "Where are the recordings?", keywords: "video replay" },
];

describe("findSmallTalkReply", () => {
  it("answers greetings, thanks, goodbyes and help", () => {
    expect(findSmallTalkReply("Hi")).toMatch(/How can I help/);
    expect(findSmallTalkReply("hello!")).toMatch(/How can I help/);
    expect(findSmallTalkReply("thank you")).toMatch(/welcome/i);
    expect(findSmallTalkReply("bye")).toMatch(/Bye/);
    expect(findSmallTalkReply("what can you do")).toMatch(/answer common questions/);
  });
  it("does not hijack a real question that starts with a greeting", () => {
    expect(findSmallTalkReply("hi, how do I pay my fees today?")).toBeNull();
  });
  it("returns null for ordinary text and empty input", () => {
    expect(findSmallTalkReply("recordings")).toBeNull();
    expect(findSmallTalkReply("")).toBeNull();
  });
});

describe("findBestFaqMatch", () => {
  it("picks the FAQ with the most overlapping words", () => {
    expect(findBestFaqMatch("how to pay fees", faqs)?.id).toBe("fees");
    expect(findBestFaqMatch("where can I watch the recordings", faqs)?.id).toBe("rec");
  });
  it("matches on keywords too", () => {
    expect(findBestFaqMatch("upi", faqs)?.id).toBe("fees");
  });
  it("tolerates a typo in a longer word", () => {
    expect(findBestFaqMatch("reschedul my clas", faqs)?.id).toBe("sched");
    expect(findBestFaqMatch("recordngs", faqs)?.id).toBe("rec");
  });
  it("does not fuzzy-match very short words", () => {
    expect(findBestFaqMatch("pat", faqs)).toBeNull();
  });
  it("returns null when only stop words or nothing matches", () => {
    expect(findBestFaqMatch("how do I", faqs)).toBeNull();
    expect(findBestFaqMatch("zebra giraffe", faqs)).toBeNull();
    expect(findBestFaqMatch("fees", [])).toBeNull();
  });
  it("copes with a missing keywords field", () => {
    expect(findBestFaqMatch("fees", [{ id: "x", question: "Fees info", keywords: null }])?.id).toBe("x");
  });
});
