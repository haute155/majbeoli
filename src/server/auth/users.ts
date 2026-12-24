import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "../db/schema";
import type { AuthContext } from "./context";
import type { GoogleIdentity } from "./google";
import { hashPassword, verifyPassword } from "./password";

type Context = Pick<AuthContext, "db" | "cipher" | "lookup">;

export class EmailInUseError extends Error {
  constructor() {
    super("이미 다른 계정이 쓰는 이메일입니다.");
  }
}

const emailLocation = (userId: string) => ({
  householdId: null,
  table: "users",
  rowId: userId,
  column: "email_enc",
});

function emailColumns({ cipher, lookup }: Context, id: string, email: string) {
  return {
    emailEnc: cipher.encryptText(email, emailLocation(id)),
    emailLookup: lookup("email", email),
  };
}

export function decryptEmail(
  { cipher }: Pick<Context, "cipher">,
  user: { id: string; emailEnc: string },
): string {
  return cipher.decryptText(user.emailEnc, emailLocation(user.id));
}

/** 동시에 가입해도 하나만 성공하도록 먼저 조회하지 않고 DB의 유일 제약으로 판단한다. */
async function rejectDuplicateEmail<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    const cause = (error as { cause?: { constraint?: string } }).cause;
    if (cause?.constraint === "users_email_lookup_unique") {
      throw new EmailInUseError();
    }
    throw error;
  }
}

/** 이메일은 normalizeEmail을 거친 값이어야 한다. */
export async function createLocalUser(
  context: Context,
  input: { email: string; password: string },
): Promise<string> {
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  await rejectDuplicateEmail(
    context.db.insert(users).values({
      id,
      ...emailColumns(context, id, input.email),
      passwordHash,
    }),
  );
  return id;
}

/** 이메일이 없는 경우와 비밀번호가 틀린 경우를 구분하지 않고 null을 돌려준다. */
export async function findLocalUser(
  context: Context,
  input: { email: string; password: string },
): Promise<string | null> {
  const [user] = await context.db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.emailLookup, context.lookup("email", input.email)));
  const matches = await verifyPassword(
    input.password,
    user?.passwordHash ?? null,
  );
  return matches ? user.id : null;
}

/**
 * 구글 계정은 바뀔 수 있는 이메일이 아니라 구글 계정 번호로 찾는다.
 * 같은 이메일의 다른 계정이 있어도 자동으로 합치지 않는다. 남이 먼저 만든 계정에 연결될 수 있다.
 */
export async function findOrCreateGoogleUser(
  context: Context,
  { sub, email }: GoogleIdentity,
): Promise<string> {
  const googleSubLookup = context.lookup("google_sub", sub);
  const find = () =>
    context.db
      .select({ id: users.id, emailLookup: users.emailLookup })
      .from(users)
      .where(eq(users.googleSubLookup, googleSubLookup));

  let [user] = await find();
  if (!user) {
    const id = randomUUID();
    const [created] = await rejectDuplicateEmail(
      context.db
        .insert(users)
        .values({ id, ...emailColumns(context, id, email), googleSubLookup })
        // 같은 계정의 첫 로그인이 동시에 두 번 오면 먼저 저장된 쪽을 쓴다.
        .onConflictDoNothing({ target: users.googleSubLookup })
        .returning({ id: users.id }),
    ).catch(async (error: unknown) => {
      if (error instanceof EmailInUseError && (await find()).length > 0) {
        return [];
      }
      throw error;
    });
    if (created) return created.id;
    [user] = await find();
  }

  // 초대는 확인된 이메일로 대조하므로(PRD 2절) 구글에서 바뀐 이메일을 따라간다.
  if (user.emailLookup !== context.lookup("email", email)) {
    await rejectDuplicateEmail(
      context.db
        .update(users)
        .set(emailColumns(context, user.id, email))
        .where(eq(users.id, user.id)),
    );
  }
  return user.id;
}
