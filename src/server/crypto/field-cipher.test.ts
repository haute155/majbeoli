import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createFieldCipher, type FieldLocation } from "./field-cipher";

const key = (id: string) => `${id}:${randomBytes(32).toString("base64")}`;
const k1 = key("k1");
const cipher = createFieldCipher(k1);
const location: FieldLocation = {
  householdId: randomUUID(),
  table: "budget_items",
  rowId: randomUUID(),
  column: "amount_enc",
};

describe("field cipher", () => {
  it.each([0, 1, 970_000, Number.MAX_SAFE_INTEGER])(
    "금액 %s을 암호화했다가 그대로 읽는다",
    (amount) => {
      expect(cipher.decryptWon(cipher.encryptWon(amount, location), location)).toBe(amount);
    },
  );

  it.each(["", "한글 메모 🏠", "a.b,c:d"])("문구 '%s'을 그대로 읽는다", (text) => {
    expect(cipher.decryptText(cipher.encryptText(text, location), location)).toBe(text);
  });

  it("같은 금액도 매번 다르게 저장하고 길이로 금액을 드러내지 않는다", () => {
    const a = cipher.encryptWon(970_000, location);
    expect(a).not.toBe(cipher.encryptWon(970_000, location));
    expect(a).toHaveLength(cipher.encryptWon(0, location).length);
    expect(a).not.toContain("970000");
  });

  it.each(["householdId", "table", "rowId", "column"] as const)(
    "%s가 다른 곳으로 옮긴 값은 읽지 못한다",
    (field) => {
      const stored = cipher.encryptWon(970_000, location);
      expect(() => cipher.decryptWon(stored, { ...location, [field]: randomUUID() })).toThrow();
    },
  );

  it("ID를 대문자로 받아도 같은 값으로 읽고 UUID가 아니면 거부한다", () => {
    const upper = { ...location, householdId: location.householdId.toUpperCase(), rowId: location.rowId.toUpperCase() };
    expect(cipher.decryptWon(cipher.encryptWon(970_000, upper), location)).toBe(970_000);
    expect(cipher.decryptWon(cipher.encryptWon(970_000, location), upper)).toBe(970_000);
    expect(() => cipher.encryptWon(1, { ...location, householdId: "1" })).toThrow("UUID");
  });

  it("어느 부분이든 바뀐 값은 읽지 못한다", () => {
    const parts = cipher.encryptWon(970_000, location).split(".");
    for (let i = 0; i < parts.length; i++) {
      const changed = [...parts];
      changed[i] = (changed[i][0] === "A" ? "B" : "A") + changed[i].slice(1);
      expect(() => cipher.decryptWon(changed.join("."), location)).toThrow();
    }
    const shortTag = [...parts.slice(0, 4), parts[4].slice(0, 6)].join(".");
    expect(() => cipher.decryptWon(shortTag, location)).toThrow();
  });

  it("다른 열쇠로는 읽지 못하고 오류에 값이나 열쇠를 남기지 않는다", () => {
    const stored = cipher.encryptWon(970_000, location);
    const other = createFieldCipher(key("k1"));
    expect(() => other.decryptWon(stored, location)).toThrow(/^저장된 값을 복호화할 수 없습니다\.$/);
  });

  it("열쇠를 바꿔도 예전 값을 읽고 새 값은 새 열쇠로 저장한다", () => {
    const old = cipher.encryptWon(970_000, location);
    const rotated = createFieldCipher(`${key("k2")},${k1}`);
    expect(rotated.decryptWon(old, location)).toBe(970_000);
    expect(rotated.encryptWon(1, location)).toMatch(/^v1\.k2\./);
  });

  it.each([-1, 0.5, 2 ** 53, Number.NaN])("잘못된 금액 %s은 거부한다", (amount) => {
    expect(() => cipher.encryptWon(amount, location)).toThrow(RangeError);
  });

  it.each(["", "k1", "k1:short", "k1:" + "A".repeat(44), `${k1},${k1}`])(
    "잘못된 열쇠 설정은 거부한다",
    (spec) => {
      expect(() => createFieldCipher(spec)).toThrow(/^DATA_ENCRYPTION_KEYS 형식이 올바르지 않습니다\.$/);
    },
  );
});
