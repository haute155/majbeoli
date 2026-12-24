# Majbeoli 맞벌이

[![CI](https://github.com/haute155/majbeoli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/haute155/majbeoli/actions/workflows/ci.yml)

혼자서도, 함께도 쓰는 월간 가계부. 부부가 한 달 예산을 같이 세우고, 쓸 돈과 모을 돈을 빼면 얼마를 투자할 수 있는지 확인하는 서비스입니다.

## 현재 상태

개발 중이며 지금은 로그인까지 할 수 있습니다. 진행 상황은 [이슈](https://github.com/haute155/majbeoli/issues)에서 볼 수 있습니다.

- [x] 월 예산과 투자 가능액 계산
- [x] PostgreSQL 저장과 필드 암호화
- [x] 로그인 ([#3](https://github.com/haute155/majbeoli/issues/3))
- [ ] 가계부별 접근 권한 ([#4](https://github.com/haute155/majbeoli/issues/4))
- [ ] 예산 API ([#5](https://github.com/haute155/majbeoli/issues/5))
- [ ] 첫 예산 만들기 화면 ([#6](https://github.com/haute155/majbeoli/issues/6))

## 기술

Next.js 16(App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL 17, Drizzle ORM, Vitest

## 구조

```
src/
├─ app/               화면
├─ domain/            예산 계산. DB와 화면을 모르는 순수 함수
└─ server/
   ├─ auth/           로그인과 세션
   ├─ crypto/         필드 암호화
   ├─ db/             테이블 정의와 연결
   └─ budget/         예산 저장과 조회
drizzle/              DB 마이그레이션 SQL
```

## 눈여겨볼 부분

**금액과 이름은 암호화해서 저장합니다.** DB를 직접 열어도 금액, 항목명, 이름은 암호문으로만 보입니다. AES-256-GCM으로 암호화하면서 가계부, 테이블, 행, 열 정보를 함께 묶어, 암호문을 다른 자리로 옮기면 읽을 수 없습니다. 항목의 종류, 개수, 적용 월은 암호화하지 않습니다. ([field-cipher.ts](src/server/crypto/field-cipher.ts))

**DB도 규칙을 검사합니다.** 암호문 형식이 아닌 값은 제약 조건이 거부하고, 다른 가계부의 구성원을 예산 항목에 연결하는 것은 복합 외래 키가 막습니다. ([schema.ts](src/server/db/schema.ts))

**잘못된 예산은 계산하지 않습니다.** 시작 월이 종료 월보다 늦거나 한 달에 생활비 한도가 둘이면, 틀린 합계를 보여주는 대신 오류를 냅니다. ([budget.ts](src/domain/budget.ts))

## 실행 방법

Node.js 24, pnpm 10, Docker가 필요합니다.

```bash
pnpm install
pnpm env:setup    # .env 생성 (비밀번호와 암호화 열쇠)
pnpm db:up        # PostgreSQL 시작
pnpm db:migrate   # 테이블 생성
pnpm dev          # http://localhost:3100
```

예전에 만든 `.env`가 있다면 `pnpm env:setup`을 다시 실행하세요. 새로 생긴 항목만 추가됩니다. `DATA_ENCRYPTION_KEYS`를 잃으면 저장한 데이터를 복구할 수 없고, `LOOKUP_HMAC_KEY`를 잃으면 기존 사용자를 찾지 못해 빈 계정이 새로 생깁니다.

개발 환경에서는 이메일과 비밀번호로 가입할 수 있습니다. 구글 로그인을 쓰려면 구글 콘솔에 `http://localhost:3100/api/auth/google/callback`을 등록하고 `.env`에 `GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`을 넣으세요.

## 검사

```bash
pnpm lint
pnpm typecheck
pnpm test         # 단위 테스트
pnpm test:db      # DB 테스트 (majbeoli_test를 지우고 새로 만듭니다)
pnpm build
```

PR을 올리면 같은 검사가 GitHub Actions에서 실행됩니다.

## 개발 방식

AI 코딩 도구(Claude Code)와 함께 개발합니다. 설계 결정과 병합은 사람이 하고, 구현은 AI가 맡습니다. 금액 계산, 접근 권한처럼 중요한 변경은 구현 과정을 모르는 별도 AI가 다시 검토합니다.

- [기획서](docs/PRD.md): 요구사항, 계산 방법, 검수 기준
- [구조](docs/architecture.md): 폴더 역할, 저장 흐름, 암호화
- [작업 방식](docs/conventions.md): 티켓 처리 순서, 코드와 테스트 규칙
- [AI 규칙](AGENTS.md)과 [검토 에이전트](.claude/agents)
