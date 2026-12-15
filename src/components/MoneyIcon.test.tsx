import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CurrencyBoundary } from "@/components/CurrencyBoundary";
import { MoneyIcon } from "@/components/MoneyIcon";
import { setAcademyCurrency } from "@/lib/currency";

afterEach(() => setAcademyCurrency("INR"));

describe("MoneyIcon", () => {
  it("is a rupee for INR and a dollar once the academy bills in USD", () => {
    const { container } = render(<CurrencyBoundary><MoneyIcon className="h-4 w-4" /></CurrencyBoundary>);
    expect(container.querySelector("svg.lucide-indian-rupee")).not.toBeNull();
    act(() => setAcademyCurrency("USD"));
    expect(container.querySelector("svg.lucide-dollar-sign")).not.toBeNull();
    expect(container.querySelector("svg.lucide-indian-rupee")).toBeNull();
  });
});
