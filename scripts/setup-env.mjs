// .env를 만든다. 이미 있으면 새로 생긴 항목만 덧붙이고 기존 값은 바꾸지 않는다.
// 열쇠를 잃으면 데이터를 복구할 수 없다.
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const password = randomBytes(24).toString("hex");
// 열쇠를 새로 만들 때마다 이름도 달라야 예전 열쇠와 함께 등록할 수 있다.
const keyId = `k${randomBytes(4).toString("hex")}`;
const key = () => randomBytes(32).toString("base64");
const url = (name) =>
  `postgresql://majbeoli:${password}@127.0.0.1:5434/${name}`;

/** 처음 버전 뒤에 생긴 항목. 예전에 만든 .env에도 덧붙인다. */
const added = {
  APP_URL: "http://localhost:3100",
  LOOKUP_HMAC_KEY: key(),
};
const lines = (entries) =>
  Object.entries(entries)
    .map(([name, value]) => `${name}=${value}\n`)
    .join("");

const content = lines({
  POSTGRES_PASSWORD: password,
  DATABASE_URL: url("majbeoli"),
  TEST_DATABASE_URL: url("majbeoli_test"),
  DATA_ENCRYPTION_KEYS: `${keyId}:${key()}`,
  ...added,
});

try {
  writeFileSync(".env", content, { flag: "wx", mode: 0o600 });
  console.log(
    ".env를 만들었습니다. DATA_ENCRYPTION_KEYS와 LOOKUP_HMAC_KEY는 따로 보관하세요.",
  );
  console.log(
    "이미 쓰던 DB가 있다면 새 비밀번호로 접속할 수 없습니다. 보관한 .env를 되돌리세요.",
  );
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  const existing = readFileSync(".env", "utf8");
  // 이름만 있고 값이 빈 줄도 없는 것으로 본다. 뒤에 덧붙인 값이 쓰인다.
  const missing = Object.entries(added).filter(
    ([name]) => !new RegExp(`^\\s*(export\\s+)?${name}\\s*=[ \\t]*\\S`, "m").test(existing),
  );
  if (missing.length === 0) {
    console.log(".env가 이미 있어 그대로 두었습니다.");
  } else {
    const separator = existing === "" || existing.endsWith("\n") ? "" : "\n";
    appendFileSync(".env", separator + lines(Object.fromEntries(missing)));
    // 값은 출력하지 않는다.
    console.log(
      `.env에 없던 항목을 덧붙였습니다: ${missing.map(([name]) => name).join(", ")}`,
    );
    console.log(
      "LOOKUP_HMAC_KEY를 덧붙였다면 따로 보관하세요. 이미 가입한 사용자가 있다면 예전 열쇠를 되돌려야 합니다.",
    );
  }
}
