import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CurrencyBoundary } from "@/components/CurrencyBoundary";
import { applyCachedCurrency, cacheCurrency, getAcademyCurrency, setAcademyCurrency } from "@/lib/currency";
import { formatCurrency } from "@/lib/utils";

function Fee() {
  return <p data-testid="fee">{formatCurrency(1200)}</p>;
}

function TypingBox() {
  const [text, setText] = useState("");
  return <input aria-label="pin" value={text} onChange={(e) => setText(e.target.value)} />;
}

beforeEach(() => {
  localStorage.clear();
  setAcademyCurrency("INR");
});
afterEach(() => setAcademyCurrency("INR"));

describe("CurrencyBoundary", () => {
  it("re-renders money already on screen when the academy currency changes", () => {
    render(<CurrencyBoundary><Fee /></CurrencyBoundary>);
    expect(screen.getByTestId("fee").textContent).toBe("₹1,200");
    act(() => setAcademyCurrency("USD"));
    expect(screen.getByTestId("fee").textContent).toBe("$1,200");
  });

  it("does not touch the page when the currency stays the same", () => {
    render(<CurrencyBoundary><TypingBox /></CurrencyBoundary>);
    fireEvent.change(screen.getByLabelText("pin"), { target: { value: "1234" } });
    act(() => setAcademyCurrency("INR"));
    expect((screen.getByLabelText("pin") as HTMLInputElement).value).toBe("1234");
  });
});

describe("cached currency", () => {
  it("applies the tenant's last known currency at startup, so nothing re-renders later", () => {
    cacheCurrency("/t/owlphonics", "USD");
    cacheCurrency("/t/other", "INR");
    applyCachedCurrency("/t/owlphonics");
    expect(getAcademyCurrency()).toBe("USD");
    render(<CurrencyBoundary><TypingBox /></CurrencyBoundary>);
    fireEvent.change(screen.getByLabelText("pin"), { target: { value: "1234" } });
    act(() => setAcademyCurrency("USD")); // the server confirms what the cache already said
    expect((screen.getByLabelText("pin") as HTMLInputElement).value).toBe("1234");
  });

  it("keeps tenants apart and falls back to INR for an unknown one", () => {
    cacheCurrency("/t/owlphonics", "USD");
    applyCachedCurrency("/t/someone-else");
    expect(getAcademyCurrency()).toBe("INR");
  });
});
