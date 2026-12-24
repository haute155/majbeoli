# 로그인

이슈 #3. 제품 정책은 [PRD](../docs/PRD.md) 2절, 7절, 9절이 기준이다.

## 로그인 방법

| 방법 | 개발 | 운영 |
|---|---|---|
| 구글 | 키가 있으면 가능 | 키가 있으면 가능 |
| 이메일과 비밀번호 | 가능 | 불가. 가입과 로그인 모두 404 |

`NODE_ENV`가 `development`나 `test`가 아니면 운영으로 본다. 비밀번호 재설정은 없다.

## API

| 요청 | 성공 | 실패 |
|---|---|---|
| `POST /api/auth/signup` `{email, password}` | 201, 로그인 상태가 된다 | 422 형식 오류, 409 이미 쓰는 이메일 |
| `POST /api/auth/login` `{email, password}` | 200 | 422 형식 오류, 401 이메일 또는 비밀번호 불일치 |
| `POST /api/auth/logout` | 204. 로그인하지 않았어도 같다 | |
| `GET /api/auth/me` | 200 `{id, email}` | 401 |
| `GET /api/auth/google` | 구글로 이동 | 404 키가 없음 |
| `GET /api/auth/google/callback` | `/`로 이동 | `/login?error=google` 또는 `/login?error=email`로 이동 |

- POST 요청은 `Origin`이 `APP_URL`과 같아야 한다. 다르거나 없으면 403이다.
- 비밀번호는 8~128자다. 이메일은 앞뒤 공백을 지우고 소문자로 바꾼다.
- 로그인이 필요한 API는 `withUser`를 거친다. 가계부 접근 권한은 따로 확인해야 한다(#4).

## 세션

- 쿠키에는 난수 토큰을, DB에는 토큰의 SHA-256만 저장한다. 30일 뒤 만료되며 연장하지 않는다.
- 로그아웃하면 DB에서 지운다. 복사해 둔 쿠키도 바로 쓸 수 없다. 다른 기기의 로그인은 유지한다.
- 쿠키는 `HttpOnly`, `SameSite=Lax`다. 개발이 아니면 이름이 `__Host-session`이고 HTTPS에서만 보낸다.

## 저장하는 값

| 열 | 내용 |
|---|---|
| `users.email_enc` | 암호화한 이메일. 화면에 보여줄 때 복호화한다 |
| `users.email_lookup` | 이메일의 HMAC-SHA256. 사용자를 찾을 때 쓴다 |
| `users.google_sub_lookup` | 구글 계정 번호의 HMAC-SHA256 |
| `users.password_hash` | scrypt 해시. 개발용 |

구글이 주는 이름, 사진, 토큰은 저장하지 않는다. `LOOKUP_HMAC_KEY`는 바꿀 수 없다. 바꾸면 기존 사용자를 찾지 못한다.

## 구글 로그인

1. `state`와 `nonce`를 10분짜리 쿠키에 저장하고 구글로 보낸다.
2. 돌아온 `state`가 쿠키와 같을 때만 코드를 토큰으로 바꾼다.
3. ID 토큰의 `iss`, `aud`, `exp`, `nonce`, `email_verified`를 확인한다. 토큰을 구글에서 HTTPS로 직접 받으므로 서명은 확인하지 않는다.
4. 구글 계정 번호로 사용자를 찾고 없으면 만든다. 구글에서 이메일이 바뀌었으면 따라 바꾼다.

같은 이메일의 다른 계정이 있으면 합치지 않고 거부한다.

## 알려진 한계

로그인 시도 횟수를 제한하지 않는다. 비밀번호 로그인이 개발용이기 때문이다.
