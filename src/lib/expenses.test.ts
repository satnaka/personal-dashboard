import { describe, expect, it } from "vitest";
import {
  account, afterTransfers, calendarTotals, parseAmount, postings, validEntry, type Expense, type Transfer
} from "./expenses";

const bill: Expense = {
  kind: "expense", date: "2026-01-31", currency: "SAR", id: "bill", revision: 0, title: "Rent",
  amount: 45250, monthly: true, until: "", category: "Housing", method: "Bank", notes: "", reference: ""
};
const transfer: Transfer = {
  kind: "transfer", date: "2026-02-28", currency: "SAR", id: "t", revision: 0, title: "Family",
  amount: 100000, fee: 500, destination: "MYR", received: 112121, method: "Bank", notes: "", reference: ""
};

describe("personal finances", () => {
  it("projects recurring bills using the original day and an inclusive end", () => {
    const date = (month:string) => postings([bill], month)[0]?.date;
    expect(date("2025-12")).toBeUndefined();
    expect(date("2026-02")).toBe("2026-02-28");
    expect(date("2026-03")).toBe("2026-03-31");
    expect(date("2028-02")).toBe("2028-02-29");
    expect(postings([{...bill, until:"2026-02"}], "2026-02")).toHaveLength(1);
    expect(postings([{...bill, until:"2026-02"}], "2026-03")).toHaveLength(0);
    expect(postings([{...bill, monthly:false}], "2026-02")).toHaveLength(0);
  });

  it("validates dates, currencies and minor units", () => {
    expect(parseAmount("0.10")! + parseAmount("0,2")!).toBe(30);
    for (const text of ["-1", "1.001", "0.5e3", "1,234", "", "NaN", "123456789"]) {
      expect(parseAmount(text)).toBeNull();
    }
    for (const invalid of [
      {...bill, date:"2026-02-29"}, {...bill, amount:0}, {...bill, amount:0.1},
      {...bill, currency:"USD"}, {...bill, until:"2025-11"}, {...transfer, fee:-1},
      {...transfer, destination:"SAR"}, {...transfer, received:0}
    ]) expect(validEntry(invalid)).toBe(false);
  });

  it("deducts SAR and fees only once, isolates destination credits and handles updates and deletion", () => {
    const entries = [bill, transfer, {...bill, currency:"MYR" as const}, {...bill, currency:"PHP" as const}];
    const month = "2026-02";
    const rows = postings(entries, month);
    const sar = account(rows, "SAR");
    expect(sar).toMatchObject({spent:45250, sent:100000, fees:500, received:0});
    expect(afterTransfers(12000, sar)).toBe(1099500);
    expect(account(rows, "MYR")).toMatchObject({received:112121, net:66871, spent:45250});
    expect(account(rows, "PHP")).toMatchObject({received:0, net:-45250, spent:45250});
    expect(calendarTotals(entries, month).get("2026-02-28")).toEqual([
      {currency:"SAR", spent:45250, sent:100500},
      {currency:"MYR", spent:45250, sent:0},
      {currency:"PHP", spent:45250, sent:0}
    ]);
    const edited = postings([{...transfer, amount:200000, destination:"PHP"}], month);
    expect(afterTransfers(12000, account(edited, "SAR"))).toBe(999500);
    expect(account(edited, "PHP").received).toBe(112121);
    for (const items of [postings([bill], month), postings(entries, "2026-03")]) {
      expect(afterTransfers(12000, account(items, "SAR"))).toBe(1200000);
    }
  });
});
