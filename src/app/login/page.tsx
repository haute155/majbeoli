import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/server/auth/context";
import { getCurrentUser } from "@/server/auth/current-user";
import { LocalLoginForm } from "./local-login-form";

export const metadata: Metadata = { title: "로그인 | Majbeoli 맞벌이" };

const ERRORS: Record<string, string> = {
  google: "구글 로그인을 마치지 못했습니다. 다시 시도해 주세요.",
  email: "이미 다른 계정이 쓰는 이메일입니다.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  const { google, localLogin } = getAuthContext();
  const { error } = await searchParams;
  const message =
    typeof error === "string" && Object.hasOwn(ERRORS, error)
      ? ERRORS[error]
      : null;

  return (
    <main className="mx-auto max-w-md px-5 py-16">
      <h1 className="text-2xl font-bold">로그인</h1>
      {message && (
        <p role="alert" className="mt-4 text-red-700">
          {message}
        </p>
      )}
      {google && (
        // 다른 사이트로 이동하므로 Link로 미리 불러오지 않는다.
        <a
          href="/api/auth/google"
          className="mt-8 block rounded-lg border px-4 py-3 text-center"
        >
          구글로 계속하기
        </a>
      )}
      {localLogin && <LocalLoginForm />}
      {!google && !localLogin && (
        <p className="mt-4">지금은 로그인할 수 없습니다.</p>
      )}
    </main>
  );
}
