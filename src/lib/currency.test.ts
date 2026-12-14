import { afterEach, describe, expect, it } from "vitest";
import { currencySymbol, getAcademyCurrency, normalizeCurrency, setAcademyCurrency } from "@/lib/currency";
import { formatCurrency, formatCurrencyAxisTick } from "@/lib/utils";
import { inrPriceIn, localizeInrText } from "@/lib/region";

afterEach(() => setAcademyCurrency("INR"));

describe("academy currency", () => {
  it("defaults to rupees and keeps the lakh grouping", () => {
    expect(getAcademyCurrency()).toBe("INR");
    expect(formatCurrency(486200)).toBe("₹4,86,200");
    expect(formatCurrencyAxisTick(1500)).toBe("₹1.5k");
  });

  it("switches every format to dollars, keeping cents when there are any", () => {
    setAcademyCurrency("USD");
    expect(formatCurrency(1200)).toBe("$1,200");
    expect(formatCurrency(12.5)).toBe("$12.50");
    expect(formatCurrencyAxisTick(2000)).toBe("$2k");
    expect(currencySymbol()).toBe("$");
  });

  it("lets an invoice's own currency win over the academy's", () => {
    setAcademyCurrency("USD");
    expect(formatCurrency(500, "INR")).toBe("₹500");
  });

  it("treats anything unrecognised as INR", () => {
    expect(normalizeCurrency("usd")).toBe("USD");
    expect(normalizeCurrency("EUR")).toBe("INR");
    expect(normalizeCurrency(null)).toBe("INR");
  });
});

describe("marketing price text", () => {
  it("leaves rupee copy alone for Indian visitors", () => {
    expect(localizeInrText("₹399 / month", "INR")).toBe("₹399 / month");
  });

  it("converts rupee amounts, including lakh, for everyone else", () => {
    expect(localizeInrText("₹425 / month", "USD")).toBe("$5 / month");
    expect(localizeInrText("₹1.5 lakh", "USD")).toBe("$1,765");
    expect(inrPriceIn(850, "USD")).toBe(10);
  });
});
