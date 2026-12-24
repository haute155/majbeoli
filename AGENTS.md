# majbeoli

부부가 함께 쓰는 재무관리 서비스. 이 파일은 모든 AI 도구가 따르는 공통 규칙이다.

## 기준 문서

| 알고 싶은 것 | 문서 |
|---|---|
| 무엇을 만드는가 | `docs/PRD.md` (계산 5절, 데이터와 개인정보 7절, 검수 숫자 8절, 남은 결정 13절) |
| 코드가 어떻게 나뉘는가 | `docs/architecture.md` |
| 어떻게 일하는가 | `docs/conventions.md` |
| 지금 할 일 | GitHub Issues (`gh issue list`) |

문서끼리 다르면 제품 동작은 `docs/PRD.md`, 작업 방식은 `docs/conventions.md`를 따른다. 코드와 문서가 다르면 임의로 맞추지 말고 개발자에게 알린다.

## 꼭 지킬 것

- 이 저장소는 공개다. 실제 금액, 계정, 금융정보, 토큰을 프롬프트, 테스트, 이슈, PR, 커밋, 화면 증거에 넣지 않는다. 예시는 `docs/PRD.md` 8절의 가상 사례만 쓴다.
- `.env`를 읽거나 출력하지 않는다. 필요한 항목은 `.env.example`에서 확인한다.
- 예산 계산은 `src/domain/`에서만 관리한다. 실제 확보액과 예상액, 미입력과 0원을 구분한다.
- 권한과 금액은 서버에서 검증한다.
- 금액, 항목명, 메모, 이름은 암호화해 `_enc` 열에 저장한다. 복호화한 값과 열쇠를 로그나 오류에 남기지 않는다.
- 되돌리기 비용이 큰 설계 결정은 코드를 쓰기 전에 개발자에게 묻는다. 위임받은 에이전트는 스스로 정하지 않고 돌려보낸다.
- 하지 않은 작업이나 검사를 했다고 보고하지 않는다.
- `main` 병합, 운영 DB 변경, 배포는 개발자가 한다.

## 명령

- `pnpm dev`: 개발 서버 (http://localhost:3100)
- `pnpm env:setup`: `.env` 생성 (처음 한 번)
- `pnpm db:up` / `pnpm db:down`: 개발용 Postgres 시작과 종료 (127.0.0.1:5434)
- `pnpm db:generate` / `pnpm db:migrate`: 스키마 변경을 SQL로 만들기와 적용
- `pnpm test`: 단위 테스트
- `pnpm test:db`: DB 테스트. `majbeoli_test`를 지우고 새로 만든다
- `pnpm lint` / `pnpm typecheck` / `pnpm build`: 정적 검사와 빌드
