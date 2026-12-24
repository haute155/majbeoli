import {
  randomBytes,
  scrypt,
  type ScryptOptions,
  timingSafeEqual,
} from "node:crypto";

// OWASP 권장값. 한 번 계산하는 데 메모리 128MB를 써서 대량 대입을 어렵게 한다.
const OPTIONS: ScryptOptions = {
  N: 2 ** 17,
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024,
};
const KEY_BYTES = 32;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, OPTIONS, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

/** 계정이 없어도 같은 시간이 걸리게 계산한다. 응답 시간으로 가입 여부를 알 수 없게 한다. */
export async function verifyPassword(
  password: string,
  stored: string | null,
): Promise<boolean> {
  const [, salt = "", key = ""] = stored?.split("$") ?? [];
  const actual = await derive(password, Buffer.from(salt, "base64url"));
  const expected = Buffer.from(key, "base64url");
  return expected.length === KEY_BYTES && timingSafeEqual(actual, expected);
}
