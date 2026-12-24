"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");

  async function logOut() {
    setState("pending");
    const response = await fetch("/api/auth/logout", { method: "POST" }).catch(
      () => null,
    );
    if (response?.ok) router.refresh();
    else setState("failed");
  }

  return (
    <>
      <button
        type="button"
        onClick={logOut}
        disabled={state === "pending"}
        className="mt-4 w-full rounded-lg border px-4 py-3 disabled:opacity-50"
      >
        로그아웃
      </button>
      {state === "failed" && (
        <p role="alert" className="mt-2 text-red-700">
          로그아웃하지 못했습니다. 다시 시도해 주세요.
        </p>
      )}
    </>
  );
}
