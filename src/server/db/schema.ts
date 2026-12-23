import { sql, type SQL } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// 이름이 _enc로 끝나는 열은 앱에서 암호화한 값만 저장한다.
// 암호화하지 않은 값이 실수로 들어오면 DB가 거부한다.
const encrypted = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]*[.][A-Za-z0-9_-]{22}$'`;

const month = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`;

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const households = pgTable(
  "households",
  {
    id: uuid("id").primaryKey(),
    nameEnc: text("name_enc").notNull(),
    startMonth: text("start_month").notNull(),
    timezone: text("timezone").notNull().default("Asia/Seoul"),
    currency: text("currency").notNull().default("KRW"),
    createdAt: createdAt(),
  },
  (t) => [
    check("households_name_encrypted", encrypted(t.nameEnc)),
    check("households_start_month_format", month(t.startMonth)),
  ],
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    displayNameEnc: text("display_name_enc").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("people_household_id_id").on(t.householdId, t.id),
    check("people_display_name_encrypted", encrypted(t.displayNameEnc)),
  ],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    effectiveMonth: text("effective_month").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [
    unique("budgets_household_id_id").on(t.householdId, t.id),
    unique("budgets_month_version").on(
      t.householdId,
      t.effectiveMonth,
      t.version,
    ),
    check("budgets_effective_month_format", month(t.effectiveMonth)),
    check("budgets_version_positive", sql`${t.version} > 0`),
  ],
);

export const budgetItems = pgTable(
  "budget_items",
  {
    id: uuid("id").primaryKey(),
    householdId: uuid("household_id").notNull(),
    budgetId: uuid("budget_id").notNull(),
    /** 예산 버전이 바뀌어도 같은 항목이면 같은 값을 쓴다. */
    itemKey: uuid("item_key").notNull(),
    /** 사용자가 입력한 순서 */
    position: integer("position").notNull(),
    kind: text("kind", {
      enum: [
        "income",
        "expense",
        "allowance",
        "living",
        "fund",
        "refund",
        "goal",
      ],
    }).notNull(),
    labelEnc: text("label_enc").notNull(),
    amountEnc: text("amount_enc").notNull(),
    personId: uuid("person_id"),
    startMonth: text("start_month"),
    endMonth: text("end_month"),
    createdAt: createdAt(),
  },
  (t) => [
    // household_id를 함께 참조해 다른 가계부의 예산이나 사람과 연결되지 않게 한다.
    foreignKey({
      name: "budget_items_budget_fk",
      columns: [t.householdId, t.budgetId],
      foreignColumns: [budgets.householdId, budgets.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "budget_items_person_fk",
      columns: [t.householdId, t.personId],
      foreignColumns: [people.householdId, people.id],
    }),
    unique("budget_items_budget_item_key").on(t.budgetId, t.itemKey),
    index("budget_items_household_budget").on(t.householdId, t.budgetId),
    check("budget_items_position", sql`${t.position} >= 0`),
    check(
      "budget_items_kind",
      sql`${t.kind} in ('income', 'expense', 'allowance', 'living', 'fund', 'refund', 'goal')`,
    ),
    check("budget_items_label_encrypted", encrypted(t.labelEnc)),
    check("budget_items_amount_encrypted", encrypted(t.amountEnc)),
    check("budget_items_start_month_format", month(t.startMonth)),
    check("budget_items_end_month_format", month(t.endMonth)),
    check("budget_items_month_order", sql`${t.startMonth} <= ${t.endMonth}`),
  ],
);
