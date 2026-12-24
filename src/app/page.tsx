import Link from "next/link";
import { getCurrentUser } from "@/server/auth/current-user";
import { LogoutButton } from "./logout-button";

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <main className="mx-auto max-w-md px-5 py-16">
      <h1 className="text-2xl font-bold">
        Majbeoli <span className="text-base font-normal">맞벌이</span>
      </h1>
      <p className="mt-2">혼자서도, 함께도 쓰는 월간 가계부</p>
      {user ? (
        <div className="mt-8">
          <p className="break-all">{user.email}로 로그인했습니다.</p>
          <LogoutButton />
        </div>
      ) : (
        <Link
          href="/login"
          className="mt-8 block rounded-lg bg-black px-4 py-3 text-center text-white"
        >
          로그인
        </Link>
      )}
    </main>
  );
}
