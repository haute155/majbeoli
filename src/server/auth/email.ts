/**
 * 같은 이메일이 항상 같은 찾기용 값이 되도록 표기를 통일한다. 이메일이 아니면 null이다.
 * 이 규칙을 바꾸면 이미 저장한 찾기용 값과 맞지 않는다.
 */
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().normalize("NFC").toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}
