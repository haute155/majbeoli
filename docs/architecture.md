# 구조

지금 `main`에 있는 코드를 설명한다. 앞으로 만들 것은 마지막 절에만 적는다.

## 폴더

| 위치 | 맡는 일 | 쓰면 안 되는 것 |
|---|---|---|
| `src/app/` | 첫 화면, 로그인 화면, 로그인 API(`api/auth/`) | DB 직접 접근 |
| `src/domain/` | 예산 계산. 입력을 받아 결과를 돌려주는 순수 함수 | DB, 화면, `src/server/` |
| `src/server/auth/` | 가입, 로그인, 세션, 로그인 확인 | 예산 계산, 가계부 접근 권한 |
| `src/server/crypto/` | 필드 암호화와 복호화, 찾기용 값 | DB |
| `src/server/db/` | 테이블 정의, 연결, 테스트 DB 준비 | 예산 계산 |
| `src/server/budget/` | 가계부와 예산을 암호화해 저장하고, 복호화해 읽기 | 권한 판단 |
| `drizzle/` | `pnpm db:generate`가 만든 마이그레이션 SQL | |
| `scripts/` | `.env` 생성과 새 항목 추가 | |
| `specs/` | 기능별 동작과 API | |

## 예산을 저장하고 읽는 흐름

```mermaid
flowchart LR
    R["budget/repository.ts"] -->|"금액, 항목명"| C["crypto/field-cipher.ts"]
    C -->|"암호문"| R
    R <-->|"_enc 열"| D[("PostgreSQL")]
    R -->|"복호화한 항목"| S["domain/budget.ts<br/>summarizeBudget"]
```

- `createBudget`은 예산과 항목을 한 트랜잭션으로 저장한다. 항목 하나라도 실패하면 아무것도 저장하지 않는다.
- `readBudgetItems`는 없는 예산과 다른 가계부의 예산에 똑같이 `null`을 돌려준다. 항목이 없는 예산은 빈 배열이다.
- 저장 함수는 로그인과 접근 권한을 확인하지 않는다. 부르는 쪽이 먼저 확인해야 한다.
- 아직 이 흐름을 부르는 API와 화면은 없다. 테스트에서만 실행된다.

## 로그인을 확인하는 흐름

```mermaid
flowchart LR
    A["app/api/.../route.ts"] --> B["auth/route.ts<br/>authRoute"]
    B --> C["auth/handlers.ts<br/>withUser"]
    C --> D["auth/sessions.ts<br/>readSession"]
    D <--> E[("sessions, users")]
    C -->|"세션 없음"| F["401"]
    C -->|"사용자"| G["실제 처리"]
```

- `withUser`는 값을 바꾸는 요청이면 `Origin`도 확인한다.
- 화면은 `withUser` 대신 `current-user.ts`의 `getCurrentUser`를 쓴다.
- `context.ts`가 환경 변수를 첫 요청 때 읽는다. 환경 변수가 없어도 빌드된다.
- `authRoute`는 예상하지 못한 오류를 500으로 답하고 쿼리에 넣은 값을 로그에 남기지 않는다.
- API와 저장하는 값은 [specs/authentication.md](../specs/authentication.md)에 있다.

## 테이블

```mermaid
erDiagram
    households ||--o{ people : ""
    households ||--o{ budgets : ""
    budgets ||--o{ budget_items : ""
    people |o--o{ budget_items : ""
    users ||--o{ sessions : ""
```

- `budget_items`는 `household_id`를 포함한 복합 외래 키로 예산과 사람을 참조한다. 다른 가계부의 예산이나 사람과는 연결할 수 없다.
- `budgets`는 적용 월과 버전으로 구분한다. `item_key`는 예산 버전이 바뀌어도 같은 항목임을 나타낸다.
- `users`는 아직 가계부와 연결되지 않는다(#4).
- 월 형식, 시작 월과 종료 월의 순서, 항목 종류, 암호문 형식은 DB의 CHECK 제약도 검사한다.

## 암호화

- 금액, 항목명, 가계부 이름, 구성원 이름을 앱에서 AES-256-GCM으로 암호화한다. 항목의 종류, 개수, 적용 월은 암호화하지 않는다.
- 저장 형식은 `v1.<열쇠 이름>.<iv>.<암호문>.<인증 태그>`다.
- 가계부, 테이블, 행, 열을 함께 인증하므로 암호문을 다른 자리로 옮기면 읽을 수 없다.
- 사용자 이메일은 가계부에 속하지 않아 가계부 자리에 `user`를 넣어 인증한다.
- 암호문으로는 검색할 수 없어 이메일과 구글 계정 번호는 `LOOKUP_HMAC_KEY`로 만든 찾기용 값(`_lookup` 열)을 따로 둔다.
- 금액은 16자리로 맞춘 뒤 암호화해 길이로 규모를 짐작할 수 없게 한다.
- 열쇠는 `.env`의 `DATA_ENCRYPTION_KEYS`에 있다. 맨 앞 열쇠로 저장하고 나머지는 읽을 때만 쓴다. 기존 값을 새 열쇠로 다시 암호화하는 기능은 없다.
- 복호화 오류에는 값과 열쇠를 넣지 않고, 개발용 DB는 거부한 값을 로그에 남기지 않는다.

## 검사

PR과 `main`에서 `.github/workflows/ci.yml`이 린트, 타입 검사, 단위 테스트, 마이그레이션, DB 테스트, 빌드를 실행한다. `main`은 PR로만 바꿀 수 있고 이 검사를 통과해야 병합된다. CodeQL과 Dependabot 보안 업데이트는 저장소 설정에서 켰고, GitHub Actions 갱신은 `.github/dependabot.yml`이 맡는다.

## 아직 없는 것

가계부별 접근 권한(#4), 예산 API(#5), 첫 화면(#6), 운영 환경
