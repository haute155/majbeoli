import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Majbeoli 맞벌이",
  description: "혼자서도, 함께도 쓰는 월간 가계부",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
