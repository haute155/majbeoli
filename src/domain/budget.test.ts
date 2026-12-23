import { describe, expect, it } from "vitest";
import { isActiveInMonth, summarizeBudget, type BudgetItem } from "./budget";

// PRD 8절의 가상 사례. 일반 배정액 2,080,000원 중 160,000원이 한시 비용이다.
const items: BudgetItem[] = [
  { kind: "income", amount: 4_200_000 },
  { kind: "expense", amount: 1_920_000 },
  {
    kind: "expense",
    amount: 160_000,
    startMonth: "2026-10",
    endMonth: "2026-12",
  },
  { kind: "living", amount: 840_000 },
  { kind: "fund", amount: 310_000 },
];

describe("summarizeBudget", () => {
  it("T01 예산상 투자 가능액은 970,000원이다", () => {
    expect(summarizeBudget(items, "2026-11")).toEqual({
      income: 4_200_000,
      refund: 0,
      general: 2_080_000,
      living: 840_000,
      fund: 310_000,
      investable: 970_000,
    });
  });

  it("T07 한시 비용은 종료 월까지 빠지고 다음 달부터 남는다", () => {
    expect(summarizeBudget(items, "2026-12").investable).toBe(970_000);
    expect(summarizeBudget(items, "2027-01").investable).toBe(1_130_000);
    expect(summarizeBudget(items, "2026-12").investable).toBe(970_000);
  });

  it("T08 예상 환급 12,000원을 더하면 982,000원이다", () => {
    const withRefund = [...items, { kind: "refund", amount: 12_000 } as const];
    expect(summarizeBudget(withRefund, "2026-12").investable).toBe(982_000);
  });

  it("개인 용돈은 일반 배정액에 넣고 목표액은 빼지 않는다", () => {
    const result = summarizeBudget(
      [
        { kind: "income", amount: 1_000_000 },
        { kind: "allowance", amount: 300_000 },
        { kind: "goal", amount: 500_000 },
      ],
      "2026-12",
    );
    expect(result.general).toBe(300_000);
    expect(result.investable).toBe(700_000);
  });

  it("부족하면 음수를 그대로 반환하고 빈 예산은 0원이다", () => {
    expect(
      summarizeBudget([{ kind: "living", amount: 50_000 }], "2026-12")
        .investable,
    ).toBe(-50_000);
    expect(summarizeBudget([], "2026-12").investable).toBe(0);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "잘못된 금액 %s은 거부한다",
    (amount) => {
      expect(() =>
        summarizeBudget([{ kind: "income", amount }], "2026-12"),
      ).toThrow(RangeError);
    },
  );
});

describe("isActiveInMonth", () => {
  it("시작 월 전에는 적용하지 않고 시작 월부터 적용한다", () => {
    const item = { startMonth: "2026-10", endMonth: null };
    expect(isActiveInMonth(item, "2026-09")).toBe(false);
    expect(isActiveInMonth(item, "2026-10")).toBe(true);
  });

  it.each(["2026-13", "2026-1", "202612", ""])(
    "잘못된 월 '%s'은 거부한다",
    (month) => {
      expect(() => isActiveInMonth({}, month)).toThrow(RangeError);
    },
  );
});
