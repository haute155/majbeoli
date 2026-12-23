import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

export function createDatabase(connectionString: string): {
  db: Database;
  pool: Pool;
} {
  const pool = new Pool({ connectionString });
  // 쉬고 있던 연결이 끊겨도 서버가 종료되지 않게 한다. 다음 요청은 새로 연결한다.
  pool.on("error", (error: Error & { code?: string }) => {
    console.error("DB 연결이 끊겼습니다.", error.code ?? "");
  });
  return { db: drizzle({ client: pool, schema }), pool };
}
