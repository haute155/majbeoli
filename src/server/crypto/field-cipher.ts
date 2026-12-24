import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * 암호문이 저장된 위치. 암호문을 다른 행이나 다른 가계부로 옮기면 복호화에 실패한다.
 */
export type FieldLocation = {
  householdId: string;
  table: string;
  rowId: string;
  column: string;
};

/** 가계부에 속하지 않는 값(사용자 이메일)의 위치 */
export type UserFieldLocation = Omit<FieldLocation, "householdId"> & {
  householdId: null;
};

type AnyLocation = FieldLocation | UserFieldLocation;

export type FieldCipher = {
  encryptText(value: string, location: AnyLocation): string;
  decryptText(stored: string, location: AnyLocation): string;
  encryptWon(amount: number, location: FieldLocation): string;
  decryptWon(stored: string, location: FieldLocation): number;
};

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** 자릿수로 금액 규모를 짐작하지 못하게 모든 금액을 같은 길이로 맞춘다. */
const WON_DIGITS = 16;

function parseKeys(spec: string): Map<string, Buffer> {
  const keys = new Map<string, Buffer>();
  for (const entry of spec.split(",")) {
    const [, id, encoded] =
      /^([A-Za-z0-9_-]+):([A-Za-z0-9+/]{43}=)$/.exec(entry.trim()) ?? [];
    // 열쇠 값이 로그에 남지 않도록 내용은 오류에 넣지 않는다.
    if (!id || !encoded || keys.has(id)) {
      throw new Error("DATA_ENCRYPTION_KEYS 형식이 올바르지 않습니다.");
    }
    keys.set(id, Buffer.from(encoded, "base64"));
  }
  return keys;
}

/** Postgres는 UUID를 소문자로 돌려주므로 표기를 통일해야 저장한 값을 다시 읽을 수 있다. */
function normalizeId(id: string): string {
  const normalized = id.toLowerCase();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(normalized)) {
    throw new Error("ID는 UUID여야 합니다.");
  }
  return normalized;
}

function additionalData(keyId: string, location: AnyLocation): Buffer {
  const { table, column } = location;
  // "user"는 UUID가 아니므로 어떤 가계부의 암호문과도 겹치지 않는다.
  const householdId =
    location.householdId === null ? "user" : normalizeId(location.householdId);
  const rowId = normalizeId(location.rowId);
  return Buffer.from(
    JSON.stringify([VERSION, keyId, householdId, table, rowId, column]),
  );
}

export function createFieldCipher(keySpec: string): FieldCipher {
  const keys = parseKeys(keySpec);
  const [currentKeyId, currentKey] = [...keys][0];

  function encryptText(value: string, location: AnyLocation): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", currentKey, iv);
    cipher.setAAD(additionalData(currentKeyId, location));
    const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return [
      VERSION,
      currentKeyId,
      iv.toString("base64url"),
      body.toString("base64url"),
      cipher.getAuthTag().toString("base64url"),
    ].join(".");
  }

  function decryptText(stored: string, location: AnyLocation): string {
    const parts = stored.split(".");
    const [version, keyId, iv, body, tag] = parts;
    const key = keys.get(keyId);
    if (parts.length !== 5 || version !== VERSION || !key) {
      throw new Error("저장된 값을 복호화할 수 없습니다.");
    }
    try {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(iv, "base64url"),
        { authTagLength: TAG_BYTES },
      );
      decipher.setAAD(additionalData(keyId, location));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(body, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new Error("저장된 값을 복호화할 수 없습니다.");
    }
  }

  return {
    encryptText,
    decryptText,
    encryptWon(amount, location) {
      if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new RangeError("금액은 0 이상의 원 단위 정수여야 합니다.");
      }
      return encryptText(String(amount).padStart(WON_DIGITS, "0"), location);
    },
    decryptWon(stored, location) {
      const digits = decryptText(stored, location);
      const amount = Number(digits);
      if (!/^\d{16}$/.test(digits) || !Number.isSafeInteger(amount)) {
        throw new Error("저장된 금액의 형식이 올바르지 않습니다.");
      }
      return amount;
    },
  };
}
