// .env를 만든다. 이미 있으면 덮어쓰지 않는다. 열쇠를 잃으면 데이터를 복구할 수 없다.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const password = randomBytes(24).toString("hex");
// 열쇠를 새로 만들 때마다 이름도 달라야 예전 열쇠와 함께 등록할 수 있다.
const keyId = `k${randomBytes(4).toString("hex")}`;
const key = randomBytes(32).toString("base64");
const url = (name) =>
  `postgresql://majbeoli:${password}@127.0.0.1:5434/${name}`;

const content = `POSTGRES_PASSWORD=${password}
DATABASE_URL=${url("majbeoli")}
TEST_DATABASE_URL=${url("majbeoli_test")}
DATA_ENCRYPTION_KEYS=${keyId}:${key}
`;

try {
  writeFileSync(".env", content, { flag: "wx", mode: 0o600 });
  console.log(".env를 만들었습니다. DATA_ENCRYPTION_KEYS는 따로 보관하세요.");
  console.log(
    "이미 쓰던 DB가 있다면 새 비밀번호로 접속할 수 없습니다. 보관한 .env를 되돌리세요.",
  );
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env가 이미 있어 그대로 두었습니다.");
}
