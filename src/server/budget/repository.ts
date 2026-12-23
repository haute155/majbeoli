import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { BudgetItem } from "../../domain/budget";
import type { FieldCipher } from "../crypto/field-cipher";
import type { Database } from "../db/client";
import { budgetItems, budgets, households, people } from "../db/schema";

/**
 * 암호화해 저장하고 복호화해 읽는 부분만 맡는다.
 * 로그인과 가계부 접근 권한은 이 함수를 부르기 전에 확인해야 한다.
 */

export type StoredBudgetItem = BudgetItem & {
  itemKey: string;
  label: string;
  personId: string | null;
};

export type NewBudgetItem = BudgetItem & {
  label: string;
  personId?: string | null;
  /** 이전 버전에서 이어지는 항목이면 그 값을 넘긴다. 없으면 새로 만든다. */
  itemKey?: string;
};

export async function createHousehold(
  db: Database,
  cipher: FieldCipher,
  input: { name: string; startMonth: string },
): Promise<string> {
  const id = randomUUID();
  await db.insert(households).values({
    id,
    nameEnc: cipher.encryptText(input.name, {
      householdId: id,
      table: "households",
      rowId: id,
      column: "name_enc",
    }),
    startMonth: input.startMonth,
  });
  return id;
}

export async function createPerson(
  db: Database,
  cipher: FieldCipher,
  input: { householdId: string; displayName: string },
): Promise<string> {
  const id = randomUUID();
  await db.insert(people).values({
    id,
    householdId: input.householdId,
    displayNameEnc: cipher.encryptText(input.displayName, {
      householdId: input.householdId,
      table: "people",
      rowId: id,
      column: "display_name_enc",
    }),
  });
  return id;
}

export async function createBudget(
  db: Database,
  cipher: FieldCipher,
  input: {
    householdId: string;
    effectiveMonth: string;
    items: readonly NewBudgetItem[];
  },
): Promise<string> {
  const { householdId, effectiveMonth } = input;
  const budgetId = randomUUID();
  const rows = input.items.map((item, position) => {
    const id = randomUUID();
    const at = { householdId, table: "budget_items", rowId: id };
    return {
      id,
      householdId,
      budgetId,
      itemKey: item.itemKey ?? randomUUID(),
      position,
      kind: item.kind,
      labelEnc: cipher.encryptText(item.label, { ...at, column: "label_enc" }),
      amountEnc: cipher.encryptWon(item.amount, {
        ...at,
        column: "amount_enc",
      }),
      personId: item.personId ?? null,
      startMonth: item.startMonth ?? null,
      endMonth: item.endMonth ?? null,
    };
  });

  // 항목 하나라도 저장하지 못하면 예산 전체를 저장하지 않는다.
  await db.transaction(async (tx) => {
    await tx
      .insert(budgets)
      .values({ id: budgetId, householdId, effectiveMonth });
    if (rows.length > 0) await tx.insert(budgetItems).values(rows);
  });
  return budgetId;
}

/** 없는 예산이나 다른 가계부의 예산은 null이다. 항목이 없는 예산은 빈 배열이다. */
export async function readBudgetItems(
  db: Database,
  cipher: FieldCipher,
  input: { householdId: string; budgetId: string },
): Promise<StoredBudgetItem[] | null> {
  const { householdId, budgetId } = input;
  const [budget] = await db
    .select({ id: budgets.id })
    .from(budgets)
    .where(and(eq(budgets.householdId, householdId), eq(budgets.id, budgetId)));
  if (!budget) return null;

  const rows = await db
    .select()
    .from(budgetItems)
    .where(
      and(
        eq(budgetItems.householdId, householdId),
        eq(budgetItems.budgetId, budgetId),
      ),
    )
    .orderBy(asc(budgetItems.position));

  return rows.map((row) => {
    const at = { householdId, table: "budget_items", rowId: row.id };
    return {
      itemKey: row.itemKey,
      kind: row.kind,
      label: cipher.decryptText(row.labelEnc, { ...at, column: "label_enc" }),
      amount: cipher.decryptWon(row.amountEnc, { ...at, column: "amount_enc" }),
      personId: row.personId,
      startMonth: row.startMonth,
      endMonth: row.endMonth,
    };
  });
}
