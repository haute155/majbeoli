"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

const NETWORK_ERROR = "연결하지 못했습니다. 다시 시도해 주세요.";

/** 개발 환경에서만 보인다. 운영에서는 서버도 요청을 거부한다. */
export function LocalLoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const action = submitter?.getAttribute("value") === "signup" ? "signup" : "login";
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/auth/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
        }),
      });
      if (response.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? NETWORK_ERROR);
    } catch {
      setError(NETWORK_ERROR);
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <p className="text-sm text-gray-600">
        개발용 로그인입니다. 가상 이메일만 쓰세요.
      </p>
      <label className="block">
        이메일
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="mt-1 w-full rounded-lg border px-3 py-3"
        />
      </label>
      <label className="block">
        비밀번호 (8자 이상)
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={8}
          maxLength={128}
          required
          className="mt-1 w-full rounded-lg border px-3 py-3"
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button
        value="login"
        disabled={pending}
        className="w-full rounded-lg bg-black px-4 py-3 text-white disabled:opacity-50"
      >
        로그인
      </button>
      <button
        value="signup"
        disabled={pending}
        className="w-full rounded-lg border px-4 py-3 disabled:opacity-50"
      >
        새로 가입
      </button>
    </form>
  );
}
