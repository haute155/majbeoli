import { createHmac } from "node:crypto";

/**
 * 암호문은 같은 값도 매번 달라 검색할 수 없다. 같은 값이면 항상 같은 결과가 나오는 찾기용 값을 만든다.
 * 이메일은 추측하기 쉬워 열쇠 없는 해시로는 숨길 수 없으므로 HMAC을 쓴다.
 */
export type LookupHash = (
  purpose: "email" | "google_sub",
  value: string,
) => string;

export function createLookupHash(encodedKey: string): LookupHash {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encodedKey)) {
    throw new Error("LOOKUP_HMAC_KEY 형식이 올바르지 않습니다.");
  }
  const key = Buffer.from(encodedKey, "base64");
  return (purpose, value) =>
    createHmac("sha256", key)
      .update(JSON.stringify([purpose, value]))
      .digest("base64url");
}
