/** 예산 항목의 종류. PRD 7절의 kind와 같다. */
export type BudgetItemKind =
  | "income"
  | "expense"
  | "allowance"
  | "living"
  | "fund"
  | "refund"
  | "goal";

export type BudgetItem = {
  kind: BudgetItemKind;
  /** 원 단위 정수. 소득과 지출 모두 0 이상으로 적고 부호는 계산할 때 적용한다. */
  amount: number;
  /** YYYY-MM. 없으면 기간 제한이 없다. */
  startMonth?: string | null;
  /** YYYY-MM. 이 달까지 포함한다. */
  endMonth?: string | null;
};

export type BudgetSummary = {
  income: number;
  refund: number;
  /** 일반 배정액: 고정비, 할부, 개인 용돈 등. 생활비와 적립금은 제외한다. */
  general: number;
  living: number;
  fund: number;
  /** 예산상 투자 가능액. 부족하면 음수다. */
  investable: number;
};

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function assertMonth(month: string): void {
  if (!MONTH_PATTERN.test(month)) {
    throw new RangeError("월은 YYYY-MM 형식이어야 합니다.");
  }
}

function assertWon(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("금액은 0 이상의 원 단위 정수여야 합니다.");
  }
}

/** 한시 항목은 시작 월과 종료 월을 모두 포함한다. */
export function isActiveInMonth(
  item: Pick<BudgetItem, "startMonth" | "endMonth">,
  month: string,
): boolean {
  assertMonth(month);
  // 빈 문자열은 '기간 제한 없음'이 아니라 잘못된 값이므로 null과 구분한다.
  const start = item.startMonth ?? null;
  const end = item.endMonth ?? null;
  if (start !== null) assertMonth(start);
  if (end !== null) assertMonth(end);

  // YYYY-MM은 자릿수가 고정이라 문자열 순서가 달력 순서와 같다.
  if (start !== null && end !== null && start > end) {
    throw new RangeError("시작 월은 종료 월보다 늦을 수 없습니다.");
  }
  if (start !== null && month < start) return false;
  if (end !== null && month > end) return false;
  return true;
}

/**
 * 예산상 투자 가능액
 * = 예산 소득 + 예상 환급 − 일반 배정 예산 − 생활비 예산 − 예정 적립액 (PRD 5절)
 */
export function summarizeBudget(
  items: readonly BudgetItem[],
  month: string,
): BudgetSummary {
  assertMonth(month);
  const total = { income: 0, refund: 0, general: 0, living: 0, fund: 0 };
  let hasLiving = false;

  for (const item of items) {
    assertWon(item.amount);
    if (!isActiveInMonth(item, month)) continue;

    switch (item.kind) {
      case "expense":
      case "allowance":
        total.general += item.amount;
        break;
      case "goal":
        break; // 목표액은 나가는 돈이 아니다.
      case "living":
        if (hasLiving) {
          throw new RangeError("한 달의 생활비 한도는 하나만 둘 수 있습니다.");
        }
        hasLiving = true;
        total.living = item.amount;
        break;
      case "income":
      case "refund":
      case "fund":
        total[item.kind] += item.amount;
        break;
      default:
        throw new RangeError("알 수 없는 예산 항목입니다.");
    }
  }

  return {
    ...total,
    investable:
      total.income + total.refund - total.general - total.living - total.fund,
  };
}
