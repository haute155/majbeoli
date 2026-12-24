import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { sessions, users } from "../db/schema";
import type { AuthContext } from "./context";
import { decryptEmail } from "./users";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export type CurrentUser = { id: string; email: string };

// 토큰은 추측할 수 없는 난수라서 비밀번호와 달리 빠른 해시로 충분하다.
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** 쿠키에 넣을 토큰을 돌려준다. DB에는 해시만 남는다. */
export async function createSession(
  { db }: Pick<AuthContext, "db">,
  userId: string,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.delete(sessions).where(lte(sessions.expiresAt, new Date(now)));
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(now + SESSION_SECONDS * 1000),
  });
  return token;
}

/** 토큰이 없거나, 틀렸거나, 만료됐거나, 로그아웃한 세션이면 null이다. */
export async function readSession(
  context: Pick<AuthContext, "db" | "cipher">,
  token: string | undefined,
): Promise<CurrentUser | null> {
  if (!token) return null;
  const [user] = await context.db
    .select({ id: users.id, emailEnc: users.emailEnc })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    );
  return user ? { id: user.id, email: decryptEmail(context, user) } : null;
}

export async function deleteSession(
  { db }: Pick<AuthContext, "db">,
  token: string | undefined,
): Promise<void> {
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
