import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { summarizeBudget } from "../../domain/budget";
import { createFieldCipher } from "../crypto/field-cipher";
import { createDatabase } from "../db/client";
import {
  createBudget,
  createHousehold,
  createPerson,
  type NewBudgetItem,
  readBudgetItems,
} from "./repository";

const { db, pool } = createDatabase(inject("testDatabaseUrl"));
const cipher = createFieldCipher(`k1:${randomBytes(32).toString("base64")}`);
afterAll(() => pool.end());

// PRD 8절의 가상 사례
const items: NewBudgetItem[] = [
  { kind: "income", label: "가상 급여", amount: 4_200_000 },
  { kind: "expense", label: "가상 고정비", amount: 1_920_000 },
  { kind: "expense", label: "가상 할부", amount: 160_000, startMonth: "2026-10", endMonth: "2026-12" },
  { kind: "living", label: "가상 생활비", amount: 840_000 },
  { kind: "fund", label: "가상 적립", amount: 310_000 },
];

describe("예산 저장", () => {
  let householdId: string;
  let budgetId: string;
  let personId: string;

  beforeAll(async () => {
    householdId = await createHousehold(db, cipher, { name: "가상 가계부", startMonth: "2026-10" });
    personId = await createPerson(db, cipher, { householdId, displayName: "가상 구성원" });
    budgetId = await createBudget(db, cipher, {
      householdId,
      effectiveMonth: "2026-10",
      items: items.map((item, i) => (i === 0 ? { ...item, personId } : item)),
    });
  });

  it("저장한 값을 읽어 계산하면 T01, T07과 같다", async () => {
    const stored = (await readBudgetItems(db, cipher, { householdId, budgetId }))!;
    expect(stored.map((i) => i.label)).toEqual(items.map((i) => i.label)); // 입력한 순서
    expect(stored.find((i) => i.kind === "income")).toMatchObject({ label: "가상 급여", amount: 4_200_000, personId });
    expect(summarizeBudget(stored, "2026-12").investable).toBe(970_000);
    expect(summarizeBudget(stored, "2027-01").investable).toBe(1_130_000);
  });

  it("T19 DB를 직접 조회해도 금액과 이름이 보이지 않는다", async () => {
    const dump = JSON.stringify(
      await Promise.all(
        ["households", "people", "budgets", "budget_items"].map(async (t) => (await pool.query(`select * from ${t}`)).rows),
      ),
    );
    expect(dump).toContain(budgetId);
    expect(dump).not.toContain("가상");
    for (const { amount } of items) expect(dump).not.toContain(String(amount));
  });

  it("암호화하지 않은 값은 DB가 거부한다", async () => {
    await expect(pool.query("update budget_items set amount_enc = '970000'")).rejects.toMatchObject({ constraint: "budget_items_amount_encrypted" });
    await expect(pool.query("update people set display_name_enc = '이름'")).rejects.toMatchObject({ constraint: "people_display_name_encrypted" });
  });

  it("다른 항목의 암호문으로 바꿔치기하면 읽지 못한다", async () => {
    const id = await createBudget(db, cipher, { householdId, effectiveMonth: "2027-01", items: items.slice(0, 2) });
    await pool.query("update budget_items set amount_enc = (select max(amount_enc) from budget_items where budget_id = $1) where budget_id = $1", [id]);
    await expect(readBudgetItems(db, cipher, { householdId, budgetId: id })).rejects.toThrow("복호화");
  });

  it("다른 가계부의 예산은 읽지 못하고 다른 가계부의 사람은 연결하지 못한다", async () => {
    const other = await createHousehold(db, cipher, { name: "가상 가계부 B", startMonth: "2026-10" });
    expect(await readBudgetItems(db, cipher, { householdId: other, budgetId })).toBeNull();
    await expect(
      createBudget(db, cipher, { householdId: other, effectiveMonth: "2026-10", items: [{ ...items[0], personId }] }),
    ).rejects.toMatchObject({ cause: { constraint: "budget_items_person_fk" } });
    const left = await pool.query("select 1 from budgets where household_id = $1", [other]);
    expect(left.rowCount).toBe(0); // 실패하면 예산도 남지 않는다.
  });

  it("가계부를 지우면 그 가계부의 기록만 지운다", async () => {
    const other = await createHousehold(db, cipher, { name: "지울 가계부", startMonth: "2026-10" });
    const person = await createPerson(db, cipher, { householdId: other, displayName: "지울 구성원" });
    await createBudget(db, cipher, { householdId: other, effectiveMonth: "2026-10", items: [{ ...items[0], personId: person }] });
    await pool.query("delete from households where id = $1", [other]);
    const left = await pool.query("select 1 from budget_items where household_id = $1 union all select 1 from people where household_id = $1", [other]);
    expect(left.rowCount).toBe(0);
    expect(await readBudgetItems(db, cipher, { householdId, budgetId })).toHaveLength(items.length);
  });

  it("없는 가계부에는 저장하지 못한다", async () => {
    await expect(createBudget(db, cipher, { householdId: randomUUID(), effectiveMonth: "2026-10", items: [] })).rejects.toMatchObject({
      cause: { constraint: "budgets_household_id_households_id_fk" },
    });
  });

  it("대문자 ID로 저장해도 읽을 수 있다", async () => {
    const id = await createBudget(db, cipher, { householdId: householdId.toUpperCase(), effectiveMonth: "2027-02", items });
    expect(await readBudgetItems(db, cipher, { householdId, budgetId: id })).toHaveLength(items.length);
  });

  it("읽은 항목으로 다음 예산을 만들면 item_key가 이어지고, 빈 예산은 빈 배열이다", async () => {
    const before = (await readBudgetItems(db, cipher, { householdId, budgetId }))!;
    const next = await createBudget(db, cipher, { householdId, effectiveMonth: "2027-03", items: before });
    expect(await readBudgetItems(db, cipher, { householdId, budgetId: next })).toEqual(before);
    const empty = await createBudget(db, cipher, { householdId, effectiveMonth: "2027-04", items: [] });
    expect(await readBudgetItems(db, cipher, { householdId, budgetId: empty })).toEqual([]);
  });
});
