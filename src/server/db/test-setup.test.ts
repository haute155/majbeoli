import { expect, it } from "vitest";
import { testDatabaseName } from "./test-setup";

it("내 컴퓨터에 있고 이름이 _test로 끝나는 DB만 테스트에 쓴다", () => {
  expect(testDatabaseName("postgresql://u:p@127.0.0.1:5434/majbeoli_test")).toBe("majbeoli_test");
  for (const url of [
    "postgresql://u:secret@127.0.0.1:5434/majbeoli",
    "postgresql://u:secret@db.example.com/majbeoli_test",
    "postgresql://u:secret@127.0.0.1/majbeoli_test?host=db.example.com",
    "u:secret@주소 아님",
  ]) {
    expect(() => testDatabaseName(url)).toThrow(/^테스트 DB는 내 컴퓨터에 있고 이름이 _test로 끝나야 합니다\.$/);
  }
});
