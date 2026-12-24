import { existsSync } from "node:fs";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { TestProject } from "vitest/node";
import { createDatabase } from "./client";

declare module "vitest" {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

/** 테스트는 DB를 지우고 시작한다. 내 컴퓨터에 있고 이름이 _test로 끝나는 DB만 허용한다. */
export function testDatabaseName(url: string): string {
  // 주소에 비밀번호가 있으므로 오류에 주소를 남기지 않는다.
  const parsed = URL.canParse(url) ? new URL(url) : null;
  const name = parsed?.pathname.slice(1) ?? "";
  const isLocal = ["127.0.0.1", "localhost"].includes(parsed?.hostname ?? "");
  if (!isLocal || parsed?.search || !/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error("테스트 DB는 내 컴퓨터에 있고 이름이 _test로 끝나야 합니다.");
  }
  return name;
}

export default async function setup(project: TestProject): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL이 없습니다.");
  const name = testDatabaseName(url);

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`drop database if exists "${name}" with (force)`);
    await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }

  const { db, pool } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
  project.provide("testDatabaseUrl", url);
}
