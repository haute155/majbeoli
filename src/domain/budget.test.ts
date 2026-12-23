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

  it("T08 중 예산: 예상 환급 12,000원을 더하면 982,000원이다", () => {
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

  it("소득과 적립금이 여러 개면 모두 더한다", () => {
    const result = summarizeBudget(
      [
        { kind: "income", amount: 3_000_000 },
        { kind: "income", amount: 1_200_000 },
        { kind: "fund", amount: 200_000 },
        { kind: "fund", amount: 110_000 },
        { kind: "refund", amount: 5_000 },
        { kind: "refund", amount: 7_000 },
      ],
      "2026-12",
    );
    expect(result).toMatchObject({
      income: 4_200_000,
      fund: 310_000,
      refund: 12_000,
      investable: 3_902_000,
    });
  });

  it("같은 달에 생활비 한도가 둘이면 거부하고, 기간이 다르면 허용한다", () => {
    const living = { kind: "living", amount: 840_000 } as const;
    expect(() => summarizeBudget([living, living], "2026-12")).toThrow(
      RangeError,
    );
    const split = [
      { ...living, endMonth: "2026-12" },
      { ...living, amount: 900_000, startMonth: "2027-01" },
    ];
    expect(summarizeBudget(split, "2026-12").living).toBe(840_000);
    expect(summarizeBudget(split, "2027-01").living).toBe(900_000);
  });

  it("0원은 올바른 금액이고, 0원 생활비도 한도 하나로 센다", () => {
    const zero = { kind: "living", amount: 0 } as const;
    expect(summarizeBudget([zero], "2026-12").living).toBe(0);
    expect(() =>
      summarizeBudget([zero, { ...zero, amount: 5 }], "2026-12"),
    ).toThrow(RangeError);
  });

  it("항목이 없어도 잘못된 월은 거부한다", () => {
    expect(() => summarizeBudget([], "2026-13")).toThrow(RangeError);
  });

  it("알 수 없는 종류는 거부한다", () => {
    const item = { kind: "savings", amount: 1 } as unknown as BudgetItem;
    expect(() => summarizeBudget([item], "2026-12")).toThrow(RangeError);
  });

  it("부족하면 음수를 그대로 반환하고 빈 예산은 0원이다", () => {
    expect(
      summarizeBudget([{ kind: "living", amount: 50_000 }], "2026-12")
        .investable,
    ).toBe(-50_000);
    expect(summarizeBudget([], "2026-12").investable).toBe(0);
  });

  it.each([-1, 0.5, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY])(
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

  it("연도가 바뀌어도 달력 순서로 비교한다", () => {
    const item = { startMonth: "2026-10" };
    expect(isActiveInMonth(item, "2027-03")).toBe(true);
    expect(isActiveInMonth({ ...item, endMonth: "2026-12" }, "2027-11")).toBe(
      false,
    );
  });

  it("시작 월이 종료 월보다 늦으면 거부하고, 같으면 허용한다", () => {
    expect(() =>
      isActiveInMonth(
        { startMonth: "2026-12", endMonth: "2026-10" },
        "2026-11",
      ),
    ).toThrow(RangeError);
    expect(
      isActiveInMonth(
        { startMonth: "2026-12", endMonth: "2026-12" },
        "2026-12",
      ),
    ).toBe(true);
  });

  it.each(["2026-9", ""])("항목의 잘못된 월 '%s'은 거부한다", (month) => {
    expect(() => isActiveInMonth({ startMonth: month }, "2026-12")).toThrow(
      RangeError,
    );
    expect(() => isActiveInMonth({ endMonth: month }, "2026-12")).toThrow(
      RangeError,
    );
  });

  it.each(["2026-13", "2026-00", "2026-1", "2026-12-01", "12026-12", "202612", ""])(
    "잘못된 월 '%s'은 거부한다",
    (month) => {
      expect(() => isActiveInMonth({}, month)).toThrow(RangeError);
    },
  );
});
