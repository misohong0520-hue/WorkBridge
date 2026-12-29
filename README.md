# WorkBridge

외주 프로젝트를 찾고 프리랜서에게 일을 의뢰하는 서비스다. 한 계정으로 공고를 올리거나 지원하고, 계약 전 문의부터 계약·정산·후기까지 이어갈 수 있다.

[프로젝트 찾기](http://localhost:3000/projects) · [프리랜서 찾기](http://localhost:3000/freelancers) · [회원가입](http://localhost:3000/sign-up) · [AWS 운영 사이트](https://workbridge.hongsik.blog)

**개인 프로젝트** · 개발자 한 명이 Codex를 활용해 기획부터 구현·검증·배포까지 진행했다. 기존 AWS 기반 기술 스택은 개발자 확인에 따라 [대체 인정으로 반영했다](./산출물-구현계획서.md#workbridge에서-제시할-자료). [공개 저장소](https://github.com/misohong0520-hue/WorkBridge)의 [기술 자료 v1.1](https://github.com/misohong0520-hue/WorkBridge/releases/tag/technical-v1.1)에서 검증서, ERD, 서버 명세와 산출물 계획서를 내려받을 수 있다. 소스와 첨부 파일은 GitHub 로그인 없이 열 수 있다. PDF 4종에는 Pretendard 글꼴을 내장했다.

**처음 읽는다면** [최상위 폴더와 파일](#최상위-폴더와-파일)에서 프로젝트 구성을 살펴본 뒤 [공고 한 장이 표시되는 과정](#프로젝트-검색-결과가-카드로-보이기까지)을 따라가 보자. 서버를 켜지 않고 파일만 열어도 흐름을 이해할 수 있다.

| 하고 싶은 일 | 바로 가기 |
| --- | --- |
| 내 PC에서 시작하기 | [설치와 실행](#로컬에서-시작하기) · [데이터 위치](#데이터가-저장되는-곳) · [검증하기](#검증하기) |
| 최상위 구성 살펴보기 | [폴더 8개](#최상위-폴더) · [파일 13개](#최상위-파일) · [실행 명령 따라가기](#최상위에서-두-앱으로-이어지는-순서) |
| 발표와 제출 준비하기 | [기술 요건 검증서](./backend/docs/verification.md) · [산출물 구현계획서](./산출물-구현계획서.md) · [제작 일정](./산출물-구현계획서.md#제작-일정과-팀-작업-공간) · [제출처별 파일과 링크](./산출물-구현계획서.md#제출-절차와-최종-점검) |
| 소스 구조 이해하기 | [두 앱의 내부 구조](#두-앱의-내부-구조) · [폴더 명명 규칙](./AGENTS.md#폴더-명명-규칙) · [이름 선택 예시](#새-폴더-이름-정하기) · [기능별 폴더 표](#같은-기능을-양쪽에서-찾는-법) · [파일 이름 읽기](#파일-이름-읽는-법) · [코드를 읽는 순서](#코드를-읽는-순서) |
| 사용자 동작 따라가기 | [가입과 로그인](#로그인한-회원을-확인하는-과정) · [활동별 프로필](#활동별로-필요한-프로필) · [공고와 견적](#공고-작성과-견적-반영) · [계약 전 문의와 메시지함](#계약-전-문의와-메시지함) · [공고 지원](#공고-지원-한-건을-따라-읽는-순서) · [알림과 읽음](#알림-도착과-읽음-처리) · [직접 의뢰와 개인 거래](#지원과-직접-의뢰의-경로-구분) · [개인 거래의 결제](#개인-거래의-결제와-정산) · [계약부터 후기까지](#계약부터-결제와-후기까지) · [내역과 통계](#내-거래-내역과-관리자-통계) · [신고와 회원 관리](#신고-처리와-회원-이용-제한) |
| 파일 역할 찾아보기 | [전체 색인](#파일별-역할-색인) · [프런트엔드](#프런트엔드-파일-안내) · [백엔드](#백엔드-파일-안내) · [DB 구조와 변경 이력](#db-구조와-변경-이력) · [테스트와 운영 도구](#테스트와-운영-도구) |
| 기능 사용해 보기 | [회원 간 거래](#회원-간-거래-확인) · [계약서 확인과 PDF 다운로드](#기존-거래-확인) · [AI 단가 분석](#codex-cli로-단가-분석하기) · [외부 연동](#선택-연동과-사용-범위) |

## 로컬에서 시작하기

기존 설치에서는 아래 DB 변경을 반영한 뒤 `project3`에서 `npm run dev`를 실행한다. 필요한 경우 로컬 PostgreSQL을 먼저 켠 뒤 웹과 API를 함께 시작한다. [웹 화면](http://localhost:3000)과 [API 상태](http://localhost:4000/api/v1/health)를 확인한다. `Ctrl+C`는 웹과 API를 종료한다. DB까지 종료하려면 두 앱이 멈춘 뒤 `npm run db:stop`을 실행한다.

**기존 설치에서 DB 변경을 반영할 때**는 앱 시작 전에 [DB 설정](./backend/prisma.config.ts)의 대상이 본인 로컬 DB인지 확인한다. `npm run db:start` → `npm run db:migrate` → `npm run db:generate` 순서로 실행한다. `db:migrate`는 미적용 변경을 모두 반영하므로 이전 버전의 적용 이력도 먼저 확인한다. [메시지함 변경](./backend/prisma/migrations/202612280022_inquiries/migration.sql)은 테이블 3개와 접근 규칙을 추가한다. [신고·회원 이력 변경](./backend/prisma/migrations/202612290001_moderation_audit/migration.sql)은 기존 기록을 유지하고 담당자가 읽거나 쓸 수 있는 범위를 좁힌다. 회원과 공고를 다시 만들 필요가 없다.

**이 버전의 API를 시작하기 전**에 [알림 저장 순서 변경](./backend/prisma/migrations/202612290002_notification_order/migration.sql)을 적용한다. 이 변경은 기존 알림을 그대로 두고 `wb_notification_time` 함수를 추가한다. 함수가 없으면 알림을 함께 저장하는 지원·직접 의뢰·계약 요청도 실패한다.

처음 설치할 때는 [자동 검사](./.github/workflows/verify.yml)와 같은 Node.js 22.23.4를 권장한다. [루트 설정](./package.json)은 22.23.0 이상인 22.x, 24.x, 26 이상을 허용한다. 23과 25는 현재 테스트 도구의 지원 범위에서 빠진다.

```powershell
npm ci
npm run setup
npm run dev
```

- `npm ci`는 [잠금 파일](./package-lock.json)에 기록된 버전으로 두 앱의 라이브러리를 설치한다. 재설치 전에는 앱과 DB를 모두 중지한다.
- [`npm run setup`](./backend/scripts/setup.mjs)은 없는 환경 파일만 만들고 [로컬 PostgreSQL](./backend/scripts/postgres.mjs)의 위치와 접속 주소를 확인한다. 이어서 Prisma Client를 생성하고 아직 적용하지 않은 [DB 변경 이력](#db-변경-이력)을 순서대로 반영한다. 기존 환경 파일은 덮어쓰지 않는다. 최초 설치에서는 [서버 예제](./backend/.env.example)를 직접 복사하지 않는다. 설치 도구가 DB 계정별 비밀번호와 세션 키를 채워 `backend/.env`를 만든다.
- `npm run db:start`는 로컬 DB만 시작한다. 평소 웹을 열 때는 `npm run dev`에 이 단계가 포함되어 있다.
- `npm run db:migrate`에는 `MIGRATION_DATABASE_URL`이 필요하다. 이 값이 없으면 앱 계정으로 대체하지 않는다. `DATABASE_URL`도 설정했다면 두 주소의 호스트·포트·DB 이름이 같고 계정은 다른지 확인한다. 셸에 지정한 값은 `backend/.env`에 있는 값보다 우선한다. `npm run db:validate`와 `npm run db:generate`는 두 주소 없이도 실행할 수 있다.
- [마켓 화면](http://localhost:3000/projects)은 3000번에서 열고, 웹이 호출하는 API와 Google 로그인 후 돌아오는 주소는 4000번을 사용한다.

### 처음 설치한 경우와 기존 마켓의 차이

- **새 DB**에는 회원, 프로필, 공고와 거래가 없다. [회원가입](http://localhost:3000/sign-up) 후 [프로젝트 등록](http://localhost:3000/projects/new)에서 첫 공고를 올린다. 다른 회원이 지원하면 [회원 간 거래](#회원-간-거래-확인)를 진행할 수 있다.
- **기존 DB**에는 앞서 등록한 공고와 회원이 그대로 남는다. 예전에 준비한 공고 24건, 의뢰인 20명, 프리랜서 20명은 새로 생성되지 않는다. 목록에 공고가 보이지 않으면 검색 조건을 지우고 모집 상태를 **전체**로 바꿔 본다.
- **자동 검사**에는 별도의 일회용 DB를 쓴다. 실행 방법은 [검증하기](#검증하기)에서 확인한다.

### 데이터가 저장되는 곳

| 용도 | 위치 |
| --- | --- |
| 회원가입, 프로젝트 등록, 프리랜서 프로필, 계약과 후기 | `127.0.0.1:55984/workbridge_market_full` |
| Windows의 PostgreSQL 파일 | `%LOCALAPPDATA%\WorkBridge\PostgreSQL\market` |
| macOS / Linux | `~/Library/Application Support/WorkBridge/PostgreSQL/market` / `$XDG_DATA_HOME/WorkBridge/PostgreSQL/market` (기본 `~/.local/share`) |
| 개발용 DB 접속과 로그인 설정 | `backend/.env`에 서버 설정을 둔다. `WORKBRIDGE_DEV_GOOGLE_FILE`로 지정한 파일이 존재하면 개발 환경에서 그 파일의 Google 설정 두 항목을 우선한다. 예시 경로는 `.local/market/google.env`다. |
| 이전 설치의 계정 안내 | `.local/market/accounts-full.tsv`는 과거 설치에서 만든 경우에만 있다. 새 설치에서는 이 파일을 만들지 않는다. 기존 파일은 비공개로 보관한다. |
| 거래 자동 검사 | 시스템 임시 폴더에 생성하고 검사 종료 후 제거 |

DB 폴더의 숫자 파일은 PostgreSQL이 관리한다. 구조를 볼 때는 [Prisma 모델](./backend/prisma/schema)과 [ERD](./backend/docs/erd.md)를 연다. DB 폴더와 `backend/.env`, `.local`의 비공개 설정을 보존한다. 저장 경로가 사라졌다면 새로 초기화하기 전에 기존 폴더의 위치를 확인한다.

## 폴더별 역할

### 최상위 폴더와 파일

VS Code에서 `project3`를 열었을 때 가장 바깥에 보이는 위치를 **최상위** 또는 **루트**라고 부른다. 여기서 두 앱의 실행 명령과 공통 개발 도구를 관리한다. `frontend/`와 `backend/` 안에는 각 앱의 소스와 전용 설정이 들어 있다.

아래에서 이름 끝에 `/`가 있으면 폴더다. 점(`.`)으로 시작하는 이름도 실제 경로의 일부다. 설치 여부와 편집기 설정에 따라 일부 항목은 보이지 않을 수 있다.

**VS Code에서 세 폴더가 안 보이는 이유** — `project3`를 열면 [작업 영역 설정](./.vscode/settings.json)의 `files.exclude`가 `.github/`, `.husky/`, `.vscode/`를 탐색기에서 숨긴다. 모두 최상위에 그대로 있다. 확인하려면 아래 표의 파일 링크를 열거나 `Ctrl+Shift+P`에서 `Preferences: Open Workspace Settings (JSON)`을 찾는다. PowerShell에서는 `Get-ChildItem -Force`로 숨김 항목까지 볼 수 있다.

```text
project3/
├─ frontend/                 웹 화면과 사용자 입력
├─ backend/                  API, 업무 규칙과 데이터 저장
├─ .git/                     Git이 관리하는 변경 이력과 저장소 설정
├─ .github/                  GitHub에서 실행할 자동 검사
├─ .husky/                   Git에 연결한 경우 커밋 직전에 실행할 검사
├─ .vscode/                  이 프로젝트의 VS Code 설정
├─ .local/                   이 PC에서만 쓰는 비공개 설정과 계정 안내
├─ node_modules/             npm이 설치한 라이브러리와 개발 도구
├─ README.md                 사용법과 소스 읽기 안내
├─ AGENTS.md                 이 프로젝트에서 작업할 때 지킬 규칙
├─ 구현계획서.md              기능별 요구사항, 구현 순서와 완료 조건
├─ 산출물-구현계획서.md       기술 증빙, 발표와 개인 프로젝트 제출 절차
├─ 라이브러리-추천.md         기술과 도구를 선택한 이유
├─ package.json              공통 실행 명령과 필요한 패키지
├─ package-lock.json         설치할 패키지의 정확한 버전과 구성
├─ .gitignore                Git의 추적 대상에서 제외할 경로
├─ eslint.config.mjs         코드에서 잘못된 사용법을 찾는 규칙
├─ .prettierrc.json          코드 모양을 통일하는 규칙
├─ .prettierignore           서식 검사를 건너뛸 경로
├─ vitest.config.ts          함수와 서버 동작을 검사하는 설정
└─ playwright.config.ts      브라우저로 사용자 동작을 검사하는 설정
```

#### 최상위 폴더

| 폴더 | 맡은 일 | 언제 열어 볼까? |
| --- | --- | --- |
| [`frontend/`](./frontend) | Next.js와 React로 페이지를 구성한다. 검색어와 지원서처럼 사용자가 입력한 값을 서버에 보내고 결과를 화면에 표시한다. | 버튼의 위치나 문구가 궁금하면 [화면 주소](#가입과-탐색-주소)에서 해당 페이지를 찾고, 그 페이지가 불러오는 컴포넌트를 연다. |
| [`backend/`](./backend) | Express가 요청을 받아 권한과 업무 조건을 확인한다. Prisma로 PostgreSQL에 자료를 저장하고 Socket.IO로 새 알림을 보낸다. | 지원이 거절된 이유나 계약 금액의 저장 위치가 궁금하면 [업무별 API](#백엔드-파일-안내)와 [DB 모델](#db-구조와-모델)을 함께 본다. |
| `.git/` | Git이 이 프로젝트의 변경 이력, 작업 갈래인 브랜치, 다음 커밋에 담을 파일 정보와 저장소 설정을 관리한다. | 변경 사항은 VS Code의 **소스 제어** 화면이나 `git status`로 확인한다. `git log --oneline`으로 저장한 버전을 보고 `git show 커밋번호`로 수정한 내용을 비교한다. 내부 파일을 직접 지우면 로컬 이력을 잃을 수 있다. |
| [`.github/`](./.github) | GitHub가 [저장소 루트의 워크플로 폴더](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#about-yaml-syntax-for-workflows)에서 자동 검사 절차를 읽는다. [`workflows/verify.yml`](./.github/workflows/verify.yml)은 코드 변경을 제안하는 풀 리퀘스트가 올라오거나 `main` 브랜치에 변경이 반영될 때 검사를 실행하도록 설정한다. 빌드한 앱에서 일반 브라우저 검사와 마켓 전용 검사를 차례로 실행한다. | GitHub 검사 실패 시 API 명세 비교, 코드·타입 검사, 테스트, 빌드 중 어느 단계에서 멈췄는지 찾는다. 현재 절차에 AWS 배포는 포함되지 않는다. |
| [`.husky/`](./.husky) | Git이 특정 작업 직전에 실행하는 명령을 **훅**이라고 한다. [`pre-commit`](./.husky/pre-commit)은 [`lint-staged` 규칙](./package.json)에 따라 커밋할 파일 중 TypeScript와 `.mjs`에 ESLint 자동 수정과 Prettier를, JSON과 CSS에 Prettier를 적용한다. | `npm ci`는 훅을 자동으로 설정하지 않는다. 기존에 연결한 훅은 유지된다. 현재 저장소의 연결 경로는 `git config --local --get core.hooksPath`로 확인한다. |
| [`.vscode/`](./.vscode) | [`settings.json`](./.vscode/settings.json)의 `files.exclude`가 세 공통 설정 폴더와 설치·빌드 결과, 자동 생성 파일 등을 VS Code 탐색기에서 숨긴다. | VS Code에서 [폴더별 설정](https://code.visualstudio.com/docs/configure/settings#_workspace-settings)으로 적용된다. `project3` 전체를 열었을 때와 `frontend`만 열었을 때 보이는 항목이 다를 수 있다. |
| `.local/` | 비공개 설정이나 이전 설치의 계정 안내가 있는 경우에만 보인다. | 로컬 로그인 설정이나 계정 안내의 위치는 [데이터가 저장되는 곳](#데이터가-저장되는-곳)에서 찾는다. 이 폴더의 내용은 공유하지 않는다. PostgreSQL 데이터 파일은 프로젝트 밖에 있다. |
| `node_modules/` | npm이 설치한 라이브러리와 실행 도구를 담는다. 두 앱이 함께 쓰는 패키지가 많아 루트에 모이며, 앱 안에도 같은 이름의 폴더가 생길 수 있다. | 패키지가 왜 필요한지는 아래의 `package.json`과 라이브러리 추천 문서에서 찾는다. 이 폴더에 직접 한 수정은 재설치할 때 사라질 수 있다. |

#### 최상위 파일

**프로젝트를 이해할 때 읽는 문서 5개**

| 파일 | 무엇을 설명하나? | 이런 질문이 있을 때 읽는다 |
| --- | --- | --- |
| [`README.md`](./README.md) | 설치·실행과 [검사 방법](#검증하기), 두 앱의 [폴더 구조](#두-앱의-내부-구조), [파일별 역할](#파일별-역할-색인)을 실제 코드와 연결한다. | “내 PC에서 어떻게 실행하고, 공고 화면은 어디에서 열까?” |
| [`AGENTS.md`](./AGENTS.md) | 이 프로젝트에서 AI 코딩 도우미가 따를 지침이다. [폴더 이름](./AGENTS.md#폴더-명명-규칙), [코드 가독성](./AGENTS.md#코드-가독성-기준), 한글 주석, 문서 갱신, 로컬 커밋, 검사와 운영 데이터 보호 기준을 담는다. | “기능을 수정할 때 어떤 규칙을 지키고 무엇까지 확인해야 할까?” |
| [`구현계획서.md`](./구현계획서.md) | 1인 개발과 기술 스택 대체 인정 기준, 구현 단계, [기능별 목표 구조](./구현계획서.md#기능별-목표-구조)와 [필수 수용 기준](./구현계획서.md#필수-수용-기준-14개)을 정리한다. [문의](./구현계획서.md#계약-전-문의와-메시지함), [알림과 읽음](./구현계획서.md#6-socketio-실시간-알림), [직접 의뢰](./구현계획서.md#직접-의뢰의-발송과-응답), [계약서](./구현계획서.md#계약서와-납품-이력), [결제와 환불](./구현계획서.md#결제-webhook과-토스-샌드박스-환불), [관리자 통계와 신고·회원 관리](./구현계획서.md#수익지출과-관리자-기능)의 처리 기준은 관련 코드와 테스트로 확인한다. | “지원자가 생긴 뒤에는 어떤 공고 조건을 바꿀 수 있어야 할까?” |
| [`산출물-구현계획서.md`](./산출물-구현계획서.md) | 운영 앱을 배포한 뒤 추가한 테스트와 문서를 정리한다. 공개 GitHub 링크, PDF 버전과 글꼴 기준, 개인 작업 기록과 발표 시연 준비 순서를 설명한다. | “발표 전날까지 Notion과 LMS에 각각 무엇을 제출해야 할까?” |
| [`라이브러리-추천.md`](./라이브러리-추천.md) | [상태별 담당 도구](./라이브러리-추천.md#상태별-담당-도구)와 [검사별 테스트 도구](./라이브러리-추천.md#검사별-테스트-도구)에서 각 도구를 선택한 이유와 적용 범위를 설명한다. | “로그인에 Better Auth를 쓰고 실시간 알림에 Socket.IO를 쓰는 이유는 무엇일까?” |

**설치와 실행을 관리하는 파일 2개**

| 파일 | 역할과 읽는 방법 |
| --- | --- |
| [`package.json`](./package.json) | `workspaces`는 npm이 함께 관리할 두 앱을, `scripts`는 명령 이름과 실제 실행할 작업을 담는다. `engines`에서 Node.js 버전 범위를, `devDependencies`에서 공통 도구와 루트 ESLint 설정이 불러오는 `eslint-config-next`를 찾는다. 앱별 라이브러리는 [웹](./frontend/package.json)과 [서버](./backend/package.json)에도 따로 적혀 있다. |
| [`package-lock.json`](./package-lock.json) | npm이 두 앱의 패키지와 그 패키지가 다시 사용하는 라이브러리의 정확한 버전을 기록한다. 서버와 웹의 브라우저 검사가 함께 쓰는 `pg`처럼 여러 곳에서 선언한 패키지의 실제 설치 버전도 여기서 확인한다. 다른 PC에서 `npm ci`를 실행하면 이 구성을 기준으로 설치한다. 버전 범위는 `package.json`에서 확인하고, 잠금 파일은 npm이 갱신하도록 둔다. |

**Git과 코드 작성 규칙을 정하는 파일 4개**

| 파일 | 역할과 실제 적용 예시 |
| --- | --- |
| [`.gitignore`](./.gitignore) | Git이 새 파일을 추적할 때 제외할 경로를 정한다. `.env`와 `.env.local`, 이름이 붙은 `*.env` 파일, `.local/`과 빌드 결과를 제외한다. 두 앱의 `.env.example`은 공유한다. 이미 추적 중인 파일의 이력을 지우는 기능은 없다. |
| [`eslint.config.mjs`](./eslint.config.mjs) | `npm run lint`가 검사할 코드 규칙을 정한다. 사용하지 않는 변수, 잘못된 가져오기 순서, 겹쳐 쓴 삼항 연산자 등을 찾는다. Next.js 규칙은 웹 소스에만 적용하고 검사 결과와 빌드 폴더는 건너뛴다. Express 요청 타입을 확장하는 선언은 인증 미들웨어에서만 허용한다. |
| [`.prettierrc.json`](./.prettierrc.json) | Prettier가 따옴표, 줄 나눔, 마지막 쉼표 등을 정리하는 기준이다. 현재 작은따옴표를 선호하고 한 줄의 목표 너비는 105자다. Tailwind CSS 4의 [웹 테마](./frontend/src/app/globals.css)를 읽어 `text-primary` 같은 사용자 정의 색상을 포함한 클래스 순서를 정리한다. `cn`과 `cva` 호출에도 같은 순서를 쓴다. |
| [`.prettierignore`](./.prettierignore) | Prettier가 서식을 검사하거나 바꿀 때 건너뛸 파일을 정한다. Markdown 문서, 잠금 파일, 자동 생성 코드, 정적 출력 폴더 `out/`과 검사 결과 등을 건너뛴다. |

**자동 테스트를 설정하는 파일 2개**

| 파일 | 어떤 검사를 담당하나? | 검사 코드가 있는 곳 |
| --- | --- | --- |
| [`vitest.config.ts`](./vitest.config.ts) | `npm test`가 찾을 파일과 제한 시간을 정한다. Vite가 루트 환경 파일을 자동으로 읽지 않게 한다. 통합 검사에는 전용 실행기가 설정을 전달한다. | [서버 검사](./backend/tests)의 `*.test.ts`·`*.test.mjs`와 [웹 소스](./frontend/src)의 `*.test.ts`·`*.test.tsx` |
| [`playwright.config.ts`](./playwright.config.ts) | `npm run test:e2e`로 브라우저에서 입력·클릭·화면 이동을 확인한다. [검사 실행기](./backend/scripts/test-trade.mjs)가 임시 DB를 준비하고, Playwright가 검사용 웹(3101번)과 API(4101번)를 실행한다. 웹 서버에는 DB 접속 정보와 세션 키를 넘기지 않는다. 마켓 계정의 임시 비밀번호는 검사 코드에서만 쓴다. | [일반·마켓 검사와 공통 절차](#브라우저에서-확인하는-동작) |

**파일이 안 보이거나 검사에서 빠졌을 때** 각각의 설정은 서로 다른 도구에 적용된다. 예를 들어 [웹 API 타입](./frontend/src/generated/api.d.ts)은 VS Code 탐색기에서 숨겨지고 Prettier도 건너뛰지만, Git으로 관리할 수 있다. GitHub 검사에서는 이 파일을 다시 생성해 저장소에 올린 내용과 같은지 비교한다.

### 두 앱의 내부 구조

**화면에서 보이는 것**은 [frontend](./frontend), **누가 무엇을 할 수 있는지 판단하고 저장하는 곳**은 [backend](./backend)다. 예를 들어 공고에 표시된 금액에 쉼표를 붙이는 [공통 원화 표시 함수](./frontend/src/utils/currency.ts)는 웹에서, 그 금액을 바꿀 권한이 있는지 확인하는 코드는 서버에서 찾는다.

```text
project3/
├─ frontend/                     브라우저에 보여 줄 화면과 사용자의 조작
│  ├─ src/
│  │  ├─ app/                    주소마다 어떤 화면을 열지 결정
│  │  │  ├─ projects/            공고 찾기, 등록, 상세, 수정, 지원자 확인
│  │  │  ├─ freelancers/         프리랜서 찾기와 공개 프로필
│  │  │  ├─ clients/             의뢰인 공개 프로필
│  │  │  ├─ sign-in/ · sign-up/ · onboarding/   로그인, 가입, 첫 활동
│  │  │  ├─ me/                  내 프로필, 공고, 지원, 수익과 지출 등
│  │  │  ├─ notifications/ · invitations/       알림과 직접 의뢰 내역·응답
│  │  │  ├─ messages/            내 메시지함과 문의별 대화 화면
│  │  │  ├─ contracts/ · payments/              거래 상세와 결제 결과
│  │  │  ├─ guide/ · samples/    이용 안내와 포트폴리오 예시
│  │  │  └─ admin/               회원, 신고, 거래 관리
│  │  ├─ components/             common(공통 요소), layout(배치), ui(기본 버튼)
│  │  ├─ features/               기능별 화면, 입력 규칙, 서버 요청
│  │  ├─ constants/ · utils/     공통 값과 작은 변환 함수
│  │  ├─ lib/ · stores/          통신·인증 설정과 여러 화면이 공유하는 상태
│  │  └─ generated/              서버 API 명세에서 만든 타입
│  ├─ public/                    이미지 등 주소로 불러오는 파일
│  ├─ e2e/                       브라우저로 사용자 동작을 재현하는 일반 검사
│  │  ├─ helpers/               회원·공고 준비, 화면 조작과 결과 확인에 쓰는 공통 함수
│  │  └─ market/                예시 회원과 공고가 필요한 마켓 전용 검사
│  └─ docs/market-demo/          마켓 시연 안내와 이전 검증 기록
└─ backend/                      요청 접수, 업무 판단, 데이터 저장과 알림
   ├─ src/
   │  ├─ server.ts · app.ts      서버 시작·종료와 요청 출처·본문·경로 처리
   │  ├─ codex-worker.ts         비공개 견적 실행기의 소켓 확인과 종료 처리
   │  ├─ config/ · lib/          웹·DB 주소 확인, 로그인과 DB 연결
   │  ├─ middleware/             요청자, 권한, 입력 검사와 공통 오류 처리
   │  ├─ modules/                기능별 API와 업무 규칙
   │  ├─ realtime/               Socket.IO 연결, 알림과 채팅 변경 전송
   │  ├─ integrations/           ai(견적), toss(결제), s3(파일 보관)
   │  ├─ openapi/                요청과 응답의 명세 원본
   │  └─ generated/prisma/       모델에서 자동 생성하는 DB 접근 코드
   ├─ prisma/
   │  ├─ schema.prisma           Prisma Client 생성 방법과 DB 종류
   │  ├─ schema/                 현재 데이터의 항목과 관계
   │  └─ migrations/             DB 구조와 접근 정책을 바꾼 순서
   ├─ tests/                     설정, 서버 시작과 종료, API, 임시 DB와 외부 연동 검사
   └─ docs/ · scripts/           기술 문서·검증 기록과 공통 실행 도구
```

한 줄의 `·`는 같은 위치에 있는 여러 파일이나 폴더를 구분한다. 예를 들어 `sign-in/`과 `sign-up/`은 모두 `app/` 바로 아래에 있다. 더 깊은 경로는 [주소별 페이지](#가입과-탐색-주소)와 [파일별 역할 색인](#파일별-역할-색인)에서 파일명과 함께 볼 수 있다.

### 새 폴더 이름 정하기

폴더 이름은 **업무 → 역할** 순서로 읽는다. 예를 들어 `frontend/src/features/projects/hooks`에는 공고 화면에서 쓰는 React 훅이 모여 있다. 서버에서 같은 공고의 등록 조건을 찾을 때는 `backend/src/modules/projects`를 연다.

1. 아래 [기능별 폴더 표](#같은-기능을-양쪽에서-찾는-법)에서 같은 업무를 찾는다. 이미 담당하는 폴더가 있으면 그 안에 파일을 추가한다.
2. 별도 폴더가 필요하면 [공통 규칙](./AGENTS.md#폴더-명명-규칙)에 따라 짧은 영어 이름을 고른다. 여러 단어는 소문자와 하이픈으로 잇는다. 예를 들어 계약서 양식을 두 앱에서 독립 기능으로 만든다면 양쪽 모두 `contract-templates`를 쓴다. 계약 안에서만 쓰면 `contracts/templates`로 충분하다.
3. 새 이름을 정한 뒤 상위 폴더까지 읽어 본다. `projects/project-components`는 `projects/components`로 줄이고, `payments/misc`가 수익·지출 내역을 맡는다면 `payments/ledger`로 구체화한다.

| 만들거나 수정할 부분 | 찾아갈 위치 | 이름을 정한 이유 |
| --- | --- | --- |
| 공고 등록·수정 폼 | [`features/projects/manage`](./frontend/src/features/projects/manage) | 공고를 작성하고 게시·마감하는 작업을 한곳에 모은다. |
| 여러 화면의 확인 대화상자 | [`components/common`](./frontend/src/components/common) | 여러 기능이 같은 동작을 공유한다. 공고에서만 쓰는 카드는 [`features/projects/components`](./frontend/src/features/projects/components)에 둔다. |
| 메시지함 | [`app/messages`](./frontend/src/app/messages) → [`features/chat`](./frontend/src/features/chat) → [`modules/chat`](./backend/src/modules/chat) | 첫 폴더는 화면 주소 `/messages`를 정하고 뒤의 두 폴더는 대화 기능을 맡는다. |
| 직접 의뢰 목록 | [`app/invitations`](./frontend/src/app/invitations) → [`features/direct-invitations`](./frontend/src/features/direct-invitations) → [`modules/direct-invitations`](./backend/src/modules/direct-invitations) | 화면 주소는 `/invitations`다. 기능 폴더에는 공고 작성자가 특정 회원에게 직접 보낸 의뢰라는 뜻을 담는다. |
| 개인 거래 상세 | [`app/contracts/orders/[id]`](./frontend/src/app/contracts/orders/%5Bid%5D) → [`features/practice-trades`](./frontend/src/features/practice-trades) → [`modules/practice-trades`](./backend/src/modules/practice-trades) | 회원이 예시 상대와 진행하는 거래다. 서버는 `/api/v1/practice` 아래에서 본인의 기록만 처리한다. |
| 관리자 신고 목록 | [`app/admin/reports`](./frontend/src/app/admin/reports) → [`features/moderation`](./frontend/src/features/moderation) → [`modules/moderation`](./backend/src/modules/moderation) | `/admin/reports`는 관리자가 보는 주소다. 신고 처리와 회원 이용 제한은 `moderation`에서 함께 다룬다. |
| 결제 금액 확인과 토스 요청 | [`modules/payments`](./backend/src/modules/payments) → [`integrations/toss`](./backend/src/integrations/toss) | 결제 규칙은 업무 이름으로, 외부 서비스와의 통신은 연동 대상 이름으로 찾는다. |
| API 명세와 실시간 전송 | [`src/openapi`](./backend/src/openapi) · [`src/realtime`](./backend/src/realtime) | `openapi`는 요청·응답 명세 원본을 모은다. `realtime`은 Socket.IO 연결을 인증하고 알림·대화 변경을 전송한다. 두 폴더 모두 여러 기능이 함께 쓴다. |

**이름을 바꾸기 전에** 주소나 도구에서 쓰는 경로인지 확인한다. 예를 들어 `app/projects/[id]`의 `[id]`는 공고마다 달라지는 값을 받는다. `prisma/migrations` 아래 폴더는 DB에 적용한 변경 이력을 식별한다. 일반 폴더의 표기 규칙을 맞추기 위해 이런 이름을 바꾸지 않는다.

### 같은 기능을 양쪽에서 찾는 법

웹은 `frontend/src/features/`, 서버는 `backend/src/modules/` 아래에서 같은 기능명을 찾는다. 웹의 `auth`는 서버의 인증 설정과 미들웨어로 이어진다. 서버의 `bookmarks`와 연결되는 화면은 웹의 `projects` 안에 있다. 이처럼 한쪽에만 기능 폴더가 있어도 반대쪽에 빈 폴더를 만들 필요는 없다.

| 관심 있는 기능 | 화면에서 시작 | 서버에서 이어 읽기 |
| --- | --- | --- |
| 가입·로그인과 세션 | [auth](./frontend/src/features/auth) | [lib/auth.ts](./backend/src/lib/auth.ts) · [인증 검사](./backend/src/middleware/auth.middleware.ts) |
| 회원 프로필·포트폴리오·프리랜서 검색 | [profile](./frontend/src/features/profile) | [profile](./backend/src/modules/profile) |
| 프로젝트 공고 검색·등록·예약·마감 | [projects](./frontend/src/features/projects) | [projects](./backend/src/modules/projects) |
| 관심 공고와 맞춤 추천 | [projects 안의 SavedProjects](./frontend/src/features/projects/components/SavedProjects.tsx) | [bookmarks](./backend/src/modules/bookmarks) |
| AI 단가 분석·견적 비교·예산 반영 | [estimates](./frontend/src/features/estimates) | [estimates](./backend/src/modules/estimates) · [AI 연동](./backend/src/integrations/ai) |
| 공고 지원과 지원자 선택 | [applications](./frontend/src/features/applications) | [applications](./backend/src/modules/applications) |
| 직접 의뢰와 답변 | [direct-invitations](./frontend/src/features/direct-invitations) | [direct-invitations](./backend/src/modules/direct-invitations) |
| 알림 목록과 읽음 처리 | [notifications](./frontend/src/features/notifications) | [notifications](./backend/src/modules/notifications) · [realtime](./backend/src/realtime) |
| 계약 전 문의와 계약 대화 | [메시지함](./frontend/src/app/messages) · [chat](./frontend/src/features/chat) | [chat](./backend/src/modules/chat) · [realtime](./backend/src/realtime) |
| 협상·서명·납품·정산 | [contracts](./frontend/src/features/contracts) | [contracts](./backend/src/modules/contracts) |
| 결제·환불 | [payments](./frontend/src/features/payments) | [payments](./backend/src/modules/payments) |
| 계약 완료 후 상대방에게 남기는 후기 | [contract-reviews](./frontend/src/features/contract-reviews) | [contract-reviews](./backend/src/modules/contract-reviews) |
| 예시 상대와 혼자 진행하는 개인 거래 | [practice-trades](./frontend/src/features/practice-trades) | [practice-trades](./backend/src/modules/practice-trades) |
| 내 지출·수익과 관리자 정산 | [payments/ledger](./frontend/src/features/payments/ledger) · [개인 거래 목록](./frontend/src/features/practice-trades/PracticeList.tsx) | [payments/ledger.route.ts](./backend/src/modules/payments/ledger.route.ts) · [practice-trades](./backend/src/modules/practice-trades) |
| [관리자 통계와 직전 기간 비교](#내-거래-내역과-관리자-통계) | [admin-metrics](./frontend/src/features/admin-metrics) | [admin-metrics](./backend/src/modules/admin-metrics) |
| [신고 처리와 회원 이용 제한](#신고-처리와-회원-이용-제한) | [moderation](./frontend/src/features/moderation) | [moderation](./backend/src/modules/moderation) |

### 파일 이름 읽는 법

VS Code에서 `Ctrl+P`로 파일을 열고, 함수 이름에 커서를 놓은 뒤 `F12`로 정의를 따라간다. `Alt+←`로 돌아올 수 있다. 같은 이름이 여러 개라면 `projects/[id]/page.tsx`처럼 상위 폴더까지 입력한다. `Ctrl+Shift+F`로 버튼 문구나 오류 코드도 찾을 수 있다.

| 이름 또는 표기 | 읽을 때 확인할 것 |
| --- | --- |
| `.ts`와 `.tsx` | 둘 다 TypeScript다. React 화면을 태그 모양으로 작성하는 JSX 문법은 `.tsx`에서 볼 수 있다. |
| `page.tsx`, `layout.tsx` | 페이지는 해당 주소의 시작점이다. 레이아웃은 여러 페이지를 감싸는 공통 틀이다. |
| `[id]`와 `:id` | `/projects/abc`를 열면 Next.js의 `projects/[id]`에서 `id`는 `abc`다. 서버 경로 `/projects/:id`도 같은 방식으로 번호를 받는다. |
| `components/`, `hooks/`, `manage/` | 컴포넌트는 화면의 한 부분이다. `use`로 시작하는 훅은 화면에서 반복되는 상태 관리나 조회를 묶는다. 공고를 편집하는 화면과 저장 함수는 `projects/manage/`에 있다. |
| `*.api.ts`, `*.types.ts` | 웹에서 서버로 보내는 요청과 화면이 기대하는 자료형을 각각 확인한다. |
| `*.route.ts`, `*.controller.ts` | 라우터가 요청 방식과 주소를 함수에 연결한다. 컨트롤러는 요청에서 값을 꺼내 처리 결과를 응답한다. 작은 모듈은 라우터에 두 역할이 함께 있다. |
| `*.service.ts`, `*.query.ts` | 서비스는 허용되는 동작과 저장 순서를 정한다. 별도 조회 파일이 있으면 검색 조건과 응답 항목은 그곳에서 찾는다. |
| `*.schema.ts`와 `*.prisma` | Zod로 입력값의 형식과 허용 범위를 확인하는 곳과 PostgreSQL에 저장할 항목·관계를 정의하는 곳이다. 웹과 서버가 각각 입력을 검사한다. |
| `*.test.ts`, `*.spec.ts` | 검사를 준비하는 값, 실행하는 함수, `expect`로 확인하는 결과 순으로 읽는다. 웹 기능 폴더 안에도 작은 단위 검사가 있다. |

웹의 `@/`는 [웹 TypeScript 설정](./frontend/tsconfig.json)에 따라 `frontend/src/`를 가리킨다. 서버 소스에서 `./project.service.js`를 가져오면 같은 위치의 `project.service.ts`를 열면 된다. [서버 설정](./backend/tsconfig.json)은 컴파일 후 Node.js가 읽을 확장자를 가져오기 경로에 사용한다.

### 자동으로 만들어지거나 숨겨지는 파일

[탐색기에서 숨기는 설정](./.vscode/settings.json)과 [Git으로 공유할 때 제외하는 설정](./.gitignore)은 따로 적용된다. 아래에서 생성물은 설치나 빌드 전에는 없을 수도 있다.

| 경로 | 직접 읽을 원본 |
| --- | --- |
| `node_modules/` | 설치된 라이브러리다. [루트 패키지 설정](./package.json)과 [잠금 파일](./package-lock.json)에서 구성과 버전을 확인한다. |
| `frontend/.next/`, `frontend/.next-e2e/`, `frontend/next-env.d.ts` | Next.js의 개발·빌드·검사 결과와 타입 선언이다. [화면 소스](./frontend/src/app)와 [`next.config.ts`](./frontend/next.config.ts)에서 시작한다. |
| `backend/dist/`, `backend/src/generated/prisma/` | 컴파일한 서버와 Prisma가 만든 DB 접근 코드다. [서버 소스](./backend/src)와 [모델](./backend/prisma/schema)을 읽는다. |
| [`openapi.json`](./backend/docs/openapi.json), [`api.d.ts`](./frontend/src/generated/api.d.ts) | API 경로와 타입을 자동 생성한 결과다. [서버 명세 원본](./backend/src/openapi)을 먼저 확인한다. |
| `.local/`, 각 앱의 `.env` | PC별 설정과 계정 정보가 있을 수 있다. 변수의 용도는 [웹 예시](./frontend/.env.example)와 [서버 예시](./backend/.env.example)에서 확인한다. |
| `coverage/`, `test-results/`, `playwright-report/` | 검사 후 생길 수 있는 결과물이다. [웹 검사](./frontend/e2e)와 [서버 검사](./backend/tests)에서 원래 시나리오를 읽는다. |

**Prisma 파일이 많이 보인다면** `backend/src/generated/prisma/` 안에서 `client.ts`는 서버의 DB 접근 시작점이고, `browser.ts`는 브라우저에서도 쓸 수 있는 타입과 값을 제공한다. `models.ts`는 `models/`의 모델별 타입을 한데 모은다. `enums.ts`는 상태처럼 정해진 값, `commonInputTypes.ts`는 여러 조회에서 쓰는 입력 형식을 담는다. `internal/`은 Prisma가 내부에서 쓰는 구현이다. 예를 들어 공고에 어떤 항목이 있는지 알고 싶다면 생성된 `models/Project.ts`보다 [공고 모델 원본](./backend/prisma/schema/project.prisma)의 `model Project`를 먼저 읽는다.

## 코드를 읽는 순서

처음에는 **공고 조회 → 계약 전 문의 → 지원서 저장 → 계약과 결제** 순서로 읽는 것을 권한다. 조회에서는 정보가 오가는 방향을, 문의에서는 두 사람의 화면이 연결되는 과정을, 지원에서는 권한과 저장 순서를, 계약에서는 여러 번의 요청에 걸쳐 상태가 바뀌는 과정을 익힐 수 있다.

### 최상위에서 두 앱으로 이어지는 순서

**명령 하나로 웹과 서버가 함께 켜지는 이유**를 알아보려면 아래 순서로 파일을 열어 보자. 모든 `npm run` 명령의 시작 위치는 `project3` 최상위다.

1. [루트 `package.json`](./package.json)에서 `workspaces`를 찾는다. 여기에 등록된 `frontend`와 `backend`가 각각 하나의 앱이다. 처음 설치할 때는 `scripts`의 `setup`에서 [초기 설정](./backend/scripts/setup.mjs)으로, 평소 실행할 때는 `predev`와 `dev`로 이어진다.
2. `npm run dev`를 요청하면 npm이 먼저 `predev`를 실행한다. 이어지는 `db:start`는 [`postgres.mjs`](./backend/scripts/postgres.mjs)를 통해 `backend/.env`의 로컬 마켓 주소와 두 계정을 확인하고 PostgreSQL을 준비한다. API를 직접 실행할 때도 [`env.ts`](./backend/src/config/env.ts)가 앱 연결에 마켓 소유자 계정을 쓰는 것을 막는다.
3. 이어서 `dev`의 `concurrently`가 웹과 서버 명령을 동시에 실행한다. `-w frontend`는 웹의 `package.json`에서, `-w backend`는 서버의 `package.json`에서 같은 이름의 `dev` 명령을 찾으라는 뜻이다.
4. **웹 쪽**은 [웹 실행 설정](./frontend/package.json) → [API 주소와 빌드 모드 확인](./frontend/next.config.ts) → [공통 레이아웃](./frontend/src/app/layout.tsx) → [첫 페이지](./frontend/src/app/page.tsx) 순으로 읽는다. Next.js가 3000번에서 보여 주는 첫 화면에 공고 목록이 어떻게 들어오는지 볼 수 있다.
5. **서버 쪽**은 [서버 실행 설정](./backend/package.json) → [`server.ts`](./backend/src/server.ts) 순으로 읽는다. [`app.ts`](./backend/src/app.ts)가 구성한 API와 [`socket.ts`](./backend/src/realtime/socket.ts)가 담당하는 실시간 통신이 4000번 포트를 함께 쓴다.
6. `startServer`는 DB 점검이 끝나고 포트가 실제로 열린 뒤에만 [`startDeadlineJob`](./backend/src/modules/projects/project.close.ts)을 호출한다. 다른 서버가 해당 포트를 쓰고 있다면 새 서버는 공고를 바꾸지 않고 종료한다. `Ctrl+C` 등으로 서버를 종료하면 새 요청과 예약을 막고 처리 중인 요청과 공고 작업을 마친 뒤 DB 연결을 닫는다.

이제 화면에서 검색 버튼을 눌렀다고 생각하고, 웹이 보낸 검색어를 서버가 어디에서 받는지 따라가 보자.

### 프로젝트 검색 결과가 카드로 보이기까지

**검색창에 ‘예약’을 입력하면 어떤 공고가 카드로 표시될까?**

아래 파일을 순서대로 열고 검색어가 어디로 넘어가는지 확인한다.

| 순서 | 열어 볼 파일 | 눈여겨볼 부분 |
| --- | --- | --- |
| 1. 주소 찾기 | [`app/projects/page.tsx`](./frontend/src/app/projects/page.tsx) → [`app/page.tsx`](./frontend/src/app/page.tsx) | `/projects`와 `/`가 같은 `ExploreProjects` 화면을 쓴다. 한쪽 파일이 짧은 이유다. |
| 2. 검색어 받기 | [`ExploreProjects.tsx`](./frontend/src/features/projects/components/ExploreProjects.tsx) → [`ProjectHero.tsx`](./frontend/src/features/projects/components/ProjectHero.tsx) · [`ProjectFilter.tsx`](./frontend/src/features/projects/components/ProjectFilter.tsx) | 검색창과 필터가 `update`를 호출한다. 조건이 바뀌면 페이지를 1로 돌려놓는다. |
| 3. 서버에 묻기 | [`useProjects.ts`](./frontend/src/features/projects/hooks/useProjects.ts) → [`api.ts`](./frontend/src/lib/api.ts) | `nuqs`가 검색 조건을 주소에 남긴다. `search`와 페이지 번호 등으로 조회하고, TanStack Query가 조건별 결과를 기억한다. 기본 상태는 모집 중(`OPEN`), 한 페이지는 10건이다. |
| 4. 서버에서 길 찾기 | [`app.ts`](./backend/src/app.ts) → [`project.route.ts`](./backend/src/modules/projects/project.route.ts) → [`project.controller.ts`](./backend/src/modules/projects/project.controller.ts) | `/api/v1`에 연결된 `marketRouter`에서 `GET /projects`를 찾는다. `listProjects`가 검색 조건을 읽는다. |
| 5. DB에서 고르기 | [`project.schema.ts`](./backend/src/modules/projects/project.schema.ts) → [`project.query.ts`](./backend/src/modules/projects/project.query.ts) → [`project.prisma`](./backend/prisma/schema/project.prisma) | `getProjects`는 제목·설명·기술에서 검색어를 찾고 분야는 이름 전체를 비교한다. 목록·전체 건수·지원자 수는 같은 시점의 자료를 쓴다. `skip`은 건너뛸 수, `take`는 가져올 수다. |
| 6. 목록 그리기 | [`ExploreProjects.tsx`](./frontend/src/features/projects/components/ExploreProjects.tsx) → [`ProjectList.tsx`](./frontend/src/features/projects/components/ProjectList.tsx) → [`ProjectCard.tsx`](./frontend/src/features/projects/components/ProjectCard.tsx) | 응답의 `items` 배열을 목록에 넘긴다. 카드에는 예산과 지원자 수, 모집 중이면 마감까지 남은 일수가 보인다. [북마크 버튼](./frontend/src/features/projects/components/BookmarkButton.tsx)은 로그인 확인에 실패하면 재시도를 안내하고 비회원이면 현재 검색 주소를 기억한 채 로그인 화면을 연다. |

검색 요청에서 일부 조건만 적으면 `GET /api/v1/projects?search=예약&page=1&pageSize=10`이다. `?` 뒤의 값은 검색 조건이다. **두 번째 페이지**라면 `skip = (2 - 1) × 10`이므로 앞의 10건을 건너뛰고 최대 10건을 가져온다.

분야가 `API_100%`라면 밑줄과 퍼센트도 이름의 일부다. `APIs1000`은 검색 결과에 포함되지 않는다. 공유 주소에서 최소·최대 예산이 공백이면 제한을 두지 않는다. 반면 `maxBudget=0`은 0원 이하만 찾으므로 예산이 1원 이상인 공개 공고는 나오지 않는다.

**경로를 찾는 요령** — [`api.ts`](./frontend/src/lib/api.ts)의 `apiClient.GET`에는 `/api/v1/projects`처럼 전체 API 경로를 넘긴다. `api<T>`는 `/projects`를 받으면 앞에 `/api/v1`을 붙인다. 같은 경로를 두 방식으로 검색해 보면 서버와 웹의 호출 지점을 모두 찾을 수 있다.

### 로그인한 회원을 확인하는 과정

1. [가입 페이지](./frontend/src/app/sign-up/page.tsx)와 [로그인 페이지](./frontend/src/app/sign-in/page.tsx)에서 [`AuthForm.tsx`](./frontend/src/features/auth/AuthForm.tsx) 파일을 찾는다. 이메일과 Google 버튼이 [Better Auth 클라이언트](./frontend/src/lib/auth-client.ts)로 어떤 요청을 보내는지 확인한다. Google 인증은 성공할 때와 취소할 때의 [복귀 주소](./backend/docs/api.md#1-로그인과-온보딩)를 따로 보낸다.
2. [`app.ts`](./backend/src/app.ts)에서 `/api/auth/*`를 찾는다. Better Auth가 인증 요청 본문을 직접 읽도록 일반 업무 요청의 JSON 처리보다 먼저 연결한다. `/api/v1`에서 데이터를 바꾸는 요청은 [출처 검사](./backend/docs/api.md#요청과-응답-규칙)를 먼저 통과해야 본문을 읽는다. [`auth.ts`](./backend/src/lib/auth.ts)에서 세션과 로그인 방식을, [`auth.prisma`](./backend/prisma/schema/auth.prisma)에서 회원과 세션의 연결을 본다.
3. 로그인 후 [`useMe.ts`](./frontend/src/features/auth/useMe.ts)에서 `GET /api/v1/me`로 현재 회원을 조회한다. [`auth.middleware.ts`](./backend/src/middleware/auth.middleware.ts)에서 세션으로 확인한 회원을 `req.user`에 담는다. [`profile.route.ts`](./backend/src/modules/profile/profile.route.ts)에서 내 프로필과 공개 프로필의 경로를 비교한다.
4. [`Onboarding.tsx`](./frontend/src/features/auth/Onboarding.tsx)는 이미 프로필이 있는 회원의 첫 활동 선택을 건너뛴다. [`redirect.ts`](./frontend/src/features/auth/redirect.ts)는 로그인 전 보던 안전한 내부 주소(`next`)가 있으면 그곳으로 돌아갈 수 있게 한다. 돌아갈 주소가 없으면 의뢰인으로 시작한 회원은 `/me/projects`, 프리랜서로 시작한 회원은 `/projects`로 이동한다.

### 활동별로 필요한 프로필

한 계정으로 공고를 올리고 다른 사람의 공고에 지원할 수 있다. 처음 선택한 활동은 시작 화면에 영향을 준다. 회원 간 거래에서 필요한 정보는 [`requireCompleteProfile`](./backend/src/modules/profile/profile.requirements.ts)이 **지금 하려는 일**에 따라 확인한다.

| 지금 하려는 일 | [내 프로필](http://localhost:3000/me/profile)에서 확인할 항목 | 서버에서 확인하는 곳 |
| --- | --- | --- |
| 공고 게시 또는 직접 의뢰 보내기 | 소개, 회사명, 사업 분야 | [공고 게시](./backend/src/modules/projects/project.service.ts) · [의뢰 발송](./backend/src/modules/direct-invitations/invitation.service.ts) |
| 공고 지원 또는 직접 의뢰 수락 | 소개, 활동 분야, 보유 기술, 경력 연수(0년 가능), 시간당 단가, 포트폴리오 1개 이상 | [지원서 제출](./backend/src/modules/applications/application.service.ts) · [의뢰 수락](./backend/src/modules/direct-invitations/invitation.service.ts) |

**사진과 작업물 등록**은 첫 활동을 등록한 본인이 할 수 있다. [프로필 경로](./backend/src/modules/profile/profile.route.ts)가 등록 자격을 먼저 확인하고 [파일 검사](./backend/src/modules/profile/portfolio.file.ts)가 크기·종류와 이미지 본문까지 읽을 수 있는지 검사한다. 사진·포트폴리오·채팅에 손상된 이미지를 첨부하면 저장 전에 거절한다.

**프리랜서 찾기**에는 프리랜서로 시작한 회원과, 다른 활동으로 시작했어도 분야와 기술을 모두 등록한 회원이 검색 대상이 된다. 목록에 보여도 실제 지원 시에는 위 항목을 더 채워야 할 수 있다. [검색 화면](./frontend/src/features/profile/components/FreelancerSearch.tsx) → [검색 조건](./frontend/src/features/profile/hooks/useFreelancers.ts) → [조회 요청](./frontend/src/features/profile/profile.api.ts) → [서버 조회](./backend/src/modules/profile/freelancer.query.ts) 순으로 읽는다.

- 검색어는 이름·소개·경력·기술에 일부만 들어 있어도 일치한다. 기술 필터는 대소문자를 구분하지 않고 기술명 전체를 비교한다.
- 검색어·기술·페이지는 주소에 유지한다. 한 페이지에 프리랜서는 최대 12명, 공고는 최대 10건을 표시한다.

### 공고 작성과 견적 반영

- **입력** — [새 공고](./frontend/src/app/projects/new/page.tsx)와 [수정 페이지](./frontend/src/app/projects/%5Bid%5D/edit/page.tsx) → [`ProjectEditor.tsx`](./frontend/src/features/projects/manage/ProjectEditor.tsx) → [`ProjectForm.tsx`](./frontend/src/features/projects/manage/ProjectForm.tsx) → [`ProjectInputs.tsx`](./frontend/src/features/projects/manage/ProjectInputs.tsx) 순으로 연다. 화면의 세 단계가 어디서 바뀌는지는 [`useProjectForm.ts`](./frontend/src/features/projects/manage/useProjectForm.ts)에서, 올바른 금액과 날짜의 조건은 [`project.schema.ts`](./frontend/src/features/projects/manage/project.schema.ts)에서 찾는다.
- **저장** — [`project.api.ts`](./frontend/src/features/projects/manage/project.api.ts)의 `createProject` 또는 `updateProject` → [`project.route.ts`](./backend/src/modules/projects/project.route.ts) → [`project.service.ts`](./backend/src/modules/projects/project.service.ts) 순서다. 새 초안을 만드는 요청과 기존 초안을 바꾸는 요청을 구분한다.
- **게시와 마감** — [`project.schedule.ts`](./backend/src/modules/projects/project.schedule.ts)가 DB 시각을 기준으로 모집 여부를 판단한다. [`project.close.ts`](./backend/src/modules/projects/project.close.ts)는 서버 포트가 열린 직후와 이후 매분 예약 게시나 마감이 필요한 공고를 한 번에 최대 100건씩 확인한다. 앞선 조회가 끝나지 않았으면 이번 주기는 건너뛰고, 실패한 조회는 다음 주기에 다시 시도한다.
- **수정과 삭제** — 지원 이력이 생기면 예산·마감일을 바꾸거나 공고를 삭제할 수 없다. 삭제가 허용되는 공고도 DB에는 행을 남기고 `deletedAt`에 삭제한 시각을 기록해 목록과 상세에서 제외한다.
- **분석** — [`EstimatePanel.tsx`](./frontend/src/features/estimates/components/EstimatePanel.tsx) → [`estimate.api.ts`](./frontend/src/features/estimates/estimate.api.ts) → [`estimate.route.ts`](./backend/src/modules/estimates/estimate.route.ts) → [`estimate.controller.ts`](./backend/src/modules/estimates/estimate.controller.ts) → [`estimate.service.ts`](./backend/src/modules/estimates/estimate.service.ts) 순으로 읽는다. `previewEstimate`가 [기능과 수량](./backend/src/integrations/ai/estimate.scope.ts)을 제안한다. `createEstimate`는 [확인한 범위](./backend/src/modules/estimates/estimate.rules.ts)를 [분석기](./backend/src/integrations/ai/ai.client.ts)에 보내고 응답의 기능·수량·단위와 합계를 검사한다. 분석 중 초안이 바뀌면 저장하지 않는다.
- **비교** — [`EstimateHistory.tsx`](./frontend/src/features/estimates/components/EstimateHistory.tsx)가 [이력 서비스](./backend/src/modules/estimates/estimate-history.service.ts)의 `listEstimates`로 요약을 10건씩 요청한다. 선택한 견적만 `getEstimate`로 읽고 [`EstimateReport.tsx`](./frontend/src/features/estimates/components/EstimateReport.tsx)에서 항목별 소계와 예산 차이를 보여 준다.
- **반영** — [`applyEstimate`](./backend/src/modules/estimates/estimate.service.ts)는 작성자와 항목별 합계를 검사한다. 초안 버전이 일치할 때만 예산을 바꾸고 버전과 반영 시각을 함께 기록한다. [`handleEstimate`](./frontend/src/features/projects/manage/useProjectForm.ts)가 화면의 금액과 버전을 맞춘다.

### 공고 지원 한 건을 따라 읽는 순서

여기서는 서로 다른 두 회원이 사용하는 일반 공고를 예로 든다. 기존 마켓에 저장된 예시 공고를 보고 있다면 바로 아래 [경로 구분](#지원과-직접-의뢰의-경로-구분)에서 먼저 화면을 고른다.

1. **지원 버튼** — [공고 상세 주소](./frontend/src/app/projects/%5Bid%5D/page.tsx)가 [`ProjectDetail.tsx`](./frontend/src/features/projects/manage/ProjectDetail.tsx)에 공고 번호를 넘긴다. [`ApplicationForm.tsx`](./frontend/src/features/applications/ApplicationForm.tsx)의 `handleApply`가 [입력 규칙](./frontend/src/features/applications/application.schema.ts)을 확인한 뒤 [`application.api.ts`](./frontend/src/features/applications/application.api.ts)의 `createApplication`에 자기소개와 제안 금액·기간을 넘긴다.
2. **요청 검사** — `POST /api/v1/projects/:id/applications`의 `:id`는 공고 번호다. [`project.route.ts`](./backend/src/modules/projects/project.route.ts)에서 연결한 [`application.route.ts`](./backend/src/modules/applications/application.route.ts)에서 `requireAuth` → `requireProfile` → 입력 검사를 읽는다. [`application.controller.ts`](./backend/src/modules/applications/application.controller.ts)의 `applyForProject`가 확인한 회원과 공고 정보를 서비스에 전달한다.
3. **저장 전 판단** — [`application.service.ts`](./backend/src/modules/applications/application.service.ts)의 `submitApplication`은 [`prisma.ts`](./backend/src/lib/prisma.ts)의 `withActor`로 이 작업을 요청한 회원을 DB에 알린다. [`project.lock.ts`](./backend/src/modules/projects/project.lock.ts)의 `lockProject`로 같은 공고의 지원과 마감이 서로 앞질러 처리되지 않게 한다. `ALREADY_APPLIED`를 찾으면 이미 지원한 경우 HTTP 409로 중단하는 위치가 보인다.
4. **함께 저장** — [지원서](./backend/prisma/schema/application.prisma)와 [알림 생성 함수](./backend/src/modules/notifications/notification.service.ts)가 만드는 [알림](./backend/prisma/schema/notification.prisma)을 한 트랜잭션에서 저장한다. 트랜잭션은 함께 성공해야 하는 여러 변경을 한 묶음으로 처리한다. 중간에 실패하면 그 묶음의 변경을 모두 되돌린다.
5. **두 화면 갱신** — 지원자 화면은 성공 후 [내 지원 현황](./frontend/src/app/me/applications/page.tsx)으로 이동한다. 서버는 저장이 확정된 뒤 [`notification.socket.ts`](./backend/src/realtime/notification.socket.ts)의 `emitCreated`로 의뢰인에게 알린다. [`useNotifications.ts`](./frontend/src/features/notifications/useNotifications.ts)의 `useNotificationSocket`이 `notification:created`를 받으면 관련 목록을 다시 조회하도록 표시하고 [`NotificationBell.tsx`](./frontend/src/features/notifications/NotificationBell.tsx)에 새 상태가 반영된다.
6. **한 명 선정** — 의뢰인이 [지원자 관리 화면](./frontend/src/app/projects/%5Bid%5D/applicants/page.tsx)에서 [`ApplicantDecision.tsx`](./frontend/src/features/applications/ApplicantDecision.tsx)의 수락 버튼을 누른다. 이번 `POST /api/v1/applications/:id/accept`의 `:id`는 **지원서 번호**다. [`application.service.ts`](./backend/src/modules/applications/application.service.ts)의 `acceptApplication`에서 선정, 나머지 대기자 거절과 계약 생성을 함께 확인한다.

**직접 확인할 질문** — 이미 지원한 사람이 다시 눌렀을 때 의뢰인에게 알림이 한 번 더 갈까? `submitApplication`에서 `ALREADY_APPLIED`, `notify`, `emitCreated`의 순서를 찾아보자. 중복 지원은 새 알림을 저장하기 전에 중단된다.

### 알림 도착과 읽음 처리

[실시간 연결](./backend/src/realtime/socket.ts)은 로그인 쿠키를 확인하기 시작할 때부터 수신 그룹에 들어가기 직전까지 로그아웃이나 이용 제한으로 해당 세션이 폐기됐는지 확인한다. 한 기기에서 로그아웃해도 같은 회원의 다른 유효한 로그인은 유지한다. 접속 후에는 세션 만료 시각과 30초 중 더 가까운 때에 다시 확인한다.

1. 지원·직접 의뢰·계약 등에서 [`notify`](./backend/src/modules/notifications/notification.service.ts)를 호출한다. 같은 회원에게 두 업무가 동시에 알리면 [DB 함수](./backend/prisma/migrations/202612290002_notification_order/migration.sql)가 먼저 저장 중인 업무가 끝난 다음 새 알림 시각을 정한다. 저장이 확정되면 [소켓](./backend/src/realtime/notification.socket.ts)으로 수신자의 탭에 알림 ID만 보낸다.
2. [헤더와 알림함](./frontend/src/features/notifications/useNotifications.ts)은 같은 회원의 목록과 미확인 수를 공유한다. 서버는 두 값을 같은 시점에 맞춰 돌려준다. 첫 응답을 기다리는 중 새 알림이 오면 [실시간 조회 함수](./frontend/src/lib/realtime-query.ts)가 이전 요청을 취소하고 다시 읽는다. 개별·일괄 읽음 뒤에도 목록을 확인한다. 로그인 만료나 이용 제한으로 조회가 거절되면 해당 목록을 비우고 회원 상태를 다시 확인한다.
3. [알림함](./frontend/src/features/notifications/NotificationInbox.tsx)에서 한 건을 누르면 처음 읽은 시각을 기록하고 [허용된 화면](./frontend/src/features/notifications/notification.utils.ts)으로 이동한다. 직접 의뢰 도착·거절·취소는 의뢰 목록, 수락은 해당 계약으로 이어진다. 후기 알림은 이미 읽었어도 [읽음 응답](./frontend/src/features/notifications/notification.api.ts)의 최신 주소를 따른다. 후기를 받은 역할의 프로필이 닫혀 있다면 본인 계약 상세에서 후기를 본다.
4. **모두 읽음**은 맨 위 알림의 ID를 [서버](./backend/src/modules/notifications/notification.controller.ts)에 보낸다. 이전 페이지까지 읽음 처리하되 그 뒤에 도착한 알림은 남긴다. 같은 회원의 다른 탭도 알림 수를 다시 확인한다. [재접속 검사](./frontend/e2e/direct-invitations.spec.ts)에서는 연결이 끊긴 사이 받은 의뢰를 한 번만 복구하고, 읽은 뒤에는 새 알림만 세는지 본다.

### 계약 전 문의와 메시지함

회원 두 명이 같은 공고를 보고 있다고 가정하자. 지원하기 전에 일정부터 물어봐도 된다. 채팅을 시작해도 지원서나 계약은 생기지 않는다.

| 채팅하기를 누르는 곳 | 대화 상대 | 기존 대화와의 관계 |
| --- | --- | --- |
| 모집 중인 프로젝트 상세 | 공고 작성자 | 같은 공고에서 같은 회원이 다시 누르면 기존 문의가 열린다. |
| 내 공고의 지원자 목록 | 검토 중인 지원자 | 이 지원자가 공고에서 먼저 질문했다면 그 대화를 이어간다. 다른 지원자에게는 보이지 않는다. |
| 프리랜서 공개 프로필 | 프로필 주인 | 공고 문의와 별개로 두 회원 사이의 대화 하나를 쓴다. |

1. [문의 버튼](./frontend/src/features/chat/InquiryButton.tsx)이 공고·지원서·프리랜서 번호 중 하나를 [채팅 API](./frontend/src/features/chat/chat.api.ts)로 보낸다. 로그인과 기본 프로필이 필요하며 본인에게는 문의할 수 없다.
2. [문의 서비스](./backend/src/modules/chat/inquiry.service.ts)가 상대와 권한을 확인하고 사용할 문의 번호를 반환한다. [대화 화면](./frontend/src/features/chat/ContractChat.tsx)이 열리며 첫 메시지나 첨부를 보내면 두 사람의 [메시지함](./frontend/src/features/chat/Inbox.tsx)에 표시된다. 상대방이 직접 답해야 답장이 온다.
3. [전송 서비스](./backend/src/modules/chat/inquiry-message.service.ts)가 저장을 마친 뒤 Socket.IO로 변경을 알린다. [화면 갱신 코드](./frontend/src/features/notifications/useNotifications.ts)가 내 대화와 메시지함을 다시 조회한다. 재접속하거나 첫 조회 중 변경이 도착하면 [해당 회원의 대화와 메시지함](./frontend/src/features/chat/useChat.ts)을 서버에서 다시 읽는다. 접근이 거절되면 해당 내역을 지우고, 일시적인 통신 오류에는 기존 대화와 작성 중인 내용을 유지한다.
4. [메시지함 서비스](./backend/src/modules/chat/inbox.service.ts)가 공고 문의·프로필 문의·계약 대화에서 상대가 보낸 메시지 중 아직 읽지 않은 개수를 합산한다. 상단 말풍선 옆 숫자는 메시지 수다. 목록만 열면 그대로이고, [대화 끝이 화면에 보이면](./frontend/src/features/chat/useChat.ts) 해당 대화의 숫자만 줄어든다. 종 모양 알림의 읽음 상태는 따로 관리한다.
5. 모집이 끝나면 그 공고의 문의 내역과 첨부는 읽을 수 있다. 선정된 두 사람은 계약 화면에서 대화와 조건 제안을 이어간다. 이전 문의는 계약 대화에 복사하지 않는다.

### 지원과 직접 의뢰의 경로 구분

버튼 이름이 같아도 **어느 공고나 프로필에서 시작했는지**에 따라 다음 화면과 기록이 달라진다.

| 시작점 | 웹에서 확인 | 서버와 저장 위치 |
| --- | --- | --- |
| 다른 회원이 모집하는 공고에 지원 | [`ProjectDetail.tsx`](./frontend/src/features/projects/manage/ProjectDetail.tsx) → [`ApplicationForm.tsx`](./frontend/src/features/applications/ApplicationForm.tsx) | [`application.service.ts`](./backend/src/modules/applications/application.service.ts) → [`Application`](./backend/prisma/schema/application.prisma). 선정되면 [`Contract`](./backend/prisma/schema/contract.prisma)로 이어진다. |
| 다른 회원의 프로필에서 직접 의뢰 | [`FreelancerProfile.tsx`](./frontend/src/features/profile/components/FreelancerProfile.tsx) → [`DirectInviteButton.tsx`](./frontend/src/features/direct-invitations/DirectInviteButton.tsx)에서 내가 모집 중인 공고 선택 → [`InvitationList.tsx`](./frontend/src/features/direct-invitations/InvitationList.tsx) | `POST /api/v1/invitations` → [`invitation.route.ts`](./backend/src/modules/direct-invitations/invitation.route.ts) → [`invitation.controller.ts`](./backend/src/modules/direct-invitations/invitation.controller.ts) → [`invitation.service.ts`](./backend/src/modules/direct-invitations/invitation.service.ts)의 `sendInvitation`과 `respondToInvitation`. [`Invitation`](./backend/prisma/schema/invitation.prisma)과 [수락 시 실행하는 DB 함수](./backend/prisma/migrations/202612280021_invitations/migration.sql)를 확인한다. |
| 기존 마켓의 예시 공고나 프리랜서로 개인 거래 시작 | [`PracticeStart.tsx`](./frontend/src/features/practice-trades/PracticeStart.tsx)에서 공고 지원은 `APPLY`, 직접 의뢰는 `DIRECT`로 나눈다. | `POST /api/v1/practice` → [`practice.route.ts`](./backend/src/modules/practice-trades/practice.route.ts) → [`practice.service.ts`](./backend/src/modules/practice-trades/practice.service.ts)의 `start` → [`PracticeTrade`](./backend/prisma/schema/practice.prisma). 같은 회원·방식·대상에 진행 중인 거래가 있으면 이어 간다. |

- **분기 조건** — [`ProjectDetail.tsx`](./frontend/src/features/projects/manage/ProjectDetail.tsx)에서 `paired`, 모집 여부, 계약 유무, 소유자와 기존 예시 공고 번호(01~24)를 확인한다. `?paired=1`은 [마켓 계정 판별](./frontend/src/utils/demo.ts)을 통과한 경우에만 두 계정 경로에 사용된다. [`FreelancerProfile.tsx`](./frontend/src/features/profile/components/FreelancerProfile.tsx)에서 대상이 마켓 프로필인지 확인하고 [`PracticeStart.tsx`](./frontend/src/features/practice-trades/PracticeStart.tsx)가 직접 의뢰 대상 번호(01~20)를 확인한다.
- **다시 열 때** — 회원 간 계약은 [`/contracts/[id]`](./frontend/src/app/contracts/%5Bid%5D/page.tsx) → [`ContractDetails.tsx`](./frontend/src/features/contracts/components/ContractDetails.tsx), 개인 거래는 [`/contracts/orders/[id]`](./frontend/src/app/contracts/orders/%5Bid%5D/page.tsx) → [`PracticeDetails.tsx`](./frontend/src/features/practice-trades/PracticeDetails.tsx) → [`PracticeActions.tsx`](./frontend/src/features/practice-trades/PracticeActions.tsx) 순서다.
- **계약서 열기와 저장** — [내 계약](./frontend/src/features/contracts/components/ContractList.tsx)에서 [공통 버튼](./frontend/src/features/contracts/components/ContractActions.tsx)의 **계약서 확인**을 누르면 상세 화면의 `#contract-document`로 이동한다. **계약서 PDF 다운로드**를 누르면 [`getContractPdf`](./frontend/src/features/contracts/contract.api.ts)가 거래 종류에 맞는 API로 파일을 요청한다. 회원 간 거래는 [체결본 다운로드](#계약부터-결제와-후기까지), 개인 거래는 `GET /api/v1/practice/:id/pdf` → [개인 거래 PDF](./backend/src/modules/practice-trades/practice.pdf.ts)에서 권한과 서명 조건을 확인한다.

#### 회원 간 직접 의뢰를 따라 읽는 순서

1. **공고 선택** — [발송 화면](./frontend/src/features/direct-invitations/DirectInviteButton.tsx)의 `InviteForm`이 공고 번호와 버전을 기억한다. 작성 도중 예산이나 기간이 달라지면 공고를 다시 선택해야 한다. 목록을 새로고침하거나 작성창을 접어도 의뢰문은 남는다.
2. **발송** — `sendInvitation`이 공고를 잠그고 소유자·버전·모집 기간을 확인한다. 시작 시각이 지났는데 예약 상태라면 [게시 함수](./backend/src/modules/projects/project.schedule.ts)가 버전을 한 번 올린다. 같은 버전에는 한 명의 답변만 기다릴 수 있고 거절·취소 뒤에도 같은 사람에게 다시 보낼 수 없다.
3. **조회** — [내 의뢰](./frontend/src/features/direct-invitations/InvitationList.tsx)의 `useInvitationHistory` → `GET /api/v1/me/invitations/history` → [조회 코드](./backend/src/modules/direct-invitations/invitation.query.ts)의 `getInvitationHistory` 순이다. 받은 의뢰와 보낸 의뢰를 상태별로 10건씩 읽는다. **의뢰 더 보기**는 직전 응답의 마지막 의뢰 번호부터 이어서 요청한다. 예시 회원과의 개인 거래는 필터를 지정하지 않은 전체 목록에서 볼 수 있다.
4. **응답** — [의뢰 카드](./frontend/src/features/direct-invitations/InvitationCard.tsx)의 `Decision`에서 [공고 조건](./frontend/src/features/direct-invitations/InvitationTerms.tsx)을 확인한다. 수신자는 수락·거절, 발신자는 취소할 수 있다. 수락하면 기존 대기 지원서가 있는 경우 그 제안을 유지하고, 없으면 공고 조건으로 지원서를 만든 뒤 계약 협상으로 이동한다.
5. **지원 거절과 만료** — 같은 공고의 지원서를 직접 거절하면 [철회 함수](./backend/src/modules/direct-invitations/invitation.withdrawal.ts)가 해당 회원의 대기 의뢰도 취소한다. 이전에 거절된 지원자의 의뢰가 남아 있으면 만료로 표시하고 다음 발송 때 처리한다. 공고가 바뀌거나 모집이 끝난 건은 [만료 사유](./backend/docs/api.md#직접-의뢰의-조회와-응답)만 안내하고 응답 버튼을 숨긴다. 확정된 변경은 [알림 수신 코드](./frontend/src/features/notifications/useNotifications.ts)가 상대방의 목록에 반영한다.

### 개인 거래의 결제와 정산

기존 마켓의 예시 공고와 프로필로 한 사람이 진행하는 거래는 [`PracticeTrade`](./backend/prisma/schema/practice.prisma)에 본인별로 저장한다. 예시 상대방이 로그인해 서명하거나 검수할 필요가 없다. [결제 화면](./frontend/src/features/practice-trades/PracticePayment.tsx)에서 누르는 버튼에 따라 아래 두 경로로 나뉜다.

| 버튼 | 어떤 처리가 일어날까? | 따라갈 코드 |
| --- | --- | --- |
| 결제 요청 | 결제사에 요청을 보내지 않고 개인 거래의 결제 상태를 `MOCK`으로 기록한다. | [`PracticeActions.tsx`](./frontend/src/features/practice-trades/PracticeActions.tsx) → `POST /api/v1/practice/:id/actions` → [`advance`의 `PAY` 처리](./backend/src/modules/practice-trades/practice.service.ts) |
| 토스 카드 결제 | 토스 테스트 결제가 가능한 경우 제공한다. 주문을 만들고 카드 결제창에서 돌아온 뒤 서버에서 승인 결과를 확인한다. | [`practice.route.ts`](./backend/src/modules/practice-trades/practice.route.ts) → [`practice.payment.ts`](./backend/src/modules/practice-trades/practice.payment.ts) · [복귀 화면](./frontend/src/features/practice-trades/PracticeCallback.tsx) |

- **승인 결과 다시 확인**은 카드 결제 결과를 아직 모를 때 쓴다. 결제창에서 두 번 돌아와도 승인 요청을 반복하지 않는다. 실패가 확인되면 다시 결제할 수 있고, 이전 주문의 늦은 응답은 새 결제에 반영되지 않는다.
- **공고에 지원한 경우**(`APPLY`) 결제 후 본인이 작업 내용을 납품하면 검수와 모의 정산이 이어진다.
- **직접 의뢰한 경우**(`DIRECT`) 결제 시 예시 납품 내용이 준비된다. 본인이 이를 확인하고 검수 승인하면 모의 정산된다.
- **후기 작성** 시 본인 후기와 예시 상대 후기가 개인 거래에 함께 기록된다. 일반 회원이 받는 공개 평점과 구분한다.

### 계약부터 결제와 후기까지

계약 기록을 처음 만드는 곳은 [지원자 선정](./backend/src/modules/applications/application.service.ts) 또는 [직접 의뢰 수락](./backend/src/modules/direct-invitations/invitation.service.ts)이다. 그다음 계약 화면에서 일어나는 일은 [`contract.route.ts`](./backend/src/modules/contracts/contract.route.ts)에서 주소를 찾고 [`contract.controller.ts`](./backend/src/modules/contracts/contract.controller.ts)에서 호출하는 함수를 따라가면 된다. 예를 들어 `/offers/:id/accept`의 번호는 제안, `/contracts/:id/signatures`의 번호는 계약, `/deliveries/:id/revisions`의 번호는 납품본을 가리킨다.

| 단계 | 웹에서 열 파일 | 서버에서 확인할 규칙 |
| --- | --- | --- |
| 조건 제안과 수락 | [`ContractDetails.tsx`](./frontend/src/features/contracts/components/ContractDetails.tsx) → [`Offers.tsx`](./frontend/src/features/contracts/components/Offers.tsx) | [`offer.service.ts`](./backend/src/modules/contracts/offer.service.ts)의 `createOffer`가 계약 버전을 올리고 채팅에 같은 제안을 연결한다. 계약 화면과 [채팅](./frontend/src/features/chat/MessageBubble.tsx)은 [같은 응답 기준](./frontend/src/features/contracts/offer.rules.ts)을 쓴다. 결제 범위를 벗어난 이전 제안은 거절하거나 다시 제안할 수 있다. 상대방이 최신 제안을 수락하면 `acceptOffer`가 [`buildContractTerms`](./backend/src/modules/contracts/contract.terms.ts)로 계약 문안을 만들고 서명 단계로 넘긴다. |
| 전자서명 | [`ContractDocument.tsx`](./frontend/src/features/contracts/components/ContractDocument.tsx)의 `sign` → [`useContractAction`](./frontend/src/features/contracts/hooks/useContracts.ts) → [`submitAction`](./frontend/src/features/contracts/contract.api.ts) | [`signContract`](./backend/src/modules/contracts/signature.service.ts)는 자필 그림이 있으면 저장 전에 검사한다. [`updateContract`](./backend/src/modules/contracts/contract.transaction.ts)가 계약을 잠근 뒤 현재 버전과 중복 여부를 확인한다. 첫 서명은 상대방에게 알리고, 같은 버전에 두 사람이 서명하면 `SIGNED`로 바꿔 양측에 알린다. 알림은 서명과 함께 저장하고 저장이 끝난 뒤 전송한다. |
| 체결본 다운로드 | 목록이나 상세 화면의 **계약서 PDF 다운로드** → `GET /api/v1/contracts/:id/pdf` | [`downloadContractPdf`](./backend/src/modules/contracts/contract.controller.ts) → [`contractPdf`와 `renderContractPdf`](./backend/src/modules/contracts/contract.pdf.ts) 순서다. 당사자와 현재 버전의 서명 두 건을 확인한 뒤 이름과 한국 시각을 인쇄한다. 자필로 서명한 사람의 칸에만 [인쇄용 그림과 원본 대조 값](./backend/src/modules/contracts/signature.image.ts)을 넣는다. |
| 주문과 결제창 | [`PaymentPage.tsx`](./frontend/src/features/payments/components/PaymentPage.tsx) → [`payment.api.ts`](./frontend/src/features/payments/payment.api.ts)의 `createOrder` → [`toss.ts`](./frontend/src/features/payments/toss.ts) | [`order.service.ts`](./backend/src/modules/payments/order.service.ts)에서 주문할 수 있는 당사자와 계약 금액을, [`payment.rules.ts`](./backend/src/modules/payments/payment.rules.ts)에서 주문과 승인 값의 비교를 확인한다. |
| 승인 결과 | [성공 복귀 페이지](./frontend/src/app/payments/success/page.tsx) → [`PaymentCallback.tsx`](./frontend/src/features/payments/components/PaymentCallback.tsx) | [`payment.service.ts`](./backend/src/modules/payments/payment.service.ts)의 `confirmPayment`와 [`toss-approval.ts`](./backend/src/modules/payments/toss-approval.ts)에서 승인 결과를 확인한다. 대금이 보관되면 결제는 `HELD`, 계약은 `ACTIVE`가 된다. |
| 결제사 통지 | 브라우저 복귀와 별도로 결제사가 서버에 직접 보낸다. | [`ledger.route.ts`](./backend/src/modules/payments/ledger.route.ts)의 `POST /api/v1/webhooks/toss` → [`payment-sync.service.ts`](./backend/src/modules/payments/payment-sync.service.ts)의 `syncToss`에서 주문 정보와 결제사의 최신 상태를 대조한다. |
| 납품과 검수 | [`WorkProgress.tsx`](./frontend/src/features/contracts/components/WorkProgress.tsx) → [`Delivery.tsx`](./frontend/src/features/contracts/components/Delivery.tsx) → [`DeliveryReview.tsx`](./frontend/src/features/contracts/components/DeliveryReview.tsx) | 진행률 100%만으로 정산되지 않는다. 검수 중 옛 버전 승인은 거절하고 완료 뒤 재요청에는 기존 결과를 돌려준다. [`delivery.service.ts`](./backend/src/modules/contracts/delivery.service.ts)의 `completeContract`에서 의뢰인의 최신 납품 승인과 수정 요청 여부를 확인한다. |
| 모의 정산 | [`TradeLedger.tsx`](./frontend/src/features/payments/ledger/TradeLedger.tsx)에서 수익과 지출 확인 | [`settlement.ts`](./backend/src/modules/contracts/settlement.ts)의 `settlementAmounts`가 계약의 수수료율로 계산한다. 1,000원에 10%라면 수수료 100원, 순지급액 900원이다. [`delivery.service.ts`](./backend/src/modules/contracts/delivery.service.ts)에서 결제 `RELEASED`와 계약 `COMPLETED`를 기록한다. |
| 상호 후기 | [`ReviewPanel.tsx`](./frontend/src/features/contract-reviews/components/ReviewPanel.tsx) → [`ReviewForm.tsx`](./frontend/src/features/contract-reviews/components/ReviewForm.tsx) | [`review.service.ts`](./backend/src/modules/contract-reviews/review.service.ts)의 `createReview`에서 계약 완료 여부, 당사자와 중복 작성 여부를 검사한다. 받는 사람이 계약에서 맡은 역할을 `targetRole`에 기록한다. [공개 프로필](./backend/src/modules/profile/profile.service.ts)에서는 해당 역할로 받은 후기만 집계한다. |

**결제 상태를 확인하는 동안**

토스 주문은 승인 상태와 잔액이 모두 맞아야 대금을 보관한다. 잔액을 받지 못했거나 일부만 남았다면 새 결제를 시도하지 않고 같은 주문을 조회한다. 승인 뒤 잔액이 달라진 경우에도 [계약 상세](./backend/src/modules/contracts/contract.service.ts)의 최신 주문에 `needsCheck`가 표시된다. 이때는 기존 제출본을 볼 수 있지만, [진행률 기록·납품·검수](./frontend/src/features/contracts/components/Delivery.tsx)는 정상 대조가 끝나야 다시 할 수 있다.

**전액 환불 처리 순서**

1. 주문할 때와 같은 결제 방식을 사용할 수 있어야 한다. 의뢰인이 [결제 내역](./frontend/src/features/payments/ledger/LedgerActions.tsx)에서 사유를 입력하면 [환불 서비스](./backend/src/modules/payments/refund.service.ts)가 정산 전 보관금에 환불을 접수한다. 처리 중에는 납품과 검수 승인을 중단한다.
2. [관리 권한 검사](./backend/src/modules/payments/payment.access.ts)를 통과한 다른 담당자가 [환불 처리](./backend/src/modules/payments/refund.process.ts)를 시작한다. 토스 취소 응답을 기다리는 동안 같은 주문에 취소 요청을 다시 보내지 않는다. 서버가 중단되면 1분 뒤부터 재확인할 수 있다.
3. 재시도할 때는 먼저 토스에 주문을 조회한다. 이미 전액 취소됐으면 결과만 복구한다. 전액이 그대로 남아 있으면 담당자 권한을 다시 확인한 뒤 같은 환불 번호로 취소를 요청한다. 잔액이 맞지 않으면 정산 재조회나 결제사 통지로 확인할 때까지 보류한다.
4. [결제 화면](./frontend/src/features/payments/components/PaymentPage.tsx)을 다시 열어도 환불 중과 완료를 구분해 보여 준다. [거래 검사](./backend/tests/trade-flow.test.ts)에서 정상 정산과 환불을, [결제 통합 검사](./backend/tests/commerce-integration.test.ts)에서 승인과 취소가 겹치는 상황을 비교할 수 있다.

### 내 거래 내역과 관리자 통계

금액이 보이는 화면을 찾을 때는 먼저 **누구의 거래를 합산하는지** 확인한다. 아래 API 주소 앞에는 공통으로 `/api/v1`이 붙는다.

| 화면 | 조회 내용 | 웹과 서버의 연결 |
| --- | --- | --- |
| [결제 내역](./frontend/src/app/me/payments/page.tsx) | 내가 일을 맡긴 거래의 승인액·환불액·순지출 | `TradeLedger`의 `CLIENT` → `GET /me/payments` |
| [수익 내역](./frontend/src/app/me/earnings/page.tsx) | 내가 일한 거래의 보관액·수수료·순지급액 | `TradeLedger`의 `FREELANCER` → `GET /me/earnings` |
| [정산 관리](./frontend/src/app/admin/settlements/page.tsx) | 권한이 있는 담당자가 주문별 결제·환불·정산 기록을 대조 | `TradeLedger`의 `ADMIN` → `GET /admin/settlements` |
| [관리자 홈](./frontend/src/app/admin/page.tsx) | `METRICS` 권한으로 회원·공고·거래 등의 집계 조회 | [`MetricsDashboard`](./frontend/src/features/admin-metrics/MetricsDashboard.tsx) → [`GET /admin/metrics`](./backend/src/modules/admin-metrics/metrics.route.ts) |

앞의 세 화면은 [`TradeLedger.tsx`](./frontend/src/features/payments/ledger/TradeLedger.tsx)와 [`ledger.route.ts`](./backend/src/modules/payments/ledger.route.ts)를 공유한다. 개인 거래는 [`PracticeList.tsx`](./frontend/src/features/practice-trades/PracticeList.tsx)가 본인의 결제·수익 화면에 따로 표시한다. 회원 간 거래 합계와 관리자 정산 목록에서는 제외한다.

**운영 통계 비교 · 도전 10**　`/admin`에서 **직전 기간과 비교**를 선택하고 **조회**를 누른다. 3월 1~2일을 조회하면 바로 앞 이틀과 비교한다. 2024년처럼 윤년이면 2월 28~29일이다. 신규 회원·공고·거래와 수수료에는 직전 값과 증감량이 함께 나온다. 거래 상태별 건수와 결제·정산 표에서는 두 기간의 실제 값을 대조할 수 있다.

1. [`MetricsFilters`](./frontend/src/features/admin-metrics/MetricsFilters.tsx)에서 날짜를 직접 입력하면 조회 기간이 고정된다. **이번 달**을 누르고 조회하면 다시 한국 시간 이번 달 1일부터 오늘까지를 조회한다. [`useMetrics`](./frontend/src/features/admin-metrics/MetricsDashboard.tsx)는 이때 날짜를 보내지 않아 자정이 지나면 다음 갱신에서 새 날짜를 받는다. 화면을 보고 있는 동안 1분마다 갱신하며 조회한 조건은 주소에 남는다.
2. [라우터](./backend/src/modules/admin-metrics/metrics.route.ts)가 로그인과 통계 권한을 확인하면 [`showMetrics`](./backend/src/modules/admin-metrics/metrics.controller.ts)가 [날짜와 조건](./backend/src/modules/admin-metrics/metrics.schema.ts)을 검사한다. [`getMetrics`](./backend/src/modules/admin-metrics/metrics.service.ts)는 비교가 필요할 때만 직전 기간을 계산한다.
3. [`readMetrics`](./backend/src/modules/admin-metrics/metrics.query.ts)가 [DB 함수](./backend/prisma/migrations/202612280018_metrics/migration.sql)로 두 기간을 한 번에 읽는다. 권한이 사라지면 결과를 반환하지 않는다. 고정 번호의 마켓 회원·공고는 각 기간에서 초기 등록 자료로 분류한다. [`MetricsSummary`](./frontend/src/features/admin-metrics/MetricsSummary.tsx)는 계약 생성일과 승인·환불·정산 처리일을 구분해 보여 준다. 세부 기준은 [통계 API](./backend/docs/api.md#운영-통계와-직전-기간-비교)에 있다.

### 신고 처리와 회원 이용 제한

**신고 접수**　다른 회원의 프로필에서 [회원 신고](./frontend/src/features/moderation/ReportButton.tsx)를 열고 사유를 입력한다. [내 신고 내역](./frontend/src/app/me/reports/page.tsx)에서 상태를 선택하면 내가 접수한 신고만 보인다. 같은 회원에 대해 진행 중인 신고가 있으면 기존 내역으로 안내하고 종결 후에는 새로 접수할 수 있다.

| 담당 업무 | 화면에서 하는 일 | 확인할 내용 |
| --- | --- | --- |
| [신고 관리](./frontend/src/app/admin/reports/page.tsx) · `REPORTS` | 접수 → 검토 시작 → 조치 완료 또는 기각 → 종결 | 조치·기각 때 적은 사유만 신고자에게 보인다. 검토·종결 메모는 담당자 이력에만 남는다. 본인이 신고자이거나 대상인 건은 다른 담당자가 처리한다. |
| [회원 관리](./frontend/src/app/admin/members/page.tsx) · `MEMBERS` | 이름 일부 또는 정확한 회원 ID와 이용 상태로 검색 → 사유 입력 → 제한·해제 확인 | 신고 처리와 이용 제한은 별도다. 두 권한이 있으면 신고에서 해당 회원을 바로 찾을 수 있다. 제한하면 기존 로그인과 해당 실시간 연결이 종료된다. |

1. [목록 화면](./frontend/src/features/moderation/ModerationList.tsx)과 [조회 훅](./frontend/src/features/moderation/useModeration.ts)이 검색 조건과 페이지를 주소에 남긴다. 목록은 20건씩 가져오고 화면을 보고 있는 동안 1분마다 다시 읽는다. 조회가 거절되면 이전 목록과 이력을 숨긴다.
2. [라우터](./backend/src/modules/moderation/moderation.route.ts)가 로그인과 업무별 권한을 확인한다. [컨트롤러](./backend/src/modules/moderation/moderation.controller.ts)는 검증한 조건과 회원 번호를 [조회 함수](./backend/src/modules/moderation/moderation.query.ts)나 처리 서비스에 전달한다.
3. [처리 화면](./frontend/src/features/moderation/ModerationAction.tsx)이 사유를 보낼 때 [신고 처리](./backend/src/modules/moderation/moderation.service.ts)는 화면에서 본 단계를, [제한·해제](./backend/src/modules/moderation/member.service.ts)는 대상 회원의 현재 상태를 확인한다. 다른 담당자가 먼저 같은 단계를 처리했다면 새 이력을 쓰지 않고 목록을 다시 읽는다. [처리 이력 보기](./frontend/src/features/moderation/ModerationHistory.tsx)에서 최근 100건까지 확인할 수 있다. 세부 권한과 응답은 [신고·회원 API](./backend/docs/api.md#8-신고와-회원-관리)에 있다.

### DB와 테스트로 확인하는 법

1. **관계 읽기** — [`project.prisma`](./backend/prisma/schema/project.prisma)의 `Project.id` 한 개에 [`application.prisma`](./backend/prisma/schema/application.prisma)의 `Application.projectId` 여러 개가 연결된다. `Project.applications`의 `[]`는 목록이라는 뜻이다. 한 공고에 지원서는 여러 개여도 선정자는 한 명이라는 제약은 [초기 제약 SQL](./backend/prisma/migrations/202612280002_guards/migration.sql)에서 `one_selected`를 찾으면 된다.
2. **이름 연결하기** — `@@map("projects")`는 코드의 `Project`를 DB의 `projects` 테이블과 연결한다. `@map("owner_id")`는 코드의 `ownerId`를 DB의 `owner_id` 열과 연결한다.
3. **권한 확인하기** — [`prisma.ts`](./backend/src/lib/prisma.ts)의 `withActor`가 이번 트랜잭션에서만 `app.user_id`를 설정한다. PostgreSQL의 행 수준 보안(RLS)은 회원에 따라 어떤 행을 읽고 바꿀 수 있는지 제한한다. [권한 정책 SQL](./backend/prisma/migrations/202612280007a_authorization/migration.sql)과 [DB 관계도](./backend/docs/erd.md)를 나란히 읽는다.
4. **기대 결과 찾기** — [지원 입력 검사](./frontend/src/features/applications/application.schema.test.ts)에서 작은 조건을 먼저 보고 [서버와 DB 통합 검사](./backend/tests/market-integration.test.ts), [브라우저 검사](./frontend/e2e/market/member-trades.spec.ts)로 범위를 넓힌다. 계정과 경로가 섞이면 [개인 거래 분리 검사](./backend/tests/market-demo.test.ts)를 확인한다. 검사 범위에 맞는 명령은 [검증하기](#검증하기)에서 찾는다.

### 실행 명령과 관련 문서

[개발 서버 시작 순서](#최상위에서-두-앱으로-이어지는-순서)와 [검증 명령](#검증하기)을 참고한다. TypeScript 검사 범위는 [웹 설정](./frontend/tsconfig.json)과 [서버 설정](./backend/tsconfig.json), 서버 배포용 컴파일 범위는 [빌드 설정](./backend/tsconfig.build.json)에서 확인한다. [DB 함수와 변경 이력](./backend/docs/erd.md#postgresql-함수와-변경-이력)에는 SQL 원본과 호출 위치를 연결했다.

프로젝트 루트에서 `npm run build -w backend`가 타입 오류로 실패하면 기존 `backend/dist/`에 마지막으로 성공한 빌드가 남을 수 있다. 오류를 고치고 빌드 성공을 확인한 뒤 `npm run start -w backend`를 실행한다.

[구현계획서](./구현계획서.md) · [개발 지침](./AGENTS.md) · [라이브러리](./라이브러리-추천.md) · [서버 인터페이스](./backend/docs/api.md) · [ERD와 RLS](./backend/docs/erd.md) · [OpenAPI](./backend/docs/openapi.json) · [AWS 업데이트](#aws-업데이트-전-확인-사항)

[마켓 시연 가이드](./frontend/docs/market-demo/local-guide.md) · [Google 가입 안내](./frontend/docs/market-demo/local-guide.md#google-계정으로-가입하기) · [시연 자료와 검증 기록](./frontend/docs/market-demo/verification-record.md) · [운영 검증 범위](#이전-운영-검증-기록-읽기)

## 이번 구현본

이 버전은 PostgreSQL의 [행별 접근 정책](./backend/docs/erd.md#행-수준-보안과-api-권한)을 사용한다. 테이블을 만드는 소유자 계정과 일반 요청을 처리하는 앱 계정의 권한이 다르다.

- 처음 설치할 때는 [설치 절차](#로컬에서-시작하기)를 따른다. 이미 서비스가 기본 포트를 사용하면 그 서비스가 실행 중인 폴더에 덮어쓰거나 `setup`을 실행하지 않는다.
- 관리자 화면은 `/admin`, `/admin/settlements`, `/admin/reports`, `/admin/members`다. 만료 전의 업무별 권한을 검사하며 설치만으로 관리자 권한이 부여되지는 않는다. 브라우저 테스트가 만든 담당자 권한은 해당 테스트 종료 시 회수한다.
- 운영에 반영하기 전에는 [AWS 업데이트 전 확인 사항](#aws-업데이트-전-확인-사항)을 읽는다. 기존 검증 기록은 당시 배포본을 기준으로 한다.

### 회원 간 거래 확인

1. 의뢰인은 **프로젝트 등록**에서 내용을 작성하고 **초안 저장**을 누른다. **예산 분석하기**로 세부 견적을 확인하고 원하는 경우에만 예산에 반영한 다음 모집을 시작한다.
2. 프리랜서는 **프로젝트 찾기**에서 공고를 검색하고 제안 금액과 일정을 담은 지원서를 제출한다. 다른 창의 의뢰인에게 새 알림이 표시된다.
3. 의뢰인이 지원자 한 명을 수락하면 계약이 만들어지고 나머지 대기 중인 지원서는 자동 거절된다. 서로 조건을 제안하고 상대의 제안을 수락한 뒤 각자 서명한다.
4. 양측은 계약서 PDF를 내려받을 수 있다. 의뢰인이 테스트 결제를 마치면 프리랜서가 진행률과 납품 내용을 기록한다. 의뢰인은 최신 제출본을 확인하고 수정 요청이나 검수 승인을 선택한다.
5. 승인한 신규 계약은 총액에서 10%를 차감해 모의 정산한다. 두 사람이 각자 후기를 등록하고 의뢰인은 지출, 프리랜서는 수익 내역을 확인한다. 별도 주문의 전액 환불은 정산 전에 의뢰인이 요청하고 환불 권한을 가진 다른 회원이 처리한다.

### 기존 거래 확인

아래 버튼은 이 버전이 설치된 환경에서 사용할 수 있다. 운영 사이트에 아직 버튼이 없다면 프로젝트 제목을 눌러 계약 내용을 확인한다.

1. 거래한 계정으로 로그인하고 오른쪽 위의 이름 첫 글자가 표시된 원을 눌러 **계약 관리**를 선택한다. [운영 사이트의 내 계약](https://workbridge.hongsik.blog/contracts)과 [로컬의 내 계약](http://localhost:3000/contracts)은 서로 다른 DB를 사용한다.
2. 프로젝트와 상대방을 확인한 뒤 **계약서 확인**을 누르면 **업무 위탁 계약서**로 이동한다. 회원 간 거래에서 조건을 협의 중이라면 프로젝트 제목을 눌러 협상을 이어 간다. 상대방이 최신 제안을 수락하면 계약서가 만들어진다.
3. 서명이 끝나면 목록이나 계약서에서 **계약서 PDF 다운로드**를 누른다. 회원 간 거래는 두 사람이 같은 조건에 서명해야 한다. 예시 상대와 진행한 개인 거래는 본인이 서명하면 내려받을 수 있다. PDF에 본인이 입력한 이름과 예시 상대의 자동 서명을 구분해 표시한다.
4. 내려받은 파일 이름에는 거래 번호가 붙는다. 여러 장인 계약서는 각 장 아래의 계약 번호와 쪽수로 순서를 확인할 수 있다. 파일 전송이 끊기면 같은 화면에서 다운로드 버튼을 다시 누른다.

완료한 거래에는 당시 저장한 정산액과 후기가 남는다. 초기 설정을 다시 실행해도 완료 사례나 로그인 계정이 추가되지 않는다.

기존 마켓에 거래를 남기지 않고 가입부터 결제, 정산, 상호 후기까지 확인하려면 [임시 DB를 쓰는 자동 검사](#검증하기)를 실행한다.

## Codex CLI로 단가 분석하기

WorkBridge의 자동 견적은 Codex CLI만 사용한다. [서버 설정 예시](./backend/.env.example)는 로컬 개발용 `AI_PROVIDER=codex`를 사용한다. AWS에서는 `codex-private`으로 비공개 실행기를 연결한다. 두 방식 모두 ChatGPT 로그인이 필요하고, 실제 분석은 로그인한 계정의 Codex 사용량에 반영된다.

### 로컬 개발

1. 백엔드를 실행하는 사용자 계정으로 `codex login status`를 확인한다. 필요하면 `codex login`에서 ChatGPT로 로그인한다.
2. `backend/.env`에서 `AI_PROVIDER=codex`를 확인하고 설정을 수정했다면 Express를 다시 시작한다. [실행 조건](./backend/src/config/features.ts)에 따라 개발 환경에서 `FRONTEND_ORIGIN`과 `BETTER_AUTH_URL`이 모두 로컬 주소일 때만 활성화된다. Windows에서 실행 파일을 찾지 못하면 [CLI 경로 설정](./backend/docs/external-services.md#2-codex-cli-단가-분석)을 참고한다.
3. [API 상태](http://localhost:4000/api/v1/health)에서 `aiProvider`가 `codex`인지 확인한다. 의뢰인으로 [프로젝트 작성](http://localhost:3000/projects/new) → **초안 저장** → **예산 분석하기**를 선택한다. 항목과 합계를 검토하고 **초안 예산에 반영**을 누르면 예산이 바뀐다.

로컬과 운영 모두 검증한 기능명·수량·단위와 기술명만 보낸다. [견적 API](./backend/docs/api.md#5-견적-제안과-양측-서명)를 직접 호출하면서 작업 목록을 생략해도 미리보기 기준을 적용하며, 초안 원문은 전달하지 않는다.

### AWS 운영

운영 서버는 `AI_PROVIDER=codex-private`으로 [비공개 워커](./backend/docs/external-services.md#aws-비공개-워커)에 연결한다. 같은 작업량과 기술 조합이면 최대 24시간 동안 이전 분석 결과를 사용할 수 있다. 로컬과 운영 모두 분석 후 같은 초안 버전에 동일한 미반영 결과가 이미 있으면 최근 24시간 내의 저장 기록을 돌려준다. 로컬 CLI를 다시 실행하면 사용량은 차감된다.

[실행기](./backend/src/codex-worker.ts)는 운영체제의 서비스 관리자인 systemd에서 유닉스 소켓 하나를 넘겨받는다. TCP 포트를 받으면 닫고 시작을 중단한다. 종료 신호가 오면 새 분석을 받지 않고 이미 시작한 분석의 응답을 기다린다. 남은 연결은 최대 54초 뒤에 닫는다.

### 작업량 확인과 견적 비교

1. **초안 저장** 후 마지막 작성 단계에서 기능을 확인한다. 예를 들어 ‘50개 지점에 예약 기능이 필요합니다. 로그인과 결제 기능은 제외합니다.’를 입력하면 예약 50지점을 제안한다. [인식 규칙](./backend/src/integrations/ai/estimate.text.ts)에 없는 표현은 놓칠 수 있다. 제안한 기능은 최대 16개이며 기술명은 최대 8개다.
2. 수량이 없으면 기본값 1건을 확인한다. 수량이 모호하거나 허용 범위를 벗어나면 1~1,000 사이 정수를 입력하거나 해당 기능을 해제한다. 포함할 기능이 빠졌다면 설명을 구체적으로 고치고 초안을 다시 저장한다.
3. **예산 분석하기**를 누른 뒤 항목별 설명·단가·근거·소계와 합계를 확인한다. 현재 예산이 32만 원이고 견적이 36만 원이면 4만 원 높다고 표시한다. 분석만으로 예산이 바뀌지는 않는다.
4. **이전 견적 보기**에서 새 결과와 과거 견적을 비교한다. 새 분석이 없을 때는 이력 하나를 **비교 기준으로 선택**하고 다른 견적을 연다. 같은 버전의 미반영 견적만 **초안 예산에 반영** 또는 **선택한 견적 반영**으로 적용할 수 있다. 이전 버전은 비교만 가능하다.

두 모드 모두 분석에 실패해도 기존 예산은 그대로다. 다시 시도하거나 직접 예산을 입력할 수 있다. `AI_PROVIDER`를 생략하거나 `disabled`로 설정한 경우, 또는 실행 환경과 모드가 맞지 않는 경우에는 자동 견적이 꺼진다. 지원하지 않는 설정값을 쓰면 서버가 시작 단계에서 오류를 알린다.

## 선택 연동과 사용 범위

[외부 서비스 발급·연결 가이드](./backend/docs/external-services.md)에서 Google 로그인, 견적, 토스페이먼츠와 파일 저장 설정을 확인한다. 아래 세 가지 확인 방법의 범위가 다르다.

- [API 상태](http://localhost:4000/api/v1/health)는 [서버](./backend/src/app.ts)가 DB에서 `SELECT 1`을 실행한 뒤 [설정에 따른 기능 상태](./backend/src/config/features.ts)를 돌려준다. DB 점검에 실패하면 접속 정보 없이 503과 `DATABASE_UNAVAILABLE`을 반환한다. 예를 들어 `tossEnabled`가 참이어도 카드 승인까지 성공했는지는 별도로 확인해야 한다.
- 개발 환경의 [API 문서 화면](http://localhost:4000/api/docs)과 [명세 JSON](http://localhost:4000/api/openapi.json)에서 요청 주소와 입력 형식을 볼 수 있다. 문서 화면에서 직접 요청을 보내는 기능은 꺼져 있다.
- Google 로그인은 [서버 환경 설정](./backend/src/config/env.ts)에서 개발용 파일의 우선순위를 확인하고, 가입 화면에서 Google 인증 후 원래 사이트로 돌아와 세션이 생성되는지 검사한다. [AWS 운영 설정](./backend/docs/external-services.md#비밀값을-출력하지-않고-적용하기)은 로컬과 별도로 관리한다.

[frontend/.env.example](./frontend/.env.example)과 [backend/.env.example](./backend/.env.example)에 변수 이름이 있다. 개발용 연결 정보, 개인 서명이나 비밀키를 커밋하지 않는다.

`FRONTEND_ORIGIN`에는 화면 주소에서 경로를 뺀 부분을 넣는다. 예를 들어 `http://localhost:3000/`은 브라우저가 보내는 `http://localhost:3000`과 같게 처리한다. `BETTER_AUTH_URL`에는 인증 서버 주소를 넣는다. 뒤에 `/api/auth`를 붙인 경우에도 같은 인증 경로를 사용한다. 두 설정 모두 사용자 정보, 쿼리나 `#` 뒤의 값을 포함하면 서버 시작을 중단한다.

| 기능 | 기본 로컬 동작 | 외부 연결 시 설정 |
| --- | --- | --- |
| 인증 | 이메일·비밀번호와 Better Auth 쿠키 세션 | Google 가입·로그인 버튼은 이메일 양식 위에 표시한다. 연결에는 서버의 `GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`이 모두 필요하다. 로컬 콜백은 `http://localhost:4000/api/auth/callback/google`이다. |
| 단가 분석 | `AI_PROVIDER=codex`로 로컬 Codex CLI 실행 | `AI_PROVIDER=codex-private`으로 [비공개 워커](./backend/docs/external-services.md#aws-비공개-워커)에 연결한다. |
| 회원 간 계약 결제 | 개발·테스트에서 두 토스 키가 모두 비어 있고 `ALLOW_MOCK_PAYMENTS=true`일 때 모의 결제를 허용한다. | 서버에는 토스 테스트용 `TOSS_CLIENT_KEY`와 `TOSS_SECRET_KEY`를 함께 설정한다. 한쪽만 있거나 형식이 맞지 않으면 결제가 비활성화된다. 브라우저에는 공개 키만 전달한다. 운영에서 모의 결제 설정은 끈다. [개인 거래의 결제 요청](#개인-거래의-결제와-정산)은 별도 경로다. |
| 포트폴리오 | HTTPS 링크 또는 PNG·JPEG·WebP·PDF 파일 한 개, 최대 5 MiB. 기본 비공개다. 개발 시 버킷이 없으면 `backend/.local/uploads`에 저장한다. | 운영에서는 비공개 S3 버킷이 필요하다. 열람 권한을 확인한 뒤 90초간 유효한 다운로드 주소를 발급한다. [저장 모듈](./backend/src/integrations/s3/s3.client.ts)은 포트폴리오와 채팅 첨부에 각각 `portfolio/`와 `portfolio/chat/` 경로를 쓴다. |

### AWS 업데이트 전 확인 사항

`npm run dev`는 내 컴퓨터에서 앱을 실행하고, `npm run build`는 두 앱을 빌드한다. 두 명령 모두 AWS에 파일을 올리거나 서버를 재시작하지 않는다. 현재 저장소에는 두 앱을 한꺼번에 포장하는 배포 스크립트가 없다. 운영 환경에서 Next.js와 Express를 어떻게 실행하는지는 EC2에 설치된 서비스 설정에서 확인한다.

1. **업데이트 전**에는 [AWS 배포 계획](./구현계획서.md#aws-배포-계획)에서 대상과 복구 방법을 확인한다. WorkBridge 전용 DB(5433)의 백업과 격리 복원 결과를 점검하고 WordPress와 사주 서비스의 응답을 기록한다.
2. **배포할 때**는 [빌드·배포·복구 순서](./구현계획서.md#aws-업데이트와-복구-순서)에 따라 Linux에서 빌드한 결과를 새 버전 폴더에 준비한다. Prisma CLI를 실행할 폴더에는 [설정 파일](./backend/prisma.config.ts)과 [스키마·변경 이력](./backend/prisma), 설정 파일이 불러오는 [DB 주소 검사 코드](./backend/src/config/database.ts)를 같은 구조로 둔다. 서버에 설치된 설정과 운영 도구가 새 버전에서도 작동하는지 확인한 뒤 WorkBridge만 전환한다.
3. **업데이트 후**에는 [API 상태](https://workbridge.hongsik.blog/api/v1/health)와 로그인, 실시간 연결, 백업·감시 상태를 확인한다. WordPress와 사주 응답도 전환 전과 비교한다.

### 이전 운영 검증 기록 읽기

[WorkBridge 운영 사이트](https://workbridge.hongsik.blog)는 기존 WordPress와 같은 EC2에서 별도 Nginx 가상 호스트, systemd 서비스와 전용 PostgreSQL을 사용한다. [기술 요건 검증서](./backend/docs/verification.md)에 12월 30일 공개 HTTPS 응답과 격리 DB·브라우저 검사를 나눠 기록했다. 아래는 각 배포 시점의 점검 범위다.

- 초기 운영 점검에서는 실제 Codex 분석과 초안 권한 검사, 토스 테스트 카드 1,000원 승인, 납품·검수·모의 정산·상호 후기를 확인했다. 실제 청구와 송금은 없었다.
- 후속 배포에서 백업과 복원을 점검하고 기존 토스 주문을 다시 조회했다. 이때 새 카드 승인이나 환불은 실행하지 않았다.
- 한 계정으로 지원과 직접 의뢰를 할 수 있도록 변경한 뒤에는 Google 인증 화면 진입, 운영 복귀 주소와 취소 시 돌아오는 화면을 확인했다. 이때 새 Google 계정으로 가입을 완료하지는 않았다.

- [초기 운영 기록](./구현계획서.md#보완-전-구현-범위)에는 Google 동의와 세션 생성, PNG 업로드·다운로드, 열람 권한과 90초 서명 주소 만료 점검이 있다. [연동 안내](./backend/docs/external-services.md#4-aws-s3-비공개-포트폴리오)에서 S3 설정을 확인한다. 화면에서는 [내 프로필](https://workbridge.hongsik.blog/me/profile)의 **포트폴리오 → 작업 추가 → 파일**에서 시작한다.

## 검증하기

먼저 확인하려는 동작에 맞춰 명령을 고른다. [루트 실행 설정](./package.json)의 테스트 명령 중 거래·마켓 검사는 [전용 실행기](./backend/scripts/test-trade.mjs)가 임시 PostgreSQL을 준비한 뒤 실행한다. 앱 계정으로 테이블·외래 키·RLS 적용 수와 정책 수를 출력하고 인증 테이블 4개를 제외한 업무 테이블에 RLS가 적용되지 않으면 중단한다.

| 확인하려는 내용 | 루트에서 쓰는 명령 | 검사 범위 |
| --- | --- | --- |
| 함수와 입력 조건 | `npm test` | [Vitest 설정](./vitest.config.ts)에 맞는 기본 검사를 실행한다. [요청 처리](./backend/tests/app.test.ts)와 [서버 시작·종료](./backend/tests/server.test.ts)는 실제 계정이나 DB 없이 검사한다. 별도 환경을 요구하는 통합 검사는 기본 실행에서 건너뛴다. |
| 가입부터 거래 완료·환불까지 | `npm run test:trade` | `test:trade:api`가 성공하면 `test:e2e`를 실행한다. [거래 시나리오](./backend/tests/trade-flow.test.ts)에서 1,000원 승인 후 900원을 정산하는 경우와 전액을 환불하는 경우를 별도 주문으로 확인한다. |
| 서버와 DB | `npm run test:trade:api` | 실제 앱과 임시 DB로 [신고·회원 이력 접근과 동시 처리](./backend/tests/moderation-integration.test.ts), [통계와 원본 거래 대조](./backend/tests/metrics-integration.test.ts), 직접 의뢰의 중복 발송·동시 수락, 문의 참여 권한과 메시지 중복 방지, 이전 버전의 데이터 보존, 견적 생성과 예산 반영, 계약, 결제, Webhook, 환불·정산, 상호 후기를 검사한다. Google·Codex·결제사 응답은 모의로 처리한다. |
| 일반 브라우저 동작 | `npm run test:e2e` | Playwright로 [두 회원의 채팅](./frontend/e2e/inquiry.spec.ts), [직접 의뢰](./frontend/e2e/direct-invitations.spec.ts)의 알림 이동과 탭 간 읽음 동기화, 연결이 끊긴 동안 받은 의뢰 복구, 로그인 만료, 다음 페이지와 거절·취소·만료, [관리자 통계](./frontend/e2e/admin-metrics.spec.ts)의 권한과 기간 비교, [신고 처리와 이용 제한](./frontend/e2e/helpers/admin.ts)을 확인한다. 마켓 전용 화면 검사는 `test:market`에서 따로 실행한다. |
| 마켓과 개인 거래 | `npm run test:market` | [마켓 API](./backend/tests/market-demo.test.ts)와 브라우저 검사가 각각 빈 임시 DB에 [회원 3명과 공고 2건](./backend/tests/market-fixture.ts)을 먼저 준비한다. API 검사에서 문의 전후의 공개 데이터가 같은지 대조하고 공고를 추가해 추천 범위와 10건 제한을 확인한다. 브라우저로 [회원 간 거래](./frontend/e2e/market/member-trades.spec.ts)와 [추천부터 북마크, 개인 지원과 직접 의뢰](./frontend/e2e/market/practice-trades.spec.ts), 카드 실패 후 재시도 안내를 확인한다. |

**외부 인증 범위** — 자동 검사는 실제 Google 계정 동의, 카드사 본인 인증, 토스가 인터넷을 통해 보낸 Webhook의 도착, 외부 결제사에서의 환불 완료까지 확인하지 않는다. [실제 Codex 분석 검사](./backend/docs/external-services.md#로컬-개발)는 로그인한 계정의 사용량을 쓰므로 별도로 실행한다.

아래는 개발 환경 전체를 점검할 때의 순서다. `api:generate`는 [서버 명세](./backend/docs/openapi.json)와 [웹 타입](./frontend/src/generated/api.d.ts)을 다시 쓰고, `build`는 두 앱의 빌드 결과를 만든다.

```powershell
npm run db:validate
npm run api:generate
npm run lint
npm run format:check
npm run typecheck
npm test
npm run test:trade:api
npm run test:market
npm run build
npm run test:e2e
```

- 임시 DB는 프로젝트 밖에서 만든다. [접속 검사](./backend/tests/trade-database.ts)는 PostgreSQL이 `postmaster.pid`에 남긴 프로세스 번호와 시작 시각, `ready` 상태를 확인하고 저장 경로·주소·포트를 대조한다. 서버가 시작 또는 종료 중이거나 파일이 불완전하면 연결을 거부한다. [`cleanRun`](./backend/scripts/test-trade.mjs)은 이번 검사에 사용한 경로와 DB 종료를 확인한 뒤 정리한다. 확인할 수 없을 때는 임시 폴더를 남긴다.
- Playwright는 설치된 Chromium 또는 Chrome을 사용한다. 둘 다 없으면 `npx playwright install chromium`으로 설치한다. 테스트 전용 서버가 `localhost:3101`과 `localhost:4101`에 뜨며, 별도 테스트 DB에 임의 계정과 거래 기록을 만든다. 외부 AI와 실제 PG 호출은 비활성화한다.
- [GitHub Actions 설정](./.github/workflows/verify.yml)은 Linux에서 API 명세 비교, 정적 검사, 기본 테스트와 거래 API 검사를 실행한다. 빌드 후에는 일반 브라우저 검사와 마켓 검사를 순서대로 실행한다. AWS 자동 배포는 포함하지 않는다.
- 빌드한 앱을 검사하려면 `WORKBRIDGE_STANDALONE`을 끄고 빌드 전에 `WORKBRIDGE_E2E=1`, `NEXT_PUBLIC_API_URL=http://localhost:4101`, `API_INTERNAL_URL=http://127.0.0.1:4101`을 설정한다. `npm run build` 후 같은 셸에서 `E2E_USE_BUILD=1`로 `npm run test:e2e` 또는 `npm run test:market`을 실행한다. [Next.js 설정](./frontend/next.config.ts)에 따라 이때 쓰는 폴더는 `frontend/.next-e2e`다. 일반 빌드는 `frontend/.next`만 갱신한다. 검사 모드와 배포 모드를 함께 켜거나 검사 전용 API 주소가 다르면 빌드가 중단된다.

## 파일별 역할 색인

파일을 찾을 때는 아래에서 영역을 고르거나 `Ctrl+F`로 파일명을 검색한다. 표에서 파일명을 클릭하면 소스가 열린다. 예를 들어 `frontend/src/features/projects/` 표의 `components/ProjectCard.tsx`는 [공고 카드 원본](./frontend/src/features/projects/components/ProjectCard.tsx)을 가리킨다.

| 영역 | 파일 수 | 포함하는 범위 |
| --- | ---: | --- |
| [최상위 파일](#최상위-파일) | 13 | 프로젝트 문서, npm 설치와 실행, Git, 코드 작성 규칙과 테스트 설정 |
| [최상위 폴더의 공통 설정](#최상위-폴더) | 3 | GitHub 검사 절차, 커밋 전 검사, VS Code 탐색기 설정 |
| [프런트엔드](#프런트엔드-파일-안내) | 200 | 웹 주소, 기능별 화면과 훅, 공용 도구, 설정과 이미지 |
| [백엔드](#백엔드-파일-안내) | 142 | 서버 시작, 공통 검사, 업무 API, 실시간 통신, 외부 연동, 명세와 설정 |
| [DB 구조와 변경 이력](#db-구조와-변경-이력) | 37 | Prisma 모델, SQL 변경 이력과 DB 종류 설정 |
| [테스트와 운영 도구](#테스트와-운영-도구) | 70 | 두 앱의 별도 검사 폴더, 문서와 스크립트 |

색인에는 **465개 파일**이 있다. 최상위 파일 13개와 공통 설정 폴더 안의 파일 3개, 두 앱의 파일 449개(`frontend` 216개, `backend` 233개)를 합한 수다. 폴더 자체는 파일 수에 포함하지 않는다.

기능 옆에 있는 `*.test.ts`는 해당 기능과 같이 배치했다. 프로젝트에서 관리하는 API 명세와 웹 타입은 포함한다. Git 내부 기록, 설치한 라이브러리, 빌드 결과, Prisma가 생성하는 클라이언트와 비공개 설정은 개별 파일을 세지 않고 [최상위 폴더](#최상위-폴더)와 [자동 생성 파일 안내](#자동으로-만들어지거나-숨겨지는-파일)에서 설명한다.

## 프런트엔드 파일 안내

웹 주소에서 시작해 화면, 기능, 공용 설정 순으로 찾는다. `features/` 안에서는 관심 있는 기능 하나만 골라 열면 된다. 각 표의 파일명은 표 바로 위에 표시한 폴더를 기준으로 읽는다.

- [화면 주소와 공통 틀](#화면-주소와-공통-틀) · [가입과 탐색 주소](#가입과-탐색-주소) · [내 활동과 관리 주소](#내-활동과-관리-주소) · [계약과 결제 주소](#계약과-결제-주소)
- [공통 화면 조각](#공통-화면-조각) · [통신과 공용 데이터](#통신과-공용-데이터) · [로그인과 첫 활동](#로그인과-첫-활동) · [프리랜서 탐색과 공개 프로필](#프리랜서-탐색과-공개-프로필)
- [내 프로필과 작업물](#내-프로필과-작업물) · [공고 검색과 추천 화면](#공고-검색과-추천-화면) · [공고 작성과 관리 화면](#공고-작성과-관리-화면) · [견적 화면](#견적-화면)
- [지원서와 선정 화면](#지원서와-선정-화면) · [직접 의뢰 화면](#직접-의뢰-화면) · [알림 화면](#알림-화면) · [계약과 납품 화면](#계약과-납품-화면)
- [메시지함과 대화 화면](#메시지함과-대화-화면) · [결제창과 거래 내역](#결제창과-거래-내역) · [개인 거래 화면](#개인-거래-화면) · [후기 화면](#후기-화면)
- [통계 화면](#통계-화면) · [신고와 운영 화면](#신고와-운영-화면) · [웹 설정과 이미지](#웹-설정과-이미지)

### 화면 주소와 공통 틀

[`frontend/src/app/`](./frontend/src/app) · 주소를 폴더로 바꾸면 진입 파일이 보인다. `layout.tsx`는 페이지가 바뀌어도 유지되는 바깥 틀을 만들고 `page.tsx`는 주소마다 다른 내용을 채운다.

| 파일 | 역할 |
| --- | --- |
| [`layout.tsx`](./frontend/src/app/layout.tsx) | 모든 페이지에 공통으로 적용할 언어, 글꼴, 문서 제목 형식과 화면 골격을 정의한다. |
| [`providers.tsx`](./frontend/src/app/providers.tsx) | 클라이언트 전용 기능인 조회 캐시, URL 조건 관리와 일시적인 안내 메시지를 한 곳에서 연결한다. |
| [`globals.css`](./frontend/src/app/globals.css) | 화면 전체의 색과 글꼴, 공용 입력 요소와 인쇄 시 숨겨야 할 영역을 지정한다. |
| [`icon.svg`](./frontend/src/app/icon.svg) | 브라우저 탭에서 WorkBridge를 알아볼 수 있도록 Next.js가 사용하는 아이콘이다. |
| [`not-found.tsx`](./frontend/src/app/not-found.tsx) | 일치하는 경로나 자료가 없을 때 사용하는 공통 안내 페이지다. |
| [`freelancers/[id]/error.tsx`](./frontend/src/app/freelancers/%5Bid%5D/error.tsx) | 프로필 조회 중 일시적인 오류가 발생할 때 사용하는 오류 경계다. |
| [`freelancers/[id]/loading.tsx`](./frontend/src/app/freelancers/%5Bid%5D/loading.tsx) | 서버가 프리랜서 공개 정보를 불러오는 동안 표시할 화면이다. |
| [`freelancers/[id]/not-found.tsx`](./frontend/src/app/freelancers/%5Bid%5D/not-found.tsx) | ID가 잘못됐거나 공개된 프로필을 찾지 못한 경우의 안내 화면이다. |

### 가입과 탐색 주소

[`frontend/src/app/`](./frontend/src/app) · 주소의 `[id]`는 실제 공고나 회원 번호가 들어가는 자리다. `[number]`에는 예시 작업의 번호가 들어간다.

| 화면 주소 | 파일 | 여기서 시작하는 일 |
| --- | --- | --- |
| `/` | [`page.tsx`](./frontend/src/app/page.tsx) | 사이트 첫 화면에 프로젝트 탐색을 연결한다. `/projects`도 같은 화면을 사용한다. |
| `/guide` | [`guide/page.tsx`](./frontend/src/app/guide/page.tsx) | 이용 가이드에서 일을 맡기는 과정과 지원해서 일하는 과정을 나란히 설명한다. |
| `/sign-up` | [`sign-up/page.tsx`](./frontend/src/app/sign-up/page.tsx) | 새 회원이 이메일 또는 Google 계정으로 가입하는 진입점이다. |
| `/sign-in` | [`sign-in/page.tsx`](./frontend/src/app/sign-in/page.tsx) | 이메일이나 Google 계정으로 가입한 사용자가 로그인하는 페이지다. |
| `/onboarding` | [`onboarding/page.tsx`](./frontend/src/app/onboarding/page.tsx) | 가입한 사용자가 첫 활동을 정하고 이전 화면으로 복귀할 때 사용하는 페이지다. |
| `/projects` | [`projects/page.tsx`](./frontend/src/app/projects/page.tsx) | `/projects`에서도 홈과 같은 목록을 보여 주도록 `app/page.tsx`의 기본 화면을 다시 내보낸다. |
| `/projects/new` | [`projects/new/page.tsx`](./frontend/src/app/projects/new/page.tsx) | 새 프로젝트의 기본 정보와 일정, 예산, 기술을 입력하는 시작 화면이다. |
| `/projects/[id]` | [`projects/[id]/page.tsx`](./frontend/src/app/projects/%5Bid%5D/page.tsx) | 공고 내용과 모집 상태를 보여 주고 채팅하기·지원·관리를 연결한다. |
| `/projects/[id]/edit` | [`projects/[id]/edit/page.tsx`](./frontend/src/app/projects/%5Bid%5D/edit/page.tsx) | 이미 저장된 공고의 편집 주소를 공통 작성 화면에 연결한다. |
| `/projects/[id]/applicants` | [`projects/[id]/applicants/page.tsx`](./frontend/src/app/projects/%5Bid%5D/applicants/page.tsx) | 공고 작성자가 지원서를 확인하고 선정 또는 거절할 수 있는 화면이다. |
| `/freelancers` | [`freelancers/page.tsx`](./frontend/src/app/freelancers/page.tsx) | 검색어와 보유 기술로 프리랜서를 찾는다. 한 페이지에는 최대 12명까지 표시한다. |
| `/freelancers/[id]` | [`freelancers/[id]/page.tsx`](./frontend/src/app/freelancers/%5Bid%5D/page.tsx) | 공개 프로필과 작업물·평판을 보여 주고 문의와 직접 의뢰를 연결한다. |
| `/clients/[id]` | [`clients/[id]/page.tsx`](./frontend/src/app/clients/%5Bid%5D/page.tsx) | 의뢰인의 회사와 소개, 평점과 받은 후기를 한 페이지에서 제공한다. |
| `/samples/[number]` | [`samples/[number]/page.tsx`](./frontend/src/app/samples/%5Bnumber%5D/page.tsx) | 예시 작업 상세 주소와 실제 공개 프로필의 포트폴리오를 대조해 연결된 작업만 표시한다. |

### 내 활동과 관리 주소

[`frontend/src/app/`](./frontend/src/app) · `me/`는 현재 로그인한 사람의 자료를 불러온다. `admin/`은 운영 권한이 있는 사람이 다른 회원과 거래를 관리하는 곳이다.

| 화면 주소 | 파일 | 여기서 시작하는 일 |
| --- | --- | --- |
| `/me/profile` | [`me/profile/page.tsx`](./frontend/src/app/me/profile/page.tsx) | 이름과 소개, 활동 정보와 작업물을 본인이 편집하는 페이지다. |
| `/me/projects` | [`me/projects/page.tsx`](./frontend/src/app/me/projects/page.tsx) | 직접 작성한 공고를 찾고 수정과 지원자 관리로 이동하는 경로다. |
| `/me/applications` | [`me/applications/page.tsx`](./frontend/src/app/me/applications/page.tsx) | 내 지원 현황에서 제출한 지원서와 선정 결과를 확인하는 경로다. |
| `/me/bookmarks` | [`me/bookmarks/page.tsx`](./frontend/src/app/me/bookmarks/page.tsx) | 사용자가 저장한 공고만 한곳에 모아 보는 주소다. |
| `/me/recommendations` | [`me/recommendations/page.tsx`](./frontend/src/app/me/recommendations/page.tsx) | 기본 프로필이 있는 회원에게 모집 공고를 최대 10건까지 추천 이유와 함께 보여준다. |
| `/invitations` | [`invitations/page.tsx`](./frontend/src/app/invitations/page.tsx) | 직접 의뢰의 처리 순서를 안내하고 주소의 조회 조건이 준비되면 내역을 표시한다. |
| `/notifications` | [`notifications/page.tsx`](./frontend/src/app/notifications/page.tsx) | 헤더에서 알림 전체 보기로 이동했을 때 도착하는 페이지다. |
| `/messages` | [`messages/page.tsx`](./frontend/src/app/messages/page.tsx) | 내 문의와 계약 대화를 최근 메시지순으로 모은다. |
| `/messages/[id]` | [`messages/[id]/page.tsx`](./frontend/src/app/messages/%5Bid%5D/page.tsx) | 주소에서 문의 번호를 읽어 해당 대화 화면을 연다. |
| `/me/earnings` | [`me/earnings/page.tsx`](./frontend/src/app/me/earnings/page.tsx) | 일한 사람의 입장에서 대금 보관과 수수료, 확정 수익을 확인하는 화면이다. |
| `/me/payments` | [`me/payments/page.tsx`](./frontend/src/app/me/payments/page.tsx) | 일을 맡긴 사람의 승인액, 환불액과 순지출을 확인하는 화면이다. |
| `/me/reports` | [`me/reports/page.tsx`](./frontend/src/app/me/reports/page.tsx) | 본인이 제출한 신고의 처리 현황을 확인하는 경로다. |
| `/admin` | [`admin/page.tsx`](./frontend/src/app/admin/page.tsx) | 관리자가 회원·공고·거래 현황을 확인하는 시작점이다. 통계 조회에는 `METRICS` 권한이 필요하다. |
| `/admin/members` | [`admin/members/page.tsx`](./frontend/src/app/admin/members/page.tsx) | 회원 관리 주소에서 운영 담당자가 이용 상태를 확인할 수 있는 목록을 연다. |
| `/admin/reports` | [`admin/reports/page.tsx`](./frontend/src/app/admin/reports/page.tsx) | 접수된 신고를 검토하고 처리 이력을 확인하는 화면의 시작점이다. |
| `/admin/settlements` | [`admin/settlements/page.tsx`](./frontend/src/app/admin/settlements/page.tsx) | 보관액과 환불 또는 정산 결과를 주문 단위로 대조하는 화면의 시작점이다. |

### 계약과 결제 주소

[`frontend/src/app/`](./frontend/src/app) · 주소 중간의 `orders/` 유무로 개인 거래를 구분한다. 결제창에서 돌아오는 주소도 거래 방식에 따라 달라진다.

| 화면 주소 | 파일 | 여기서 시작하는 일 |
| --- | --- | --- |
| `/contracts` | [`contracts/page.tsx`](./frontend/src/app/contracts/page.tsx) | 진행 중이거나 끝난 거래를 찾아 계약서를 확인하고 서명 후 PDF를 내려받는 내 계약 화면이다. |
| `/contracts/[id]` | [`contracts/[id]/page.tsx`](./frontend/src/app/contracts/%5Bid%5D/page.tsx) | 주소의 계약 번호를 읽어 협상과 서명, 작업 진행을 확인하는 상세 화면을 연다. |
| `/contracts/[id]/payment` | [`contracts/[id]/payment/page.tsx`](./frontend/src/app/contracts/%5Bid%5D/payment/page.tsx) | 양측이 서명한 계약에서 의뢰인이 결제를 시작하는 화면을 연다. |
| `/payments/success` | [`payments/success/page.tsx`](./frontend/src/app/payments/success/page.tsx) | 결제창이 성공 주소로 이동했을 때 주문과 승인 여부를 확인하는 페이지다. |
| `/payments/fail` | [`payments/fail/page.tsx`](./frontend/src/app/payments/fail/page.tsx) | 승인 실패와 사용자가 창을 닫은 경우를 구분해 다시 시도할 위치를 안내한다. |
| `/contracts/orders` | [`contracts/orders/page.tsx`](./frontend/src/app/contracts/orders/page.tsx) | 기존 개인 거래 목록 주소로 들어오면 내 계약 목록(`/contracts`)으로 이동한다. |
| `/contracts/orders/[id]` | [`contracts/orders/[id]/page.tsx`](./frontend/src/app/contracts/orders/%5Bid%5D/page.tsx) | 개인 거래의 단계를 다시 열 수 있는 상세 페이지다. 검색 엔진의 색인 대상에서 제외한다. |
| `/contracts/orders/[id]/success` | [`contracts/orders/[id]/success/page.tsx`](./frontend/src/app/contracts/orders/%5Bid%5D/success/page.tsx) | 개인 거래 결제창에서 돌아온 뒤 주문 결과를 확인하는 페이지다. |
| `/contracts/orders/[id]/fail` | [`contracts/orders/[id]/fail/page.tsx`](./frontend/src/app/contracts/orders/%5Bid%5D/fail/page.tsx) | 개인 거래의 결제를 끝내지 못한 경우 사용자가 돌아갈 안전한 경로를 제공한다. |

### 공통 화면 조각

[`frontend/src/components/`](./frontend/src/components) · `layout/`은 사이트의 공통 배치, `ui/`는 기본 조작 요소, `common/`은 여러 기능이 공유하는 입력·확인·오류 표시를 맡는다.

| 파일 | 역할 |
| --- | --- |
| [`layout/Header.tsx`](./frontend/src/components/layout/Header.tsx) | 로그인 여부와 권한, 화면 너비에 맞춰 상단 메뉴와 메시지함, 알림, 공고 작성 동선을 구성한다. |
| [`layout/Brand.tsx`](./frontend/src/components/layout/Brand.tsx) | 상단에 표시하는 WorkBridge 이름과 벡터 로고를 하나의 홈 링크로 구성한다. |
| [`ui/button.tsx`](./frontend/src/components/ui/button.tsx) | 버튼의 크기와 시각적 변형, 키보드 포커스 스타일을 공통으로 정의한다. |
| [`common/AccessGate.tsx`](./frontend/src/components/common/AccessGate.tsx) | 회원 전용 영역에 들어갈 때 현재 세션과 최초 프로필 설정 여부를 확인하는 공통 컴포넌트다. |
| [`common/FormField.tsx`](./frontend/src/components/common/FormField.tsx) | 입력란마다 반복하는 항목명과 안내, 오류 메시지의 배치를 통일한다. |
| [`common/ConfirmDialog.tsx`](./frontend/src/components/common/ConfirmDialog.tsx) | 중요한 동작을 진행하거나 취소하기 전에 같은 방식으로 확인받는 대화상자다. |
| [`common/EmptyState.tsx`](./frontend/src/components/common/EmptyState.tsx) | 조회에 성공했지만 보여줄 항목이 없을 때의 공통 안내 영역이다. |
| [`common/LoadingSkeleton.tsx`](./frontend/src/components/common/LoadingSkeleton.tsx) | 데이터를 기다리는 동안 비어 있는 화면 대신 보여줄 공통 로딩 표시다. |
| [`common/ErrorMessage.tsx`](./frontend/src/components/common/ErrorMessage.tsx) | 요청 실패와 복구 방법을 페이지마다 일관된 형태로 알린다. |

### 통신과 공용 데이터

[`frontend/src/`](./frontend/src) · `lib/`는 통신과 공용 도구, `stores/`는 화면에서 공유하는 상태, `constants/`는 고정된 값, `utils/`는 작은 변환 함수, `generated/`는 명세에서 만든 타입을 담는다.

| 파일 | 역할 |
| --- | --- |
| [`lib/api.ts`](./frontend/src/lib/api.ts) | 서버 렌더링과 브라우저의 API 주소를 구분하고 요청 옵션과 실패 응답을 통일한다. |
| [`generated/api.d.ts`](./frontend/src/generated/api.d.ts) | 서버 명세에서 생성한 경로와 자료형이다. Google 로그인 실패 시 복귀 주소 `errorCallbackURL`은 선택 입력이다. 상태 확인의 503 응답, 작업물 등록 방식, 후기의 `targetRole`과 태그, 공고 검색 조건, 개인 거래의 계약서 PDF·승인·재조회 응답, 계약의 `needsCheck`, 결제 내역의 `canRequestRefund`와 `canProcessRefund`, 견적, 직접 의뢰, 통계 등을 화면 코드에서 검사한다. |
| [`lib/auth-client.ts`](./frontend/src/lib/auth-client.ts) | 브라우저에서 이메일과 Google 인증, 세션 확인과 로그아웃에 사용할 Better Auth 클라이언트를 만든다. |
| [`lib/realtime-query.ts`](./frontend/src/lib/realtime-query.ts) | 알림·메시지함·대화에서 첫 응답과 새 이벤트가 겹치면 다시 조회한다. 401·403·404 응답은 해당 조회의 이전 결과만 지우고 401·403이면 회원 상태도 확인한다. |
| [`lib/realtime-query.test.ts`](./frontend/src/lib/realtime-query.test.ts) | 재접속과 지연된 응답, 계정별 자료 분리, 접근 거절과 일시적인 오류 뒤의 재시도를 검사한다. |
| [`lib/useHealth.ts`](./frontend/src/lib/useHealth.ts) | 서버 설정에 맞게 화면에서 견적과 업로드, 결제 기능을 사용할 수 있는지 확인한다. |
| [`lib/utils.ts`](./frontend/src/lib/utils.ts) | 조건에 맞는 CSS 클래스 선택과 Tailwind 스타일 충돌 처리를 한 곳에서 수행한다. |
| [`stores/navigation.ts`](./frontend/src/stores/navigation.ts) | 상단 메뉴를 여는 버튼과 메뉴 안의 이동 링크가 모바일 메뉴 상태를 공유한다. |
| [`constants/projects.ts`](./frontend/src/constants/projects.ts) | 공고 작성과 탐색에서 같은 항목을 같은 순서로 표시하도록 프로젝트 분야 일곱 가지를 정의한다. |
| [`utils/currency.ts`](./frontend/src/utils/currency.ts) | `formatCurrency`가 프로필 시급, 공고 예산, 견적, 제안, 결제·정산과 통계 금액에 천 단위 구분 기호와 원을 붙인다. 금액 계산은 각 기능에서 맡는다. |
| [`utils/demo.ts`](./frontend/src/utils/demo.ts) | 기존 마켓 자료를 구별하고 공고 설명의 일부 표현만 화면 표시용으로 다듬는다. |

### 로그인과 첫 활동

[`frontend/src/features/auth/`](./frontend/src/features/auth) · 가입과 로그인은 한 폼을 사용한다. 인증 전 보던 화면으로 어떻게 돌아오는지는 `redirect.ts`에서 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`AuthForm.tsx`](./frontend/src/features/auth/AuthForm.tsx) | 이메일과 Google 인증을 한 화면에서 시작하고 인증 후 돌아갈 경로를 전달한다. |
| [`redirect.ts`](./frontend/src/features/auth/redirect.ts) | 인증 전 보고 있던 경로를 검증해 전달하고 복귀할 곳이 없을 때 시작 화면을 고른다. |
| [`Onboarding.tsx`](./frontend/src/features/auth/Onboarding.tsx) | 처음 방문한 회원의 기본 활동을 저장하고 다음에 열 화면을 결정한다. |
| [`roles.ts`](./frontend/src/features/auth/roles.ts) | 게시와 지원에 필요한 프로필 항목을 활동별로 구분한다. |
| [`useMe.ts`](./frontend/src/features/auth/useMe.ts) | 여러 화면이 공유하는 내 정보 조회 결과와 첫 렌더링의 대기 상태를 관리한다. |
| [`redirect.test.ts`](./frontend/src/features/auth/redirect.test.ts) | 인증 후 외부 주소로 빠져나가지 않고 원래 검색 조건도 잃지 않는지 검사한다. |

### 프리랜서 탐색과 공개 프로필

[`frontend/src/features/profile/`](./frontend/src/features/profile) · `components/`에서 목록과 상세 화면을 찾고 `hooks/`에서 검색 조건과 조회 결과를 따라간다. 공개용 정보와 본인용 정보는 필드가 다르다.

| 파일 | 역할 |
| --- | --- |
| [`components/FreelancerSearch.tsx`](./frontend/src/features/profile/components/FreelancerSearch.tsx) | 검색어와 보유 기술 조건을 받아 프리랜서 카드와 페이지 이동 버튼을 배치한다. |
| [`hooks/useFreelancers.ts`](./frontend/src/features/profile/hooks/useFreelancers.ts) | 검색어, 기술 필터, 페이지 번호를 URL과 동기화하고 조건에 맞는 프리랜서 목록을 요청한다. |
| [`components/FreelancerCard.tsx`](./frontend/src/features/profile/components/FreelancerCard.tsx) | 검색 결과 한 건을 공개 프로필로 연결되는 카드로 만든다. |
| [`components/FreelancerProfile.tsx`](./frontend/src/features/profile/components/FreelancerProfile.tsx) | 프리랜서의 경력·시간당 단가·작업물·평판을 보여 주며, 채팅하기와 직접 의뢰를 따로 제공한다. |
| [`components/ProfileDetails.tsx`](./frontend/src/features/profile/components/ProfileDetails.tsx) | 검색 카드와 프로필 상세에서 별점과 보유 기술을 일관된 형식으로 표시한다. |
| [`components/ProfileInitial.tsx`](./frontend/src/features/profile/components/ProfileInitial.tsx) | 검색 카드와 프로필 제목 옆에 표시할 사진이나 이름 첫 글자를 결정한다. |
| [`components/PortfolioLink.tsx`](./frontend/src/features/profile/components/PortfolioLink.tsx) | 공개 프로필과 내 작업 목록에서 같은 방식으로 포트폴리오를 열 수 있게 한다. |
| [`portfolioSamples.ts`](./frontend/src/features/profile/portfolioSamples.ts) | 시연용 작업 번호를 키로 삼아 작업마다 보여 줄 예시 문단을 순서대로 보관한다. |
| [`profile.types.ts`](./frontend/src/features/profile/profile.types.ts) | OpenAPI 응답에서 목록·상세·작업·후기 타입을 가져오고 검색 조건의 모양을 정한다. |

### 내 프로필과 작업물

[`frontend/src/features/profile/`](./frontend/src/features/profile) · 공개 범위와 입력 규칙을 보려면 `components/`의 폼에서 시작해 검증 규칙과 `hooks/`의 저장 처리로 이동한다.

| 파일 | 역할 |
| --- | --- |
| [`components/MyProfile.tsx`](./frontend/src/features/profile/components/MyProfile.tsx) | 로그인한 회원의 프로필을 전체 편집 화면이나 활동별 보완 화면으로 구성한다. |
| [`components/ProfileForm.tsx`](./frontend/src/features/profile/components/ProfileForm.tsx) | 저장된 프로필을 폼에 불러오고 선택한 활동에 해당하는 정보만 검증 결과에서 골라 저장한다. |
| [`components/RoleFields.tsx`](./frontend/src/features/profile/components/RoleFields.tsx) | 활동에 따라 달라지는 프로필 입력란과 각 항목의 오류 메시지를 관리한다. |
| [`components/AvatarUpload.tsx`](./frontend/src/features/profile/components/AvatarUpload.tsx) | 사진을 선택하면 곧바로 업로드하고 저장한 사진이 내 프로필과 검색 목록에 반영되도록 한다. |
| [`components/PortfolioManager.tsx`](./frontend/src/features/profile/components/PortfolioManager.tsx) | 내 작업 목록에 새 작업을 추가하고 각 작업의 공개 범위를 바꿀 수 있게 한다. |
| [`components/PortfolioForm.tsx`](./frontend/src/features/profile/components/PortfolioForm.tsx) | 링크 또는 파일로 작업을 등록하고 각 작업의 공개 여부를 선택할 수 있게 한다. |
| [`components/ProfileReminder.tsx`](./frontend/src/features/profile/components/ProfileReminder.tsx) | 공고나 지원서를 작성하던 화면을 유지하면서 필수 프로필 정보를 보완하도록 돕는다. |
| [`components/MissingProfileFields.tsx`](./frontend/src/features/profile/components/MissingProfileFields.tsx) | 공고를 올리거나 지원하기 전에 추가로 필요한 프로필 정보를 안내한다. |
| [`profile.fields.ts`](./frontend/src/features/profile/profile.fields.ts) | 서버의 프로필과 편집 폼 사이에서 숫자, 기술 목록, 직접 입력한 사업 분야를 변환한다. |
| [`profile.schema.ts`](./frontend/src/features/profile/profile.schema.ts) | 프로필과 작업 등록 폼의 입력 규칙을 정의하고 선택한 등록 방식에 맞는 전송 본문을 만든다. |
| [`hooks/useProfileActions.ts`](./frontend/src/features/profile/hooks/useProfileActions.ts) | 프로필과 포트폴리오를 저장한 뒤 변경 사항이 관련 화면에도 반영되도록 한다. |
| [`profile.api.ts`](./frontend/src/features/profile/profile.api.ts) | 프리랜서 공개 정보 조회와 로그인한 회원의 프로필·포트폴리오 변경 요청을 보낸다. |
| [`profile.fields.test.ts`](./frontend/src/features/profile/profile.fields.test.ts) | 프로필을 편집한 뒤 저장 요청으로 변환할 때 다른 활동의 정보나 직접 입력한 값이 유실되지 않는지 검사한다. |
| [`profile.schema.test.ts`](./frontend/src/features/profile/profile.schema.test.ts) | 기술명 정리와 길이 제한, 포트폴리오 등록 방식별 검증과 실제 전송 항목을 검사한다. |

### 공고 검색과 추천 화면

[`frontend/src/features/projects/`](./frontend/src/features/projects) · `components/`는 화면의 각 부분을 그린다. `hooks/`는 검색 조건과 데이터 조회를 맡고 `manage/`는 직접 작성한 공고와 상세 화면을 다룬다.

| 파일 | 역할 |
| --- | --- |
| [`components/ExploreProjects.tsx`](./frontend/src/features/projects/components/ExploreProjects.tsx) | 검색창, 분야 선택, 상세 필터와 공고 목록을 한 화면에 연결한다. |
| [`components/ProjectHero.tsx`](./frontend/src/features/projects/components/ProjectHero.tsx) | 검색어를 목록으로 넘긴다. 같은 [다리 그림](./frontend/public/bridge.png)을 작은 화면에서는 검색창 위에, 큰 화면에서는 오른쪽에 배치한다. |
| [`components/ProjectFilter.tsx`](./frontend/src/features/projects/components/ProjectFilter.tsx) | 모집 상태, 마감일 범위, 필요 기술과 예산을 고르는 필터 창을 제공한다. |
| [`hooks/useProjects.ts`](./frontend/src/features/projects/hooks/useProjects.ts) | 공유 주소의 공백 예산과 0원을 구분하고 검색·정렬 조건에 맞는 공고를 10건씩 가져온다. |
| [`components/ProjectList.tsx`](./frontend/src/features/projects/components/ProjectList.tsx) | 탐색, 관심 목록과 추천 화면이 같은 카드 배치를 사용하도록 한다. |
| [`components/ProjectCard.tsx`](./frontend/src/features/projects/components/ProjectCard.tsx) | 공고 일정과 예산, 지원자 수, 추천 이유와 상세 링크를 표시한다. 마감 시각이 지났거나 잘못된 경우 남은 일수를 계산하지 않는다. |
| [`components/ProjectStatusBadge.tsx`](./frontend/src/features/projects/components/ProjectStatusBadge.tsx) | 공고의 각 상태에 쓸 한국어 이름과 색상을 한곳에 정의한다. |
| [`manage/ProjectDetail.tsx`](./frontend/src/features/projects/manage/ProjectDetail.tsx) | 공고 상세에서 본인 공고 관리, 모집 중인 공고 문의, 지원, 개인 거래 동선을 구분한다. |
| [`manage/useProject.ts`](./frontend/src/features/projects/manage/useProject.ts) | 공고 상세 조회와 공고 변경 후 관련 목록을 다시 불러오는 작업을 한곳에 모은다. |
| [`components/BookmarkButton.tsx`](./frontend/src/features/projects/components/BookmarkButton.tsx) | 회원 확인 중에는 중복 조작을 막고 실패하면 재시도할 수 있다. 저장·해제 후 탐색, 상세, 연관 공고, 북마크와 추천 목록을 갱신한다. |
| [`components/SavedProjects.tsx`](./frontend/src/features/projects/components/SavedProjects.tsx) | 맞춤 추천과 북마크를 같은 목록에 표시하되 각 화면의 제목과 안내 문구를 구분한다. |
| [`components/RelatedProjects.tsx`](./frontend/src/features/projects/components/RelatedProjects.tsx) | 현재 공고의 상세 화면에 함께 살펴볼 만한 다른 공고를 연결한다. |
| [`project.types.ts`](./frontend/src/features/projects/project.types.ts) | 생성된 OpenAPI 명세에서 공고와 지원서 타입을 가져와 관련 화면에서 같은 응답 구조를 참조하게 한다. |

### 공고 작성과 관리 화면

[`frontend/src/features/projects/manage/`](./frontend/src/features/projects/manage) · 입력창의 배치는 `ProjectInputs`, 다음 단계로 넘어갈 조건은 `useProjectForm`과 입력 규칙, 실제 요청은 `project.api.ts`에서 찾는다.

| 파일 | 역할 |
| --- | --- |
| [`MyProjects.tsx`](./frontend/src/features/projects/manage/MyProjects.tsx) | 내가 등록한 공고를 한곳에서 보고 이어 쓰기, 지원자 검토, 계약 확인으로 이동하게 한다. |
| [`OwnerActions.tsx`](./frontend/src/features/projects/manage/OwnerActions.tsx) | 공고 작성자가 게시, 예약, 마감과 삭제를 선택할 때 영향을 설명하고 확인을 받는다. |
| [`ProjectEditor.tsx`](./frontend/src/features/projects/manage/ProjectEditor.tsx) | 새 공고와 기존 공고가 같은 입력 폼을 쓰도록 하고 편집 가능 여부를 먼저 확인한다. |
| [`ProjectForm.tsx`](./frontend/src/features/projects/manage/ProjectForm.tsx) | 저장된 초안의 마지막 단계에서 견적을 연다. 분석과 예산 반영 중에는 중복 저장·게시와 단계 이동을 막는다. |
| [`ProjectInputs.tsx`](./frontend/src/features/projects/manage/ProjectInputs.tsx) | 공고의 기본 정보, 예산과 일정, 기술과 경력 입력란을 단계별로 배치한다. |
| [`useProjectForm.ts`](./frontend/src/features/projects/manage/useProjectForm.ts) | 작성 단계 이동과 오류 위치 안내, 초안 저장과 게시, 견적 반영 뒤의 버전 관리를 담당한다. |
| [`project.schema.ts`](./frontend/src/features/projects/manage/project.schema.ts) | 단계별 입력을 검사하고 한국 날짜와 기술 목록을 API 형식으로 변환한 뒤 게시 요건을 확인한다. |
| [`project.api.ts`](./frontend/src/features/projects/manage/project.api.ts) | 공고 상세와 내 공고 목록을 조회하고 초안 생성부터 게시·마감·삭제까지의 변경 요청을 보낸다. |
| [`project.format.ts`](./frontend/src/features/projects/manage/project.format.ts) | 공고의 날짜를 한국 시각으로 표시한다. 모집 중인 공고도 마감 시각 직전까지만 지원할 수 있다. 잘못된 날짜는 확인이 필요하다고 표시한다. |
| [`project.schema.test.ts`](./frontend/src/features/projects/manage/project.schema.test.ts) | 초안과 게시 조건, 기술명 중복 제거, 한국 날짜 변환, 마감 전후와 마감 정각, 잘못된 날짜와 조기 마감을 검사한다. |

### 견적 화면

[`frontend/src/features/estimates/`](./frontend/src/features/estimates) · `components/`에 있는 견적 화면에서 작업 범위를 확인하고 분석 요청과 예산 반영 요청을 따로 보낸다.

| 파일 | 역할 |
| --- | --- |
| [`components/EstimatePanel.tsx`](./frontend/src/features/estimates/components/EstimatePanel.tsx) | 작업별 수량과 단위를 검토하고 분석을 요청한다. 실패 시 재시도, 초안 변경 시 새로 읽기, 비활성화 시 직접 입력을 안내한다. |
| [`components/EstimateHistory.tsx`](./frontend/src/features/estimates/components/EstimateHistory.tsx) | 견적을 10건씩 불러온다. 선택한 견적을 이번 분석 또는 다른 이력과 비교하고 같은 버전의 미반영 견적만 적용한다. |
| [`components/EstimateReport.tsx`](./frontend/src/features/estimates/components/EstimateReport.tsx) | 항목별 설명·근거·수량과 금액, 합계와 현재 예산 차이를 보여 준다. 단가와 소계에는 이력과 같은 원화 표시 함수를 쓴다. 옛 기록에 없는 단위나 설명은 지어내지 않는다. |
| [`estimate.api.ts`](./frontend/src/features/estimates/estimate.api.ts) | 작업 미리보기 응답에서 화면에 필요한 작업 항목 타입을 제공하고 분석·이력 목록·상세와 예산 반영을 요청한다. 다음 이력은 이전 응답의 `nextCursor`로 읽는다. |

### 지원서와 선정 화면

[`frontend/src/features/applications/`](./frontend/src/features/applications) · 지원자가 쓰는 폼과 작성자가 읽는 지원자 목록을 함께 둔다. 한쪽의 결정이 다른 쪽에 어떤 상태로 보이는지 비교하기 좋다.

| 파일 | 역할 |
| --- | --- |
| [`ApplicationForm.tsx`](./frontend/src/features/applications/ApplicationForm.tsx) | 공고 상세에서 기존 지원 여부를 확인한 뒤 제안서 입력과 제출을 진행한다. |
| [`application.schema.ts`](./frontend/src/features/applications/application.schema.ts) | 지원 폼이 제출 전에 검사할 금액, 기간, 본문의 기준과 오류 문구를 정의한다. |
| [`application.api.ts`](./frontend/src/features/applications/application.api.ts) | 공고 ID로 보내는 등록·조회 요청과 지원서 ID로 보내는 결정 요청을 구분한다. |
| [`MyApplications.tsx`](./frontend/src/features/applications/MyApplications.tsx) | 내가 보낸 지원서와 개인 거래 내역에서 해당 공고와 계약을 다시 열 수 있게 한다. |
| [`useApplications.ts`](./frontend/src/features/applications/useApplications.ts) | 내 지원 내역과 공고에 접수된 지원서를 서로 다른 키로 캐시한다. |
| [`Applicants.tsx`](./frontend/src/features/applications/Applicants.tsx) | 공고 상세에서 들어온 사용자가 작성자인지 확인한 뒤 지원자 조회를 시작한다. |
| [`ApplicantList.tsx`](./frontend/src/features/applications/ApplicantList.tsx) | 의뢰인이 지원 조건을 비교하고 개별 지원서를 검토할 수 있도록 목록을 구성한다. |
| [`ApplicantDecision.tsx`](./frontend/src/features/applications/ApplicantDecision.tsx) | 검토 중인 지원자에게 먼저 연락할 수 있다. 수락·거절 전에 확인을 받고 수락하면 계약 화면으로 연결한다. |
| [`ApplicationStatusBadge.tsx`](./frontend/src/features/applications/ApplicationStatusBadge.tsx) | 지원자와 의뢰인이 같은 의미와 색으로 지원 상태를 읽도록 표시 규칙을 공유한다. |
| [`application.schema.test.ts`](./frontend/src/features/applications/application.schema.test.ts) | 제안문 공백 처리와 금액·기간·본문의 입력 한계를 검사한다. |

### 직접 의뢰 화면

[`frontend/src/features/direct-invitations/`](./frontend/src/features/direct-invitations) · 프리랜서의 공개 프로필에서 의뢰를 보내고 받은 쪽이 제안을 검토한다.

| 파일 | 역할 |
| --- | --- |
| [`DirectInviteButton.tsx`](./frontend/src/features/direct-invitations/DirectInviteButton.tsx) | 선택한 공고의 버전과 의뢰문을 따로 보관한다. 조건이 바뀌면 재선택을 안내하고 발송 후 내역으로 이동한다. |
| [`InvitationList.tsx`](./frontend/src/features/direct-invitations/InvitationList.tsx) | 주소에 보관한 방향·상태로 내역을 10건씩 읽고, 알림이나 30초 주기로 갱신한다. |
| [`InvitationCard.tsx`](./frontend/src/features/direct-invitations/InvitationCard.tsx) | 상대 이름·상태·만료 사유를 표시한다. 응답을 확인받고 수락하면 협상할 계약으로 이동한다. |
| [`InvitationTerms.tsx`](./frontend/src/features/direct-invitations/InvitationTerms.tsx) | 발송과 응답 화면에 공고 버전, 원화 예산, 기간과 한국 시각 기준 마감을 같은 형식으로 표시한다. |

### 알림 화면

[`frontend/src/features/notifications/`](./frontend/src/features/notifications) · 헤더의 종과 전체 알림 화면이 같은 자료를 읽는다. 새 알림이 올 때와 읽음 처리가 끝날 때의 갱신 과정을 따라간다.

| 파일 | 역할 |
| --- | --- |
| [`NotificationBell.tsx`](./frontend/src/features/notifications/NotificationBell.tsx) | 로그인한 회원에게 알림함 링크와 읽지 않은 알림 수를 표시한다. |
| [`NotificationInbox.tsx`](./frontend/src/features/notifications/NotificationInbox.tsx) | 읽음에 성공하면 응답에 있는 화면을 연다. 후기 알림은 다시 눌러도 최신 주소를 확인한다. 실패하면 목록과 로그인 상태를 다시 확인한다. |
| [`useNotifications.ts`](./frontend/src/features/notifications/useNotifications.ts) | 알림과 채팅 이벤트를 구분하고 재접속 때 목록을 복구한다. 공통 조회 함수로 첫 응답보다 먼저 온 변경을 반영하고 접근이 거절된 목록을 비운다. |
| [`notification.api.ts`](./frontend/src/features/notifications/notification.api.ts) | 알림 목록을 가져오고 개별·일괄 읽음을 요청한다. 개별 읽음은 최신 이동 주소를 포함한 알림 한 건을 반환한다. |
| [`notification.utils.ts`](./frontend/src/features/notifications/notification.utils.ts) | 페이지 사이에 겹친 알림을 정리하고 직접 의뢰 목록 등 허용된 내부 경로를 판별한다. |
| [`notification.utils.test.ts`](./frontend/src/features/notifications/notification.utils.test.ts) | 페이지 경계의 중복 제거, 의뢰 목록 이동과 임의 하위 경로·외부 주소 차단을 검증한다. |

### 계약과 납품 화면

[`frontend/src/features/contracts/`](./frontend/src/features/contracts) · `components/`는 제안·계약서·작업·검수 화면을 구분한다. `hooks/`에서 계약을 읽거나 최신 상태로 갱신하는 흐름을 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`components/ContractList.tsx`](./frontend/src/features/contracts/components/ContractList.tsx) | 프로젝트·상대방·금액을 보여 준다. 회원 간 계약의 진행 상태에 따라 계약서 확인과 PDF 다운로드를 제공한다. |
| [`components/ContractActions.tsx`](./frontend/src/features/contracts/components/ContractActions.tsx) | 목록의 각 버튼에 프로젝트 제목을 연결하고 계약서를 열면 문서 제목으로 키보드 초점을 옮긴다. PDF를 저장할 때 파일 이름에 거래 번호를 붙인다. |
| [`components/ContractDetails.tsx`](./frontend/src/features/contracts/components/ContractDetails.tsx) | 계약 상세의 진입점으로 현재 단계에 필요한 작업과 대화, 결제 요약을 한곳에 배치한다. |
| [`components/Offers.tsx`](./frontend/src/features/contracts/components/Offers.tsx) | 최신 제안을 보여 주고 응답 가능 여부에 따라 수락과 거절을 구분한다. 새 조건 입력과 이전 협상 기록도 제공한다. |
| [`components/EndNegotiation.tsx`](./frontend/src/features/contracts/components/EndNegotiation.tsx) | 현재 선정만 끝내는 협상 종료와 공고 전체를 취소하는 작업을 분리한다. |
| [`components/ContractDocument.tsx`](./frontend/src/features/contracts/components/ContractDocument.tsx) | 현재 문안과 서명자 이름·시각을 표시한다. 자필 서명과 인쇄를 지원하며, 두 서명이 있으면 공통 계약서 제목 옆에 PDF 버튼을 표시한다. |
| [`components/WorkProgress.tsx`](./frontend/src/features/contracts/components/WorkProgress.tsx) | 작업 완료율과 메모를 납품·검수 절차와 별도로 기록하고 보여 준다. |
| [`components/Delivery.tsx`](./frontend/src/features/contracts/components/Delivery.tsx) | 제출 이력과 정산 내역을 보여 준다. 환불 중이거나 보관액 확인이 필요하면 작업 입력과 최신본 검수를 중단한다. |
| [`components/DeliveryReview.tsx`](./frontend/src/features/contracts/components/DeliveryReview.tsx) | 의뢰인이 납품본을 확인하고 수정을 요청하거나 정산을 승인하도록 돕는다. |
| [`hooks/useContracts.ts`](./frontend/src/features/contracts/hooks/useContracts.ts) | 목록·상세 조회에 필요한 세션 확인과 변경 후 관련 화면 갱신을 공유한다. |
| [`contract.api.ts`](./frontend/src/features/contracts/contract.api.ts) | 계약 조회와 제안·서명 요청을 보낸다. 거래 종류에 맞는 주소에서 PDF를 받고 파일 형식과 시작·끝 표시를 검사한다. |
| [`contract.schema.ts`](./frontend/src/features/contracts/contract.schema.ts) | 협상 조건과 서명 동의, 결과물 제출 폼의 입력 규칙과 검증 후 타입을 정의한다. |
| [`offer.rules.ts`](./frontend/src/features/contracts/offer.rules.ts) | `getOfferActions`가 계약 단계와 버전, 제안의 작성자·결정 여부·금액을 확인한다. 상대방만 미결정 최신 제안에 응답하며 수락에는 새 제안과 같은 금액 기준을 쓴다. |
| [`offer.rules.test.ts`](./frontend/src/features/contracts/offer.rules.test.ts) | 최소 100원과 최대 10억 원 전후의 수락·거절, 본인 제안, 지난 버전과 이미 결정된 제안을 검사한다. |
| [`contract.types.ts`](./frontend/src/features/contracts/contract.types.ts) | 계약과 주문의 API 타입을 가져와 화면에서 쓸 상태 이름과 한국 날짜·시각 변환을 제공한다. |

### 메시지함과 대화 화면

[`frontend/src/features/chat/`](./frontend/src/features/chat) · 상단 메시지함과 문의 시작 버튼을 찾고, 대화 목록을 읽는 훅과 메시지 작성·표시를 차례로 본다. 계약 대화에서는 금액과 조건도 제안할 수 있다.

| 파일 | 역할 |
| --- | --- |
| [`InquiryButton.tsx`](./frontend/src/features/chat/InquiryButton.tsx) | 공고·프로필·지원자 세 화면에서 문의를 열고 로그인이나 프로필 등록이 필요하면 안내한다. |
| [`Inbox.tsx`](./frontend/src/features/chat/Inbox.tsx) | 헤더의 메시지함 링크와 숫자, 상대방과 마지막 메시지를 보여 주는 대화 목록을 그린다. |
| [`useChat.ts`](./frontend/src/features/chat/useChat.ts) | 회원별로 메시지함과 대화를 다시 읽고 화면에 보인 마지막 순번까지 읽음 처리한다. 접근이 거절된 대화는 표시하지 않는다. |
| [`ContractChat.tsx`](./frontend/src/features/chat/ContractChat.tsx) | 문의와 계약 대화가 메시지 목록과 입력창을 공유한다. 말풍선에 현재 회원 번호를 전달하고 계약 대화에서만 조건 제안을 연결한다. |
| [`MessageForm.tsx`](./frontend/src/features/chat/MessageForm.tsx) | 문의 또는 계약 메시지와 첨부를 보내고, 같은 내용을 재전송할 때 요청 ID를 유지한다. |
| [`MessageBubble.tsx`](./frontend/src/features/chat/MessageBubble.tsx) | 발신자와 읽음 상태, 본문과 첨부를 말풍선에 표시한다. 연결된 제안의 작성자를 확인해 계약 화면과 같은 응답을 제공한다. |
| [`chat.api.ts`](./frontend/src/features/chat/chat.api.ts) | 문의 시작과 메시지 조회·전송·읽음 API를 호출한다. 문의 번호와 계약 번호에 맞는 경로를 구분한다. |

### 결제창과 거래 내역

[`frontend/src/features/payments/`](./frontend/src/features/payments) · `components/`는 결제 시작과 결과 표시, `ledger/`는 여러 거래의 내역 조회와 환불 요청·처리를 맡는다.

| 파일 | 역할 |
| --- | --- |
| [`components/PaymentPage.tsx`](./frontend/src/features/payments/components/PaymentPage.tsx) | 의뢰인의 최신 주문에서 결제·정산·환불 상태를 표시한다. 회원이나 계약 조회에 실패하면 해당 단계부터 다시 시도한다. |
| [`payment.api.ts`](./frontend/src/features/payments/payment.api.ts) | 서버의 주문 생성·승인·재조회 요청과 결제 수단별 실행 절차를 연결한다. |
| [`toss.ts`](./frontend/src/features/payments/toss.ts) | 계약 거래와 개인 거래가 공유하는 토스 테스트 카드 창과 취소 안내를 제공한다. |
| [`components/PaymentCallback.tsx`](./frontend/src/features/payments/components/PaymentCallback.tsx) | 토스에서 돌아온 주소를 읽고 서버가 확인한 주문 결과를 표시한다. |
| [`components/PaymentResult.tsx`](./frontend/src/features/payments/components/PaymentResult.tsx) | 승인 여부가 불명확하면 같은 주문을 재조회한다. 보관액 확인 중에는 작업 보류를 안내하고 계약에서 확인한 정산·환불 결과를 우선 표시한다. |
| [`components/PaymentStatusBadge.tsx`](./frontend/src/features/payments/components/PaymentStatusBadge.tsx) | 계약과 거래 내역에서 함께 쓸 주문 상태별 한글 문구를 정의한다. |
| [`ledger/TradeLedger.tsx`](./frontend/src/features/payments/ledger/TradeLedger.tsx) | 내 결제·수익과 관리자 정산 화면의 조회 조건과 합계를 관리한다. 회원 본인의 개인 거래는 합계와 분리해 보여 준다. |
| [`ledger/LedgerEntry.tsx`](./frontend/src/features/payments/ledger/LedgerEntry.tsx) | 한 주문의 금액 변화와 환불·정산 상태, 담당자 처리 이력을 시간과 함께 표시한다. |
| [`ledger/LedgerActions.tsx`](./frontend/src/features/payments/ledger/LedgerActions.tsx) | 서버가 확인한 접수·처리 가능 여부에 따라 의뢰인과 환불 담당자에게 각자 할 수 있는 작업을 보여 준다. |

### 개인 거래 화면

[`frontend/src/features/practice-trades/`](./frontend/src/features/practice-trades) · 한 회원이 자신의 거래를 시작하고 이어 가는 흐름이다. 결제 결과를 받고 영수증을 확인하는 화면까지 이 폴더에서 찾는다.

| 파일 | 역할 |
| --- | --- |
| [`PracticeStart.tsx`](./frontend/src/features/practice-trades/PracticeStart.tsx) | 예시 공고 지원이나 직접 의뢰를 시작할 때 진행 중인 거래를 찾고 새 제안을 받는다. 지원을 마치면 본인의 추천 목록을 갱신한다. |
| [`PracticeList.tsx`](./frontend/src/features/practice-trades/PracticeList.tsx) | 내 계약에서 개인 거래의 계약서 확인과 서명 후 PDF 다운로드를 제공한다. 결제 내역은 결제일, 수익 내역은 정산일로 조회 기간을 비교한다. |
| [`PracticeDetails.tsx`](./frontend/src/features/practice-trades/PracticeDetails.tsx) | 개인 거래의 단계와 결제 내역, 계약 조건과 서명 기록을 보여 준다. 본인이 서명한 뒤에는 계약서에서 PDF를 받을 수 있다. |
| [`PracticeActions.tsx`](./frontend/src/features/practice-trades/PracticeActions.tsx) | 거래 단계에 맞춰 서명, 결제, 납품, 검수와 후기 입력을 한 번에 하나씩 제공한다. |
| [`PracticePayment.tsx`](./frontend/src/features/practice-trades/PracticePayment.tsx) | 바로 결제와 토스 카드 결제를 구분한다. 승인 대기 중에는 결과만 조회하고 실패가 확인되면 재시도 안내를 표시한다. |
| [`PracticeCallback.tsx`](./frontend/src/features/practice-trades/PracticeCallback.tsx) | 개인 거래의 카드 결제 복귀 정보를 확인해 계약으로 돌아가거나, 실패가 확정되면 재시도를 안내한다. |
| [`PracticeReceipt.tsx`](./frontend/src/features/practice-trades/PracticeReceipt.tsx) | 결제 후 확인할 수 있는 금액과 납품 내용, 거래가 끝난 뒤 양측의 후기를 보여 준다. |
| [`practice.ts`](./frontend/src/features/practice-trades/practice.ts) | 개인 거래의 경로와 캐시 키, 단계별 요청과 표시 문구를 공유한다. `hasPracticeSignature`로 거래 단계와 본인 서명자 이름을 함께 확인한다. |

### 후기 화면

[`frontend/src/features/contract-reviews/components/`](./frontend/src/features/contract-reviews/components) · 완료된 계약에서 상대방을 평가할 수 있는지 먼저 확인하고 입력 폼을 연다. 개인 거래 화면도 같은 [후기 입력 폼](./frontend/src/features/contract-reviews/components/ReviewForm.tsx)을 쓰며 저장은 [개인 거래 동작](./frontend/src/features/practice-trades/PracticeActions.tsx)에서 처리한다.

| 파일 | 역할 |
| --- | --- |
| [`ReviewPanel.tsx`](./frontend/src/features/contract-reviews/components/ReviewPanel.tsx) | 계약 상세에 내 평가와 상대방 평가를 구분해 표시하고 아직 작성하지 않은 회원에게 등록 폼을 제공한다. |
| [`ReviewForm.tsx`](./frontend/src/features/contract-reviews/components/ReviewForm.tsx) | 계약 후기와 개인 거래 후기에서 공통으로 사용하는 별점과 본문 입력을 관리한다. |

### 통계 화면

[`frontend/src/features/admin-metrics/`](./frontend/src/features/admin-metrics) · 관리자 홈에서 회원·공고·거래 통계를 조회하고 요약한다. 내 수익과 지출은 [거래 내역](#내-거래-내역과-관리자-통계)에서 찾는다.

| 파일 | 역할 |
| --- | --- |
| [`MetricsDashboard.tsx`](./frontend/src/features/admin-metrics/MetricsDashboard.tsx) | 통계 권한을 확인하고 주소에 반영된 조건으로 1분마다 조회한다. 갱신 실패 시 이전 결과를 숨긴다. |
| [`MetricsFilters.tsx`](./frontend/src/features/admin-metrics/MetricsFilters.tsx) | 이번 달 자동 조회와 직접 입력한 날짜를 구분하고 자료·거래 상태·직전 기간 비교 조건을 조회할 때 적용한다. |
| [`MetricsSummary.tsx`](./frontend/src/features/admin-metrics/MetricsSummary.tsx) | 주요 지표의 증감량과 양쪽 기간의 거래 상태별 건수, 승인·환불·정산 금액을 표시한다. |

### 신고와 운영 화면

[`frontend/src/features/moderation/`](./frontend/src/features/moderation) · 일반 회원이 보내는 신고와 담당자가 목록에서 선택하는 조치를 구분한다.

| 파일 | 역할 |
| --- | --- |
| [`ReportButton.tsx`](./frontend/src/features/moderation/ReportButton.tsx) | 타인 프로필에서 신고를 접수한다. 중복 신고도 내 신고 내역에서 확인하도록 안내한다. |
| [`ModerationList.tsx`](./frontend/src/features/moderation/ModerationList.tsx) | 본인 신고·신고 관리·회원 관리 권한에 맞는 검색란과 목록, 페이지 이동을 표시한다. |
| [`useModeration.ts`](./frontend/src/features/moderation/useModeration.ts) | 주소에서 검색 조건과 페이지를 복원한다. 회원과 경로에 따라 목록을 다시 읽고 마지막 페이지가 사라지면 앞쪽으로 이동한다. |
| [`ModerationCard.tsx`](./frontend/src/features/moderation/ModerationCard.tsx) | 신고 사유와 공개 결과, 회원 이용 상태와 처리 시각을 표시한다. 권한에 따라 회원 관리로 연결한다. |
| [`ModerationAction.tsx`](./frontend/src/features/moderation/ModerationAction.tsx) | 처리 버튼과 이력에 같은 단계 이름을 표시하고 현재 신고 단계와 함께 처리 사유를 보낸다. 제한·해제 전에는 대상과 사유를 확인하고 다른 담당자가 먼저 처리하면 목록을 갱신한다. |
| [`ModerationHistory.tsx`](./frontend/src/features/moderation/ModerationHistory.tsx) | 이력을 펼친 항목만 조회해 처리자·사유·시각을 표시한다. 갱신에 실패하면 이전 기록을 숨긴다. |

### 웹 설정과 이미지

[`frontend/`](./frontend)에서 앱의 실행 조건과 스타일 설정을 찾는다. `public/`의 정적 파일은 주소에 `public`을 붙이지 않고 불러온다.

**웹에서 API를 찾는 방법**

최초 설치 때 `npm run setup`은 `frontend/.env`가 없을 때만 아래 예제를 복사한다. 이 PC에서 쓸 주소는 `frontend/.env`에 두고 Git에는 예제만 올린다. [API 요청 코드](./frontend/src/lib/api.ts)가 경로를 붙이므로 주소에 끝 슬래시, `/api`, 계정 정보, 쿼리나 `#`을 넣지 않는다.

- `NEXT_PUBLIC_API_URL`은 브라우저가 호출할 주소다. 빌드할 때 공개되므로 비밀값을 넣지 않는다. 운영에서 웹과 API를 같은 주소로 제공하면 빈 값으로 빌드한다. 변경한 뒤에는 다시 빌드한다.
- `API_INTERNAL_URL`은 Next.js 서버가 호출할 주소다. 생략하면 로컬 API를 사용한다. [브라우저 검사](#검증하기)는 별도 포트를 쓴다.

| 파일 | 역할 |
| --- | --- |
| [`package.json`](./frontend/package.json) | Next.js 개발·빌드·시작·타입 검사 명령과 웹 패키지를 선언한다. 브라우저 검사의 DB 확인에 필요한 `pg`와 `@types/pg`는 개발용으로 둔다. |
| [`next.config.ts`](./frontend/next.config.ts) | API 주소를 검사하고 브라우저 검사 결과는 `.next-e2e`에 분리한다. 배포용 빌드에서만 `WORKBRIDGE_STANDALONE=1`을 켠다. |
| [`tsconfig.json`](./frontend/tsconfig.json) | 웹 소스, 브라우저 검사와 루트 Playwright·Vitest 설정을 검사한다. 전역 타입은 Node.js, React와 React DOM으로 한정하고 `@/` 경로는 `src/`에서 찾는다. |
| [`.env.example`](./frontend/.env.example) | 브라우저용 공개 주소와 Next.js 서버용 내부 주소를 구분한 최초 설치용 예제다. |
| [`components.json`](./frontend/components.json) | shadcn/ui가 컴포넌트를 추가할 때 사용할 스타일과 파일 위치, 가져오기 경로를 정한다. |
| [`postcss.config.mjs`](./frontend/postcss.config.mjs) | 웹 빌드에서 Tailwind CSS를 실행해 화면에 쓰는 스타일을 만든다. 클래스 정렬은 루트의 [Prettier 설정](./.prettierrc.json)이 맡는다. |
| [`public/bridge.png`](./frontend/public/bridge.png) | 프로젝트 탐색 상단의 다리 그림이다. 화면 크기에 따라 같은 파일을 한 번만 배치한다. |

[이 장의 목차](#프런트엔드-파일-안내) · [읽는 순서](#코드를-읽는-순서) · [파일 색인 처음으로](#파일별-역할-색인)

## 백엔드 파일 안내

`src/modules/` 안의 업무 폴더를 먼저 찾는다. 경로를 확인한 뒤 로그인·입력 검사와 실제 처리 함수로 이동한다. 각 표의 파일명은 위에 표시한 폴더를 기준으로 읽는다.

- [서버 시작과 연결](#서버-시작과-연결) · [요청 전후 공통 검사](#요청-전후-공통-검사) · [회원과 프로필 API](#회원과-프로필-api) · [공고 API](#공고-api)
- [북마크와 추천 API](#북마크와-추천-api) · [견적 API](#견적-api) · [지원과 선정 API](#지원과-선정-api) · [직접 의뢰 API](#직접-의뢰-api)
- [알림 저장과 읽음](#알림-저장과-읽음) · [실시간 연결과 전송](#실시간-연결과-전송) · [계약과 정산 API](#계약과-정산-api) · [대화와 첨부 API](#대화와-첨부-api)
- [결제와 환불 API](#결제와-환불-api) · [개인 거래 API](#개인-거래-api) · [평가 API](#평가-api) · [통계 API](#통계-api)
- [신고와 회원 관리 API](#신고와-회원-관리-api) · [AI 실행과 응답 검사](#ai-실행과-응답-검사) · [결제사와 파일 저장소](#결제사와-파일-저장소) · [API 명세 원본](#api-명세-원본)
- [서버 설정](#서버-설정)

### 서버 시작과 연결

[`backend/src/`](./backend/src) · `server.ts`가 서버를 켜고 `app.ts`가 요청 경로를 구성한다. `config/`는 실행 환경을, `lib/`는 여러 기능이 공유하는 로그인과 DB 연결을 준비한다.

| 파일 | 역할 |
| --- | --- |
| [`server.ts`](./backend/src/server.ts) | DB를 확인하고 Express와 Socket.IO를 같은 포트에서 연 뒤 공고 작업을 시작한다. 종료할 때 요청과 공고 작업이 끝나면 DB 연결을 한 번만 닫는다. |
| [`app.ts`](./backend/src/app.ts) | 인증 요청을 먼저 분리한다. 업무 API에서는 변경 요청의 출처를 확인한 뒤 JSON을 읽고 상태 조회와 기능별 경로, 공통 오류 처리를 연결한다. |
| [`config/env.ts`](./backend/src/config/env.ts) | 앱용 DB 주소를 확인하고 웹과 인증 서버 주소를 브라우저가 쓰는 형식으로 통일한다. 개발용 Google 설정 파일이 있으면 로그인 설정 두 항목을 우선 읽는다. |
| [`config/database.ts`](./backend/src/config/database.ts) | API와 Prisma가 PostgreSQL 주소의 호스트·포트·DB 이름·계정을 비교할 수 있게 분리한다. 주소 뒤의 옵션으로 연결 대상을 바꾸면 거부한다. |
| [`config/features.ts`](./backend/src/config/features.ts) | 현재 환경의 설정값을 기준으로 견적·업로드·회원 간 결제의 사용 가능 여부를 정한다. 외부 서버와의 연결 성공은 별도로 확인한다. |
| [`lib/auth.ts`](./backend/src/lib/auth.ts) | Better Auth를 Prisma에 연결하고 이메일과 Google 로그인, 세션 쿠키와 로그아웃 후 처리를 설정한다. |
| [`lib/prisma-client.ts`](./backend/src/lib/prisma-client.ts) | PostgreSQL 드라이버 설정과 Prisma 객체 생성 방법을 통일한다. 실제 공유 연결은 prisma.ts에서 만든다. |
| [`lib/prisma.ts`](./backend/src/lib/prisma.ts) | 공용 Prisma 연결을 만들고 현재 트랜잭션에만 회원 ID를 설정한다. 알림 목록과 미확인 수처럼 같은 시점의 자료가 필요하면 조회할 때 격리 수준을 지정할 수 있다. |
| [`codex-worker.ts`](./backend/src/codex-worker.ts) | systemd가 현재 프로세스에 넘긴 소켓 수와 종류를 확인한다. 종료 요청이 오면 새 연결을 막고 진행 중인 응답을 기다린다. |

### 요청 전후 공통 검사

[`backend/src/middleware/`](./backend/src/middleware) · 미들웨어는 요청을 처리하는 중간 단계다. 로그인이나 입력 검사를 통과하면 다음 함수로 넘기고, 오류가 나면 공통 형식으로 응답한다.

| 파일 | 역할 |
| --- | --- |
| [`auth.middleware.ts`](./backend/src/middleware/auth.middleware.ts) | 브라우저가 보낸 세션에서 로그인 사용자를 찾고 기능별 요청 처리기가 사용할 req.user를 구성한다. |
| [`admin.middleware.ts`](./backend/src/middleware/admin.middleware.ts) | 관리자 권한과 회원 이용 제한을 확인한다. 로그인 여부는 auth.middleware에서 먼저 검사한다. |
| [`validate.middleware.ts`](./backend/src/middleware/validate.middleware.ts) | 기능마다 다른 요청 본문 규칙을 Express 경로에서 동일한 방식으로 적용한다. |
| [`error.middleware.ts`](./backend/src/middleware/error.middleware.ts) | 업무·첨부·DB 오류를 HTTP 응답으로 바꾼다. 잘못된 JSON은 400, 1 MiB 초과는 413, 지원하지 않는 인코딩은 415로 구분한다. |

### 회원과 프로필 API

[`backend/src/modules/profile/`](./backend/src/modules/profile) · 로그인 세션은 [`auth.ts`](./backend/src/lib/auth.ts)에서 담당한다. 이 폴더는 로그인한 회원의 활동 정보와 다른 사람이 볼 수 있는 공개 정보를 다룬다.

| 파일 | 역할 |
| --- | --- |
| [`profile.route.ts`](./backend/src/modules/profile/profile.route.ts) | 내 정보 변경과 공개 프로필 조회 경로를 구분한다. 사진·작업물은 기본 프로필을 확인한 뒤 파일 수와 크기를 제한한다. |
| [`profile.schema.ts`](./backend/src/modules/profile/profile.schema.ts) | 프리랜서 검색 조건과 프로필·포트폴리오 입력값의 형식, 길이, 허용 범위를 정한다. |
| [`profile.controller.ts`](./backend/src/modules/profile/profile.controller.ts) | 내 프로필과 공개 프로필의 조회 대상을 구분하고, 프로필 변경과 작업물 등록·공개 설정·다운로드 요청에 응답한다. |
| [`profile.service.ts`](./backend/src/modules/profile/profile.service.ts) | 본인 계정과 공개 정보를 구분하고, 후기 알림과 같은 공개 조건으로 프로필과 역할별 평판을 조회한다. 작업물 등록·열람 권한도 관리한다. |
| [`profile.requirements.ts`](./backend/src/modules/profile/profile.requirements.ts) | 첫 활동의 입력 기준, 의뢰인·프리랜서 프로필과 후기 알림이 공유하는 공개 조건, 게시와 지원에 필요한 정보를 정한다. |
| [`freelancer.query.ts`](./backend/src/modules/profile/freelancer.query.ts) | 이름·소개·경력·기술을 검색해 조건에 맞는 회원과 공개 작업물 수, 프리랜서로 받은 평점과 후기 수를 조회한다. |
| [`avatar.controller.ts`](./backend/src/modules/profile/avatar.controller.ts) | 사진 등록 요청에서 현재 회원과 업로드 파일을 꺼내고, 사진 조회 요청에는 저장소의 반환 방식에 맞춰 응답한다. |
| [`avatar.service.ts`](./backend/src/modules/profile/avatar.service.ts) | 프로필 사진을 검사해 저장소에 올리고, 회원별로 현재 사용할 이미지와 화면에 표시할 주소를 관리한다. |
| [`portfolio.file.ts`](./backend/src/modules/profile/portfolio.file.ts) | 사진·작업물·대화 첨부의 크기와 실제 형식을 검사한다. PNG·JPEG·WebP는 이미지 본문이 읽혀야 저장 단계로 원본을 넘긴다. |

### 공고 API

[`backend/src/modules/projects/`](./backend/src/modules/projects) · 조회 조건은 `query`, 내용 변경은 `service`, 동시에 들어온 지원과 마감의 처리 순서는 `lock`에서 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`project.route.ts`](./backend/src/modules/projects/project.route.ts) | 비회원도 볼 수 있는 공고 조회와 기본 프로필이 필요한 공고 관리 경로를 구분한다. 지원·북마크·알림 라우터도 함께 연결한다. |
| [`project.controller.ts`](./backend/src/modules/projects/project.controller.ts) | 경로와 검색 조건을 검사하고 세션의 회원 정보를 조회·작성 서비스에 전달한 뒤 공고 처리 결과를 응답한다. |
| [`project.schema.ts`](./backend/src/modules/projects/project.schema.ts) | 공고 작성·수정과 검색 입력을 검사한다. 시작일을 한국 날짜로 바꾸고 비어 있는 예산 필터를 제외한다. |
| [`project.query.ts`](./backend/src/modules/projects/project.query.ts) | 분야의 특수 문자를 그대로 비교한다. 목록·상세·내 공고를 읽을 때 같은 시점의 지원자 수와 본인 북마크, 당사자에게만 보이는 계약 ID를 붙인다. |
| [`project.service.ts`](./backend/src/modules/projects/project.service.ts) | 초안과 게시 상태를 관리한다. 지원 후 예산·마감일 변경과 삭제를 막고, 삭제가 허용되면 삭제 시각을 기록한다. |
| [`project.permission.ts`](./backend/src/modules/projects/project.permission.ts) | 기본 프로필이 필요한 경로에 공통으로 적용할 Express 미들웨어를 제공한다. |
| [`project.lock.ts`](./backend/src/modules/projects/project.lock.ts) | 공고 변경 전에 공통으로 사용할 행 잠금과 소유권·모집 상태·게시 가능 여부 검사를 제공한다. |
| [`project.schedule.ts`](./backend/src/modules/projects/project.schedule.ts) | DB 시각으로 모집 기간을 판정한다. 정기 작업과 직접 의뢰가 예약 공고를 게시할 때 같은 함수로 상태와 버전을 바꾼다. |
| [`project.close.ts`](./backend/src/modules/projects/project.close.ts) | 수동 마감과 알림을 처리한다. 예약 게시·자동 마감은 한 번에 최대 100건씩 확인하며 첫 실행과 매분 작업이 겹치지 않도록 한다. |

### 북마크와 추천 API

[`backend/src/modules/bookmarks/`](./backend/src/modules/bookmarks) · 내가 직접 저장한 공고와 서버가 조건에 따라 선택한 추천 공고가 이 폴더에서 갈린다.

첫 활동으로 의뢰인과 프리랜서 중 어느 쪽을 골라도 기본 프로필을 등록하면 **맞춤 추천**과 **관심 프로젝트**를 이용할 수 있다. 두 목록의 차이는 지원을 마친 뒤에 확인하기 쉽다.

1. [맞춤 추천](http://localhost:3000/me/recommendations)을 열면 [SavedProjects.tsx](./frontend/src/features/projects/components/SavedProjects.tsx)가 `GET /api/v1/me/recommendations`를 호출한다. 아래 표에서 라우터 → 컨트롤러 → 추천 서비스 순으로 읽으면 어떤 공고가 목록에 들어가는지 알 수 있다.
2. 일반 회원에게는 다른 회원의 모집 공고와 개인 지원이 가능한 기존 마켓 공고(01~24번)를 함께 추천한다. 분야·기술·경력·예산 조건을 비교해 최대 10건만 보여준다. 비교할 정보가 없으면 최근 등록한 순서로 보여준다. 공고 상세의 연관 추천은 같은 종류의 공고 중 최대 3건이다.
3. [BookmarkButton.tsx](./frontend/src/features/projects/components/BookmarkButton.tsx)에서 공고를 저장하면 [관심 프로젝트](http://localhost:3000/me/bookmarks)로 다시 찾아갈 수 있다. [지원 경로](#지원과-직접-의뢰의-경로-구분)에 따라 일반 지원서 또는 본인의 개인 지원 기록이 생기면 내 맞춤 추천에서 빠진다. 저장한 북마크는 남고 다른 회원의 개인 지원은 내 추천에 영향을 주지 않는다.

| 파일 | 역할 |
| --- | --- |
| [`bookmark.route.ts`](./backend/src/modules/bookmarks/bookmark.route.ts) | 비회원도 가능한 연관 공고 조회와 로그인·프로필이 필요한 북마크 및 개인 추천 경로를 구분한다. |
| [`bookmark.controller.ts`](./backend/src/modules/bookmarks/bookmark.controller.ts) | 세션과 경로에서 조회 기준을 읽어 북마크 변경 결과나 공고 목록으로 응답한다. |
| [`bookmark.service.ts`](./backend/src/modules/bookmarks/bookmark.service.ts) | 회원과 공고의 조합으로 북마크를 저장·해제하고 삭제된 공고나 초안을 목록에서 제외한다. |
| [`recommendation.service.ts`](./backend/src/modules/bookmarks/recommendation.service.ts) | 개인 추천과 상세 추천의 후보를 구분한다. 본인 공고와 지원한 공고를 제외하고 적합도순으로 추천 이유를 붙여 반환한다. |

### 견적 API

[`backend/src/modules/estimates/`](./backend/src/modules/estimates) · 초안의 작성자와 버전, 합계, 예산 반영을 확인한다. AI에 전달할 내용은 `integrations/ai/`에서 만든다.

| 파일 | 역할 |
| --- | --- |
| [`estimate.route.ts`](./backend/src/modules/estimates/estimate.route.ts) | 견적 경로 5곳에 로그인·기본 프로필 검사와 캐시 방지를 적용한다. 분석 요청에만 회원당 분당 5회 제한을 둔다. |
| [`estimate.schema.ts`](./backend/src/modules/estimates/estimate.schema.ts) | 생성 요청의 버전·작업 목록과 이력 조회의 커서를 검사한다. 기존 자료를 읽을 때는 단위·설명 누락을 허용한다. |
| [`estimate.controller.ts`](./backend/src/modules/estimates/estimate.controller.ts) | 초안·견적 ID와 목록 커서를 읽어 서비스에 전달한다. 새 기록은 201, 기존 기록 재사용은 200을 반환한다. |
| [`estimate.service.ts`](./backend/src/modules/estimates/estimate.service.ts) | 초안 소유권과 버전을 분석 전후에 확인한다. 같은 결과의 중복 저장을 막고 선택한 견적만 한 번 반영한다. |
| [`estimate.rules.ts`](./backend/src/modules/estimates/estimate.rules.ts) | 작업 목록을 생략한 요청에도 같은 검사를 적용한다. 분석 응답의 기능·수량·단위를 대조하고 저장할 때와 다시 읽을 때 합계를 검사한다. |
| [`estimate-history.service.ts`](./backend/src/modules/estimates/estimate-history.service.ts) | 삭제하지 않은 본인 공고에서 요약 목록과 상세를 읽는다. 다른 공고의 커서는 거절한다. |

### 지원과 선정 API

[`backend/src/modules/applications/`](./backend/src/modules/applications) · 공고 번호로 지원서를 내고 지원서 번호로 수락·거절한다. 소유자와 지원자가 각각 볼 수 있는 범위도 여기서 정한다.

| 파일 | 역할 |
| --- | --- |
| [`application.route.ts`](./backend/src/modules/applications/application.route.ts) | 인증과 프로필 확인을 공통으로 적용하고 지원서 제출과 거절 요청에 각각 알맞은 입력 검사를 연결한다. |
| [`application.schema.ts`](./backend/src/modules/applications/application.schema.ts) | 지원 금액과 기간, 자기소개, 거절 사유를 검증하고 서비스가 받을 입력 타입을 정의한다. |
| [`application.controller.ts`](./backend/src/modules/applications/application.controller.ts) | 경로의 공고·지원서 ID와 로그인 정보를 서비스에 넘기고 결과를 HTTP 응답으로 보낸다. |
| [`application.service.ts`](./backend/src/modules/applications/application.service.ts) | 지원 상태와 계약·알림을 함께 저장한다. 직접 거절 시 같은 회원의 대기 의뢰도 취소하고 저장이 끝난 뒤 알린다. |
| [`application.decision.ts`](./backend/src/modules/applications/application.decision.ts) | 지원 결정을 내리기 전에 공고를 잠그고, 거절 사유와 알림 대상을 구분한다. |
| [`application.query.ts`](./backend/src/modules/applications/application.query.ts) | 지원자 본인과 공고 소유자가 조회할 수 있는 범위를 정하고 응답에 필요한 필드만 고른다. |

### 직접 의뢰 API

[`backend/src/modules/direct-invitations/`](./backend/src/modules/direct-invitations) · 공고 작성자가 특정 회원에게 의뢰한다. 수락할 때는 [DB 함수가 정의된 SQL](./backend/prisma/migrations/202612280021_invitations/migration.sql)까지 이어서 본다.

| 파일 | 역할 |
| --- | --- |
| [`invitation.route.ts`](./backend/src/modules/direct-invitations/invitation.route.ts) | 전체 목록·이력·발송·응답 경로를 인증과 캐시 금지 설정, 컨트롤러에 연결한다. |
| [`invitation.controller.ts`](./backend/src/modules/direct-invitations/invitation.controller.ts) | 세션의 회원 번호를 사용한다. 조회 조건과 의뢰 번호를 확인해 요청을 넘기고 결과와 HTTP 상태를 돌려준다. |
| [`invitation.schema.ts`](./backend/src/modules/direct-invitations/invitation.schema.ts) | 공고·버전·수신자·문구와 응답 종류, 이력 조회 방향·상태·다음 위치, 만료 사유의 형식을 정한다. |
| [`invitation.service.ts`](./backend/src/modules/direct-invitations/invitation.service.ts) | 공고 잠금과 소유권을 확인해 발송·응답을 처리하고, 계약 생성 및 알림 저장을 조율한다. |
| [`invitation.query.ts`](./backend/src/modules/direct-invitations/invitation.query.ts) | 본인 의뢰의 만료 사유를 판정하고 기존 전체 목록 또는 10건씩 나눈 내역을 조회한다. 유효한 대기 건만 조건을 제공한다. |
| [`invitation.withdrawal.ts`](./backend/src/modules/direct-invitations/invitation.withdrawal.ts) | 일반 지원이 거절된 회원의 대기 의뢰를 같은 거래 안에서 철회하고 상대에게 보낼 알림을 돌려준다. |

### 알림 저장과 읽음

[`backend/src/modules/notifications/`](./backend/src/modules/notifications) · 알림은 DB에 저장되므로 연결이 끊겨도 다시 읽을 수 있다. 새 알림을 즉시 알려 주는 전송 부분은 다음 폴더에 있다.

| 파일 | 역할 |
| --- | --- |
| [`notification.route.ts`](./backend/src/modules/notifications/notification.route.ts) | 로그인한 사용자가 자신의 알림을 조회하거나 한 건 또는 여러 건을 읽음으로 바꿀 경로를 등록한다. |
| [`notification.controller.ts`](./backend/src/modules/notifications/notification.controller.ts) | 조회 시작점이나 읽음 기준이 되는 알림 ID를 검증하고 로그인한 수신자의 요청을 처리한다. |
| [`notification.service.ts`](./backend/src/modules/notifications/notification.service.ts) | 업무 변경과 알림을 수신 순서에 맞춰 함께 저장한다. 목록과 미확인 수를 한 시점에 조회하고, 후기 알림의 공개 조건과 본인의 읽음 범위를 확인한다. |

### 실시간 연결과 전송

[`backend/src/realtime/`](./backend/src/realtime) · Socket.IO의 룸은 같은 이벤트를 받을 연결의 묶음이다. 서버가 세션을 확인하고 해당 회원이 연 탭들을 연결한다.

| 파일 | 역할 |
| --- | --- |
| [`socket.ts`](./backend/src/realtime/socket.ts) | 세션 인증이 끝나기 전부터 로그아웃과 이용 제한에 따른 세션 폐기를 확인한다. 유효한 연결만 회원·세션 그룹에 넣고 접속 중에도 재검사한다. |
| [`notification.socket.ts`](./backend/src/realtime/notification.socket.ts) | 알림은 수신자에게, 계약과 문의 대화에서 발생한 새 메시지·읽음 이벤트는 각 대화의 참여자에게만 보낸다. |

### 계약과 정산 API

[`backend/src/modules/contracts/`](./backend/src/modules/contracts) · 계약 버전과 당사자를 확인한 뒤 협상·서명·납품을 처리한다. 검수 승인 시점과 지급액 계산식은 다른 파일에 있다.

| 파일 | 역할 |
| --- | --- |
| [`contract.route.ts`](./backend/src/modules/contracts/contract.route.ts) | 로그인과 본문 검사 후 계약 관련 14개 API를 컨트롤러에 연결한다. 채팅·결제·후기는 각 라우터에 연결한다. |
| [`contract.schema.ts`](./backend/src/modules/contracts/contract.schema.ts) | 계약 버전과 제안 금액, 서명 동의, 진행률, 납품과 수정 요청에 필요한 값의 형식과 범위를 검증한다. |
| [`contract.controller.ts`](./backend/src/modules/contracts/contract.controller.ts) | 로그인 회원과 URL의 번호를 확인해 서비스에 전달하고, 처리 결과를 JSON이나 다운로드용 PDF로 보낸다. |
| [`contract.service.ts`](./backend/src/modules/contracts/contract.service.ts) | 내 계약 목록과 상세 이력을 조회한다. 상세에는 최신 결제의 대조 필요 여부와 현재 버전의 서명자·시각을 담고 서명 그림 원본은 보내지 않는다. |
| [`offer.service.ts`](./backend/src/modules/contracts/offer.service.ts) | 계약 금액·기간·작업 범위를 제안하고 같은 제안을 채팅에 연결한다. 상대방만 최신 제안을 수락하거나 거절할 수 있다. |
| [`contract.terms.ts`](./backend/src/modules/contracts/contract.terms.ts) | 결제 가능한 금액인지 확인하고 수락 당시의 프로젝트명, 양측 이름, 작업 조건과 수수료를 하나의 계약 문안으로 만든다. |
| [`signature.service.ts`](./backend/src/modules/contracts/signature.service.ts) | 계약 버전과 중복 서명을 확인하고 양쪽이 같은 조건에 서명하면 결제할 수 있는 상태로 전환한다. |
| [`signature.image.ts`](./backend/src/modules/contracts/signature.image.ts) | 선택한 자필 PNG를 검사하고 인쇄용 그림과 원본 대조 값을 만든다. 손상된 과거 그림은 따로 구분한다. |
| [`contract.transaction.ts`](./backend/src/modules/contracts/contract.transaction.ts) | 당사자와 버전을 확인하고 같은 계약의 변경 요청을 한 번에 하나씩 처리한다. 알림은 변경과 함께 저장하며 성공한 뒤 소켓으로 보낸다. |
| [`negotiation.service.ts`](./backend/src/modules/contracts/negotiation.service.ts) | 버전을 확인한 뒤 체결 전 협상 종료와 공고 취소를 구분하고 기존 지원서와 모집 상태를 함께 정리한다. |
| [`contract.pdf.ts`](./backend/src/modules/contracts/contract.pdf.ts) | 회원 간 계약의 당사자와 같은 버전의 두 서명을 확인한다. 두 거래 유형의 한글 PDF를 만들 때 이름 길이에 맞춰 서명란을 조절하고 여러 장이면 계약 번호와 쪽수를 표시한다. |
| [`progress.service.ts`](./backend/src/modules/contracts/progress.service.ts) | 계약의 작업 기록을 조회·추가하고 최신 납품본에 대한 수정 요청을 처리한다. |
| [`delivery.service.ts`](./backend/src/modules/contracts/delivery.service.ts) | 납품 버전과 대금 보관 상태를 확인하고 의뢰인이 검수를 승인하면 모의 정산을 확정한다. |
| [`settlement.ts`](./backend/src/modules/contracts/settlement.ts) | 거래 이력의 순지급액을 읽고 새 정산에 적용할 수수료와 지급액을 원 단위로 계산한다. |

### 대화와 첨부 API

[`backend/src/modules/chat/`](./backend/src/modules/chat) · 계약 전 문의와 계약 대화는 서로 다른 테이블에 보관한다. 메시지함에서는 내 대화만 모아 보여 준다. 양쪽 모두 첨부를 열 때마다 참여 여부를 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`chat.route.ts`](./backend/src/modules/chat/chat.route.ts) | 메시지함·문의·계약 대화 경로에 인증과 입력 검사를 연결하고 파일 크기와 업로드 횟수를 제한한다. |
| [`chat.schema.ts`](./backend/src/modules/chat/chat.schema.ts) | 문의 대상을 하나만 받도록 검사하고 순번, 요청 ID, 본문과 첨부 입력 조건을 정의한다. |
| [`chat.controller.ts`](./backend/src/modules/chat/chat.controller.ts) | 메시지함과 문의 시작 요청에 응답한다. 문의나 계약에 따라 조회·전송·읽음과 첨부를 담당할 서비스를 선택한다. |
| [`chat.service.ts`](./backend/src/modules/chat/chat.service.ts) | 계약 참여자와 메시지·읽음 순번을 확인한다. 과거 대화를 한 페이지씩 나누는 방법은 문의와 공유한다. |
| [`inquiry.service.ts`](./backend/src/modules/chat/inquiry.service.ts) | 요청이 온 화면에 맞춰 상대와 모집 상태를 확인한다. 같은 공고에 대해 같은 두 사람이 나눈 문의를 다시 연다. |
| [`inquiry-message.service.ts`](./backend/src/modules/chat/inquiry-message.service.ts) | 문의별 메시지 순서와 중복을 관리하고 각 참여자가 확인한 마지막 위치를 저장한다. |
| [`inbox.service.ts`](./backend/src/modules/chat/inbox.service.ts) | 내 문의와 계약 대화의 마지막 문장, 상대방, 읽지 않은 메시지 수를 한 번에 조회한다. |
| [`attachment.service.ts`](./backend/src/modules/chat/attachment.service.ts) | 문의와 계약의 첨부 파일을 검사하고 해당 대화에 참여한 사람에게만 미리보기와 다운로드를 제공한다. |

### 결제와 환불 API

[`backend/src/modules/payments/`](./backend/src/modules/payments) · `payment`는 주문과 승인, `ledger`는 거래 내역과 관리 작업을 담당한다. Webhook은 결제사가 서버에 보내는 상태 변경 통지다.

| 파일 | 역할 |
| --- | --- |
| [`payment.route.ts`](./backend/src/modules/payments/payment.route.ts) | 주문 생성·조회와 승인·재조회 경로에 인증을 연결한다. 내역·환불·웹훅은 별도 라우터에 맡긴다. |
| [`payment.schema.ts`](./backend/src/modules/payments/payment.schema.ts) | 주문 번호에 허용하는 문자와 길이를 정하고, 승인 요청에 주문 번호·금액·결제 키 세 필드만 허용한다. |
| [`payment.controller.ts`](./backend/src/modules/payments/payment.controller.ts) | 세션에서 의뢰인 ID를 읽고 주문 생성·조회, 결제 승인과 재조회 결과를 JSON으로 보낸다. |
| [`order.service.ts`](./backend/src/modules/payments/order.service.ts) | 유효한 주문은 재사용한다. 만료된 토스 주문은 미승인이 확인된 경우에만 교체하고 대조 오류와 재시도 시각을 관리한다. |
| [`payment.service.ts`](./backend/src/modules/payments/payment.service.ts) | 한 주문의 중복 승인을 막고, 늦은 승인 응답이 웹훅으로 확인한 잔액 불일치를 지우지 않도록 한다. |
| [`payment.rules.ts`](./backend/src/modules/payments/payment.rules.ts) | 주문 자격·만료와 승인 요청을 검사한다. 토스 승인 시 계약 전액, 취소 시 0원이 잔액에 명시돼야 각각 보관과 전액 취소를 확정한다. |
| [`payment.access.ts`](./backend/src/modules/payments/payment.access.ts) | 의뢰인의 환불 조건과 결제 방식, 담당자의 정산·환불 권한과 이용 제한을 확인한다. 본인 결제와 처리 중이거나 대조가 필요한 주문을 환불 대상에서 제외한다. |
| [`toss-approval.ts`](./backend/src/modules/payments/toss-approval.ts) | 토스 승인과 주문 조회를 한곳에서 처리하고, 승인 거절·응답 유실·조회 실패를 구분해 결제 상태를 돌려준다. |
| [`ledger.route.ts`](./backend/src/modules/payments/ledger.route.ts) | 거래 내역, 의뢰인의 환불 신청, 별도 담당자의 환불 처리, 정산 재조회와 토스 웹훅을 각 서비스에 연결한다. |
| [`ledger.schema.ts`](./backend/src/modules/payments/ledger.schema.ts) | 내역 조회에 쓸 계약·상태·기간 조건과 처리 사유를 검사하고, 토스 결제 상태 변경 알림에서 조회에 필요한 값만 읽는다. |
| [`ledger.service.ts`](./backend/src/modules/payments/ledger.service.ts) | 권한별 목록과 기간 합계, 불일치와 환불 요청·처리 가능 여부를 구한다. 정산 재조회 직전에 권한을 재확인하고 이유를 기록한다. |
| [`payment-sync.service.ts`](./backend/src/modules/payments/payment-sync.service.ts) | 토스 재조회 중 확정된 승인도 반영해 전액 취소를 처리한다. 정상 대조 때 일시적인 경고만 해제하고 정산 후 취소 이력은 보존한다. |
| [`refund.service.ts`](./backend/src/modules/payments/refund.service.ts) | 의뢰인의 전액 환불 요청을 접수한다. 확인된 결과를 결제·계약·공고와 환불 이력에 반영하고 양측에 알린다. |
| [`refund.process.ts`](./backend/src/modules/payments/refund.process.ts) | 담당자의 처리 요청을 기록하고 중복 취소를 막는다. 재시도 전 기존 취소 결과를 확인하고 전액 보관이 확인된 경우에만 같은 환불 번호를 다시 사용한다. |

### 개인 거래 API

[`backend/src/modules/practice-trades/`](./backend/src/modules/practice-trades) · `app.ts`에 등록된 `/api/v1/practice` 아래 요청을 처리한다. 현재 회원의 개인 거래에서 허용되는 다음 단계인지 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`practice.route.ts`](./backend/src/modules/practice-trades/practice.route.ts) | 로그인한 회원의 개인 거래 조회·시작·단계 변경과 테스트 카드 결제 요청을 검증한다. 계약서 다운로드 요청에는 PDF 파일을 반환한다. |
| [`practice.pdf.ts`](./backend/src/modules/practice-trades/practice.pdf.ts) | 거래 소유자와 서명을 확인하고 계약 조건, 본인 서명과 예시 상대의 자동 서명을 구분한 PDF를 만든다. |
| [`practice.schema.ts`](./backend/src/modules/practice-trades/practice.schema.ts) | 추천과 개인 지원이 함께 쓰는 마켓 공고 번호와 작성자 기준, 단계별 요청 형식, 화면에 공개할 개인 거래 필드를 정의한다. |
| [`practice.service.ts`](./backend/src/modules/practice-trades/practice.service.ts) | 기존 개인 거래를 찾거나 새로 만들고 서명·모의 결제·납품·검수·정산·후기를 처리한다. 지원과 직접 의뢰의 다음 단계가 다르다. |
| [`practice.payment.ts`](./backend/src/modules/practice-trades/practice.payment.ts) | 본인 거래에 테스트 주문을 만든다. 중복 승인은 현재 상태를 반환하고, 재조회 결과는 같은 주문에만 반영한다. |

### 평가 API

[`backend/src/modules/contract-reviews/`](./backend/src/modules/contract-reviews) · 계약을 완료한 사람이 상대에게 남기는 평가를 다룬다. 다른 회원이 볼 평판을 읽을 때는 프로필 조회도 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`review.route.ts`](./backend/src/modules/contract-reviews/review.route.ts) | 계약별 후기 등록 경로에서 인증과 본문 검사를 차례로 거친 뒤 등록 요청을 컨트롤러에 넘긴다. |
| [`review.schema.ts`](./backend/src/modules/contract-reviews/review.schema.ts) | 별점은 1~5점, 글은 공백을 다듬어 2~1,000자로 제한한다. 평가 태그는 중복 없이 최대 다섯 개까지 허용한다. |
| [`review.controller.ts`](./backend/src/modules/contract-reviews/review.controller.ts) | 로그인 정보와 경로에서 작성자와 계약을 정하고, 저장된 후기를 생성 응답으로 보낸다. |
| [`review.service.ts`](./backend/src/modules/contract-reviews/review.service.ts) | 계약 완료 여부와 역할별 태그·중복을 검사하고, 대상 역할이 담긴 후기와 같은 후기를 가리키는 알림을 함께 저장한다. |

### 통계 API

[`backend/src/modules/admin-metrics/`](./backend/src/modules/admin-metrics) · 관리자 통계 조회(`GET /api/v1/admin/metrics`)에 필요한 권한과 집계 기준을 정한다. 본인 거래의 수익·지출은 [거래 내역 API](./backend/src/modules/payments/ledger.route.ts)에서 처리한다.

| 파일 | 역할 |
| --- | --- |
| [`metrics.route.ts`](./backend/src/modules/admin-metrics/metrics.route.ts) | 로그인과 통계 조회 권한을 확인한 뒤 컨트롤러로 연결한다. |
| [`metrics.controller.ts`](./backend/src/modules/admin-metrics/metrics.controller.ts) | 조회 조건을 검증하고 세션의 회원 번호를 서비스에 전달한다. 응답이 저장되지 않게 설정한다. |
| [`metrics.schema.ts`](./backend/src/modules/admin-metrics/metrics.schema.ts) | 날짜와 자료 구분, 계약 상태, 비교 옵션을 검사하고 기본 기간과 직전 기간, 응답 형식을 정의한다. |
| [`metrics.service.ts`](./backend/src/modules/admin-metrics/metrics.service.ts) | 요청한 기간의 집계가 모두 있는지 확인한다. 마켓 예시 회원·공고를 기간별로 분류하고 비교를 요청한 경우에만 `previous`를 추가한다. |
| [`metrics.query.ts`](./backend/src/modules/admin-metrics/metrics.query.ts) | 한 SQL 문에서 기간별 DB 집계와 마켓 자료 건수를 읽어 선택한 기간부터 순서대로 반환한다. |

### 신고와 회원 관리 API

[`backend/src/modules/moderation/`](./backend/src/modules/moderation) · 신고자와 처리 담당자를 구분하고, 회원 이용 제한과 같은 조치의 근거를 남긴다.

| 파일 | 역할 |
| --- | --- |
| [`moderation.route.ts`](./backend/src/modules/moderation/moderation.route.ts) | 회원·신고 경로별 로그인, 관리 권한과 본문 검사를 연결하고 응답 저장을 막는다. |
| [`moderation.controller.ts`](./backend/src/modules/moderation/moderation.controller.ts) | 대상 ID와 목록 조건을 검사하고 세션 회원 번호를 조회·처리 함수에 전달한다. 접수 시 201을 반환한다. |
| [`moderation.schema.ts`](./backend/src/modules/moderation/moderation.schema.ts) | 사유와 조회 조건을 검사하고 신고 단계별 조치와 사유 공개 범위를 정한다. |
| [`moderation.access.ts`](./backend/src/modules/moderation/moderation.access.ts) | DB 작업을 시작할 때 관리 권한과 이용 상태를 다시 확인한다. 본인 관련 신고와 회원 조치를 제외하는 기준을 제공한다. |
| [`moderation.query.ts`](./backend/src/modules/moderation/moderation.query.ts) | 본인 신고, 담당자 신고와 회원 명단의 목록·건수를 조회한다. 대상과 업무가 모두 맞는 이력만 반환한다. |
| [`moderation.service.ts`](./backend/src/modules/moderation/moderation.service.ts) | 중복 신고를 구분하고 검토한 단계가 그대로일 때만 결정과 이력을 함께 저장한다. |
| [`member.service.ts`](./backend/src/modules/moderation/member.service.ts) | 회원별로 제한·해제를 순서대로 처리하고 사유를 기록한다. 제한이 확정되면 폐기한 세션의 연결을 끊는다. |

### AI 실행과 응답 검사

[`backend/src/integrations/ai/`](./backend/src/integrations/ai) · 입력 범위를 정한 뒤 실행 방식에 따라 로컬 CLI 또는 AWS 내부의 비공개 실행기로 보낸다. 응답 형식과 DB에 반영할 업무 조건은 따로 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`ai.client.ts`](./backend/src/integrations/ai/ai.client.ts) | 작업 목록을 생략해도 초안 원문을 보내지 않는다. 작업명·수량·단위·기술명만 로컬 CLI 또는 운영 워커에 전달한다. |
| [`estimate.scope.ts`](./backend/src/integrations/ai/estimate.scope.ts) | 제목과 설명에서 포함할 기능을 고르고 기술명을 추린다. 기본값을 쓴 기능과 수량 확인이 필요한 기능, 목록 초과 여부를 구분한다. |
| [`estimate.text.ts`](./backend/src/integrations/ai/estimate.text.ts) | 기능명 앞뒤의 수량과 단위, 연결된 기능의 제외 표현을 읽는다. 상충하는 수량은 직접 확인하도록 표시한다. |
| [`estimate.prompt.ts`](./backend/src/integrations/ai/estimate.prompt.ts) | 선택한 작업과 수량·단위를 그대로 유지하고, 구현 범위와 단가를 정한 이유를 구분해 설명하도록 요청한다. |
| [`estimate.schema.ts`](./backend/src/integrations/ai/estimate.schema.ts) | 분석 결과의 설명·근거와 수량·단가를 검증한다. 서버와 워커에서 공통으로 쓰는 작업 범위 대조와 합계 계산을 맡는다. |
| [`codex.client.ts`](./backend/src/integrations/ai/codex.client.ts) | Codex 명령을 임시 작업 폴더에서 실행하고 결과를 서버의 견적 형식으로 검증한다. |
| [`codex.private.ts`](./backend/src/integrations/ai/codex.private.ts) | 공개 API에서 내부 견적 실행기로 요청을 보내는 클라이언트다. 반대편 요청 처리는 codex.worker가 맡는다. |
| [`codex.worker.ts`](./backend/src/integrations/ai/codex.worker.ts) | 본문 수신과 분석 횟수·동시 실행을 제한한다. 검증한 견적은 같은 조건에 재사용한다. 종료 중 본문이 완성된 요청은 503으로 거절한다. |

### 결제사와 파일 저장소

[`backend/src/integrations/`](./backend/src/integrations) · `toss/`는 토스페이먼츠, `s3/`는 저장소와 통신한다. 어느 회원이 어떤 금액을 결제하거나 어떤 파일을 받을 수 있는지는 호출하는 업무 모듈에서 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`toss/toss.types.ts`](./backend/src/integrations/toss/toss.types.ts) | 주문과 응답을 대조할 때 사용할 결제 식별자, 승인 금액, 통화, 상태와 잔액의 형식을 정의한다. |
| [`toss/toss.client.ts`](./backend/src/integrations/toss/toss.client.ts) | 서버에서만 결제 승인, 취소, 주문 조회를 요청한다. 결제 상태를 확정하는 판단은 호출한 서비스가 맡는다. |
| [`s3/s3.client.ts`](./backend/src/integrations/s3/s3.client.ts) | 포트폴리오와 채팅 첨부 파일의 저장 경로를 구분한다. S3에서는 90초간 유효한 다운로드 주소를 발급하고 개발용 로컬 저장소에서는 파일을 읽어 돌려준다. |

### API 명세 원본

[`backend/src/openapi/`](./backend/src/openapi) · OpenAPI는 화면과 서버가 주고받는 주소와 데이터 형식을 정리한 문서다. 이 폴더의 정의 → [`export-openapi.ts`](./backend/scripts/export-openapi.ts) → [`openapi.json`](./backend/docs/openapi.json) → [`api.d.ts`](./frontend/src/generated/api.d.ts) 순으로 연결된다. 경로가 바뀌면 루트의 `npm run api:generate`가 생성물을 갱신한다.

| 파일 | 역할 |
| --- | --- |
| [`index.ts`](./backend/src/openapi/index.ts) | DB 상태 확인의 정상 응답과 장애 시 503 응답, 공통 요청 규칙과 각 기능의 경로를 문서 화면과 JSON 명세에 담는다. |
| [`registry.ts`](./backend/src/openapi/registry.ts) | 각 경로의 요약과 선택 상세 설명, Zod 스키마를 공통 규칙에 따라 OpenAPI 문서 항목으로 변환한다. |
| [`account.ts`](./backend/src/openapi/account.ts) | Google 인증의 성공·취소 복귀 주소와 본인 전용 정보, 역할별 프로필 공개 조건, 사진·포트폴리오 등록 방법과 파일 검사 오류를 정의한다. |
| [`market.ts`](./backend/src/openapi/market.ts) | 공고 검색어와 필터의 일치 기준, 북마크와 추천의 프로필 조건, 추천 건수, 지원 결정과 마감 알림, 후기 알림 이동 주소를 명세에 담는다. |
| [`invitations.ts`](./backend/src/openapi/invitations.ts) | 직접 의뢰 발송·응답과 목록, 방향·상태별 이력 조회, 공고 조건·만료 사유의 통신 규격을 정의한다. |
| [`commerce.ts`](./backend/src/openapi/commerce.ts) | 견적·계약·결제·서명·PDF·검수와 후기의 규격을 정의한다. 작성할 때 생략할 수 있는 태그와 항상 응답하는 태그·대상 역할을 구분한다. |
| [`chat.ts`](./backend/src/openapi/chat.ts) | 메시지함, 계약 전 문의, 계약 대화와 비공개 첨부의 입출력과 이미지 오류를 설명한다. |
| [`ledger.ts`](./backend/src/openapi/ledger.ts) | 지출·수익·정산 목록의 환불 신청·처리 가능 여부, 전액 취소와 재조회, 결제 통지의 입출력 규격을 정의한다. |
| [`practice.ts`](./backend/src/openapi/practice.ts) | 개인 거래의 단계와 계약서 PDF 다운로드, 카드 승인·재조회, 실패 및 주문 변경 시 응답을 정리한다. |
| [`metrics.ts`](./backend/src/openapi/metrics.ts) | 운영 통계의 권한과 기본 기간, `compare=previous` 요청 및 응답 형식을 명세에 연결한다. |
| [`moderation.ts`](./backend/src/openapi/moderation.ts) | 신고 상태와 회원 검색 조건, 처리 단계 확인, 권한별 이력 조회와 충돌 응답을 명세에 연결한다. |

### 서버 설정

[`backend/`](./backend) · 개발 중 타입을 검사할 범위와 배포할 때 실행 파일로 만들 범위를 나눈다. Prisma 설정에서 DB 구조를 정의하는 폴더로 이어진다.

| 파일 | 역할 |
| --- | --- |
| [`package.json`](./backend/package.json) | Express 서버의 개발·빌드·시작과 Prisma 관련 명령, 자필 서명 처리용 `sharp` 등 사용 패키지를 선언한다. 실시간 연결 테스트에서 직접 사용하는 `socket.io-client`는 개발 의존성에 포함한다. 테스트 명령은 루트의 `package.json`에 있다. |
| [`tsconfig.json`](./backend/tsconfig.json) | 서버·Prisma 설정·테스트·스크립트의 TypeScript 파일을 검사한다. 기본 검사는 파일을 생성하지 않고, 이 설정을 상속한 서버 빌드는 타입 오류가 있으면 `dist/`에 쓰지 않는다. |
| [`tsconfig.build.json`](./backend/tsconfig.build.json) | 서버 배포용으로 `src/`의 TypeScript만 컴파일해 `dist/`에 자바스크립트를 만든다. |
| [`.env.example`](./backend/.env.example) | 최초 설치에서 서버의 `.env`를 만들 때 쓰는 예제다. DB 용도별 주소와 세션 키 자리, 웹 주소와 선택 기능의 설정 방법을 안내한다. |
| [`prisma.config.ts`](./backend/prisma.config.ts) | Prisma가 읽는 스키마·변경 이력의 위치와 변경용 주소를 정한다. 앱 주소도 있으면 대상 DB가 같고 계정이 다른지 확인한다. |

[이 장의 목차](#백엔드-파일-안내) · [읽는 순서](#코드를-읽는-순서) · [파일 색인 처음으로](#파일별-역할-색인)

## DB 구조와 변경 이력

현재 어떤 정보를 저장하는지는 모델에서, 테이블과 접근 권한이 어떤 순서로 바뀌었는지는 마이그레이션에서 확인한다. 실제 회원 정보와 공고는 PostgreSQL에 저장된다. 각 표의 파일명은 위에 표시한 폴더를 기준으로 읽는다.

- [DB 구조와 모델](#db-구조와-모델) · [DB 변경 이력](#db-변경-이력)

### DB 구조와 모델

[`backend/prisma/`](./backend/prisma) · `schema.prisma`가 공통 설정을, `schema/`의 각 파일이 서로 연결된 데이터의 모양을 정의한다. 표의 이름에는 여러 값 중 하나만 고르는 상태·권한 목록(`enum`)도 포함한다.

| 파일 | 모델과 상태 이름 | 저장하는 정보 |
| --- | --- | --- |
| [`schema.prisma`](./backend/prisma/schema.prisma) | 공통 설정 | 공통 파일에서 클라이언트 생성 방식과 DB 종류를 정한다. 실제 모델은 schema 폴더에서 읽는다. |
| [`schema/auth.prisma`](./backend/prisma/schema/auth.prisma) | `User` · `Session` · `Account` · `Verification` | Better Auth의 회원, 세션, 로그인 수단, 일시적인 검증 정보를 정의하고 회원이 참여한 문의를 연결한다. |
| [`schema/profile.prisma`](./backend/prisma/schema/profile.prisma) | `Role` · `Profile` · `ProfileAvatar` · `PortfolioItem` | 한 회원이 공고를 올리고 지원할 때 필요한 프로필, 대표 이미지와 작업물을 관리한다. |
| [`schema/project.prisma`](./backend/prisma/schema/project.prisma) | `ProjectStatus` · `Project` · `Bookmark` | 공고의 모집 조건, 작성자, 상태, 관심 공고로 저장한 회원과 공고별 문의의 관계를 정의한다. |
| [`schema/estimate.prisma`](./backend/prisma/schema/estimate.prisma) | `Estimate` | 견적 산출 당시의 작업별 구성과 총액을 공고 버전별로 추적한다. |
| [`schema/application.prisma`](./backend/prisma/schema/application.prisma) | `ApplicationStatus` · `Application` | 지원자가 제출한 조건과 의뢰인의 결정을 공고에 연결한다. |
| [`schema/invitation.prisma`](./backend/prisma/schema/invitation.prisma) | `InvitationStatus` · `Invitation` | 발송 시점의 공고 버전, 당사자, 문구, 발송·처리 시각과 응답을 관리한다. |
| [`schema/notification.prisma`](./backend/prisma/schema/notification.prisma) | `Notification` | 수신자에게 보여줄 알림 내용과 관련 화면으로 가는 링크, 확인 시각을 저장한다. |
| [`schema/contract.prisma`](./backend/prisma/schema/contract.prisma) | `ContractStatus` · `Contract` · `Offer` · `Signature` · `Delivery` · `RevisionRequest` · `ProgressEntry` | 협상 조건, 서명, 진행 보고와 결과물 검수까지 한 계약에서 이어지는 기록을 정의한다. |
| [`schema/chat.prisma`](./backend/prisma/schema/chat.prisma) | `ChatMessage` · `ChatAttachment` · `ChatRead` · `Inquiry` · `InquiryMessage` · `InquiryRead` | 계약 대화와 계약 전 문의의 메시지, 첨부 정보와 각 참여자가 마지막으로 읽은 순번을 구분한다. |
| [`schema/payment.prisma`](./backend/prisma/schema/payment.prisma) | `PaymentStatus` · `PaymentProvider` · `Payment` · `Settlement` · `Refund` · `PaymentEvent` | 주문 승인부터 대금 보관, 정산 또는 환불까지의 기록을 계약과 연결한다. |
| [`schema/review.prisma`](./backend/prisma/schema/review.prisma) | `Review` | 거래를 완료한 두 당사자의 평가를 받아 프로필별 평점과 후기 목록의 근거로 사용한다. |
| [`schema/practice.prisma`](./backend/prisma/schema/practice.prisma) | `PracticeTrade` | 한 회원이 예시 공고에 지원하거나 직접 의뢰한 뒤 진행하는 개인 거래를 별도로 저장한다. |
| [`schema/report.prisma`](./backend/prisma/schema/report.prisma) | `ReportStatus` · `Report` | 신고한 회원과 대상 회원을 구분하고 담당자가 처리한 결과를 저장한다. |
| [`schema/admin.prisma`](./backend/prisma/schema/admin.prisma) | `AdminPermission` · `AdminGrant` · `MemberRestriction` · `AuditEntry` | 회원의 활동과 별개로 운영 담당자의 권한, 이용 제한과 처리 이력을 저장한다. |

### DB 변경 이력

[`backend/prisma/migrations/`](./backend/prisma/migrations) · 각 폴더의 `migration.sql`은 그 시점에 DB를 어떻게 바꿨는지 보여 준다. 날짜와 순번을 따라 읽는다. 특히 한 명만 선정하는 제약과 행별 접근 권한은 SQL에서 확인한다. 구조를 이해하려고 SQL을 실행할 필요는 없다.

| 파일 | 역할 |
| --- | --- |
| [`202612280001_initial/migration.sql`](./backend/prisma/migrations/202612280001_initial/migration.sql) | 회원, 프로필, 프로젝트, 지원, 계약, 결제, 알림과 후기 등 초기 테이블과 관계를 만든다. |
| [`202612280002_guards/migration.sql`](./backend/prisma/migrations/202612280002_guards/migration.sql) | 공고당 선정자와 계약당 주문의 중복을 제한하고, 북마크와 알림에 행별 접근 정책을 추가한다. 주문 제약은 이후 `trade_history`에서 바뀐다. |
| [`202612280003_project_protect/migration.sql`](./backend/prisma/migrations/202612280003_project_protect/migration.sql) | 공고를 지운 시각을 기록하는 `deleted_at`을 추가한다. 과거 공고를 보존한 채 조회에서 제외할 수 있다. |
| [`202612280004_settlement/migration.sql`](./backend/prisma/migrations/202612280004_settlement/migration.sql) | 계약과 정산에 수수료율을 기록하고 정산액을 수수료와 순지급액으로 나눈다. 기존 거래의 금액을 보존한다. |
| [`202612280005_profile/migration.sql`](./backend/prisma/migrations/202612280005_profile/migration.sql) | 회사·경력 등 프로필 항목과 사진, 관리 권한, 회원 이용 제한과 처리 기록을 추가한다. |
| [`202612280006_schedule/migration.sql`](./backend/prisma/migrations/202612280006_schedule/migration.sql) | 예약 모집, 시작 시각, 최소 경력과 예상 작업 시간을 추가한다. `wb_application_count`는 지원 수를 세고 `wb_lock_project`는 지원·마감이 겹칠 때 공고를 잠근다. |
| [`202612280007_chat/migration.sql`](./backend/prisma/migrations/202612280007_chat/migration.sql) | 계약별 대화 메시지와 첨부 파일, 마지막으로 읽은 위치를 저장할 테이블을 만든다. |
| [`202612280007a_authorization/migration.sql`](./backend/prisma/migrations/202612280007a_authorization/migration.sql) | 현재 요청자와 공고 소유자·계약 당사자 여부를 확인하는 DB 함수와 행 단위 접근 정책을 정의한다. |
| [`202612280008_negotiation/migration.sql`](./backend/prisma/migrations/202612280008_negotiation/migration.sql) | 계약 전 취소와 제안 거절, 협상 종료 사유를 기록하고 결렬 뒤 새 계약을 맺을 수 있게 한다. |
| [`202612280012_reports/migration.sql`](./backend/prisma/migrations/202612280012_reports/migration.sql) | 후기에 평가 태그를 추가하고 신고 내용과 처리 상태를 기록할 테이블을 만든다. |
| [`202612280013_selection/migration.sql`](./backend/prisma/migrations/202612280013_selection/migration.sql) | `wb_selected`가 협상·서명 중인 계약의 선정자를 확인하도록 범위를 좁힌다. |
| [`202612280014_trade_states/migration.sql`](./backend/prisma/migrations/202612280014_trade_states/migration.sql) | 계약·프로젝트·결제에서 수정 요청, 환불 대기와 환불 완료를 구분하는 상태값을 추가한다. |
| [`202612280015_trade_history/migration.sql`](./backend/prisma/migrations/202612280015_trade_history/migration.sql) | 환불·결제 이벤트, 납품 버전, 진행률과 수정 이력을 기록한다. `payments_one_live`로 실패·만료를 제외한 주문을 계약당 한 건으로 제한한다. |
| [`202612280016_refund_admin/migration.sql`](./backend/prisma/migrations/202612280016_refund_admin/migration.sql) | 환불 담당자가 처리할 거래에 접근할 수 있도록 DB 권한 정책을 조정한다. |
| [`202612280018_metrics/migration.sql`](./backend/prisma/migrations/202612280018_metrics/migration.sql) | 관리자 대시보드의 회원·공고·계약·결제·환불·정산 지표를 집계하는 `wb_metrics`와 실행 권한을 정의한다. |
| [`202612280019_payment_check/migration.sql`](./backend/prisma/migrations/202612280019_payment_check/migration.sql) | 결제 상태를 다시 확인해야 하는 이유와 다음 확인 시각을 저장한다. |
| [`202612280020_dual_practice/migration.sql`](./backend/prisma/migrations/202612280020_dual_practice/migration.sql) | 평가받는 역할을 기록하고 한 회원이 진행하는 거래를 `practice_trades`에 따로 저장한다. |
| [`202612280021_invitations/migration.sql`](./backend/prisma/migrations/202612280021_invitations/migration.sql) | 직접 의뢰를 수락할 때 `wb_accept_invitation`이 대기 지원서를 찾거나 만들고, 선정·계약 생성·나머지 대기자 거절을 함께 처리한다. |
| [`202612280022_inquiries/migration.sql`](./backend/prisma/migrations/202612280022_inquiries/migration.sql) | 문의·메시지·읽음 테이블과 중복 방지 조건, 참여자별 접근 정책을 추가한다. |
| [`202612290001_moderation_audit/migration.sql`](./backend/prisma/migrations/202612290001_moderation_audit/migration.sql) | 신고·회원 감사 이력을 조회하거나 기록할 때 기존 정책에 더해 현재 담당 권한, 이용 제한 여부와 본인 관련 여부를 확인한다. |
| [`202612290002_notification_order/migration.sql`](./backend/prisma/migrations/202612290002_notification_order/migration.sql) | 같은 회원에게 알림을 저장하는 요청이 겹치면 순서대로 도착 시각을 정하는 `wb_notification_time`을 추가한다. 기존 알림은 변경하지 않는다. |
| [`migration_lock.toml`](./backend/prisma/migrations/migration_lock.toml) | 이 마이그레이션들이 PostgreSQL용임을 Prisma에 알려 준다. 실행할 SQL 목록은 위의 날짜별 폴더에서 찾는다. |

[이 장의 목차](#db-구조와-변경-이력) · [읽는 순서](#코드를-읽는-순서) · [파일 색인 처음으로](#파일별-역할-색인)

## 테스트와 운영 도구

웹 관련 파일 16개와 서버 관련 파일 54개를 모았다. 실행 전 어떤 DB나 외부 서비스에 연결되는지는 각 파일과 실행 명령에서 확인한다. 각 표의 파일명은 위에 표시한 폴더를 기준으로 읽는다.

- [브라우저에서 확인하는 동작](#브라우저에서-확인하는-동작) · [거래 검사에 쓰는 도구](#거래-검사에-쓰는-도구) · [회원과 마켓 검사](#회원과-마켓-검사) · [견적과 외부 연동 검사](#견적과-외부-연동-검사)
- [거래와 운영 기능 검사](#거래와-운영-기능-검사) · [마켓 시연 문서](#마켓-시연-문서) · [백엔드 기술 문서](#백엔드-기술-문서) · [설치와 실행 도구](#설치와-실행-도구)

### 브라우저에서 확인하는 동작

[`frontend/e2e/`](./frontend/e2e)에서는 Playwright가 사용자처럼 브라우저를 열어 회원가입, 공고 지원, 계약, 결제와 환불을 진행한다. 두 회원이 필요한 거래는 각자 다른 로그인 상태로 진행한다. 사용자가 보는 금액과 상태, 버튼을 누른 뒤 열린 주소를 서버 응답과 대조한다.

- **일반 검사**는 `npm run test:e2e`로 실행한다. 빈 임시 DB에서 시작해 필요한 회원과 공고를 직접 만들거나 외부 서비스 응답을 대신 준비한다.
- **마켓 검사**는 `npm run test:market`으로 실행한다. 마켓 API 검사 후 별도 임시 DB에 [예시 회원과 공고](./backend/tests/market-fixture.ts)를 등록하고 [`market/`](./frontend/e2e/market) 안의 시나리오만 실행한다.
- **공통 함수**는 [`helpers/`](./frontend/e2e/helpers)에 있다. 예를 들어 [`workbridge.spec.ts`](./frontend/e2e/workbridge.spec.ts)에서 `selectApplicant`를 읽은 뒤 `acceptApplicant`로 계약 번호를 확인한다. 정상 정산은 `verifyCommerce`로, 환불은 `payContract`를 거쳐 `verifyAdmin`으로 이어진다.

새 시나리오는 `*.spec.ts`로 저장한다. [검사 실행기](./backend/scripts/test-trade.mjs)가 임시 DB를 준비하고 [Playwright 설정](./playwright.config.ts)이 폴더에 따라 실행할 파일을 고른다. 파일명을 별도로 등록할 필요가 없다.

| 파일 | 역할 |
| --- | --- |
| [`workbridge.spec.ts`](./frontend/e2e/workbridge.spec.ts) | 두 회원의 공고 등록과 견적 재시도, 예산 반영, 지원과 선정을 검사한다. 정상 정산과 환불을 별도 거래로 진행하고, 모바일 프로필 공개 설정과 재로그인도 확인한다. |
| [`dual-role.spec.ts`](./frontend/e2e/dual-role.spec.ts) | 한 계정의 두 역할, 모바일 의뢰문 유지, 조건 변경, 실시간 수락과 계약 연결을 검사한다. 협의 중에는 계약서 버튼이 없는지 확인한다. |
| [`direct-invitations.spec.ts`](./frontend/e2e/direct-invitations.spec.ts) | 첫 알림 조회가 끝나기 전에 받은 의뢰를 열고 공고 주소와 다른 탭의 읽음 상태를 대조한다. 오프라인 중 받은 의뢰 복구와 이후 실시간 알림의 중복 여부를 확인한다. 로그인 만료 시 개별·일괄 읽음 거절, 추가 조회와 거절·취소·만료도 검사한다. |
| [`inquiry.spec.ts`](./frontend/e2e/inquiry.spec.ts) | 공고와 지원자 목록에서 같은 문의를 다시 열고, 지원자 프로필의 별도 문의와 선정 후 계약 대화를 구분한다. 모바일 메시지함에서 대화별 읽음 처리를 확인한다. |
| [`admin-metrics.spec.ts`](./frontend/e2e/admin-metrics.spec.ts) | 임시 관리자 권한을 부여하고 회수하면서 통계 조회와 차단을 확인한다. 월 변경, 날짜 오류, 윤년 비교, 조회 조건 복원과 모바일 표시를 검사한다. |
| [`google.spec.ts`](./frontend/e2e/google.spec.ts) | Google 인증 응답을 모의로 처리해 인증을 중단한 회원이 가입 또는 로그인 화면에서 계속 진행할 수 있는지 확인한다. |
| [`portfolio.spec.ts`](./frontend/e2e/portfolio.spec.ts) | 첨부 요청에서 파일 내용과 공개 설정을 확인한다. 다운로드와 공개 범위 변경, 저장소 비활성화와 전송 실패를 검사한다. |
| [`toss.spec.ts`](./frontend/e2e/toss.spec.ts) | 모의 결제창 호출과 주문·승인·재조회 요청의 순서와 내용을 대조한다. 회원 조회 재시도, 결제 취소·실패, 승인 대기 중 작업 제한과 정산 완료 표시를 확인한다. |
| [`market/member-trades.spec.ts`](./frontend/e2e/market/member-trades.spec.ts) | 모바일 검색에서 공백과 0원 예산, 분야를 구분하고 프리랜서와 포트폴리오를 찾는다. 두 회원이 거래한 뒤 처음 연 후기 알림과 다시 연 알림의 이동 주소를 확인한다. |
| [`market/practice-trades.spec.ts`](./frontend/e2e/market/practice-trades.spec.ts) | 모바일에서 지원·직접 의뢰별 계약서 확인과 서명 전후의 PDF 다운로드 조건, 전송 중 끊긴 파일의 재시도를 검사한다. 정산 금액과 카드 승인 실패 후 재시도도 확인한다. |
| [`helpers/browser.ts`](./frontend/e2e/helpers/browser.ts) | 가입과 지원 수락, 좁은 화면의 가로 넘침을 확인한다. 목록 버튼의 프로젝트 설명과 계약서 제목으로의 초점 이동, 서명 전 다운로드 차단과 저장된 PDF의 이름·형식을 검사한다. |
| [`helpers/trade-setup.ts`](./frontend/e2e/helpers/trade-setup.ts) | 임시 DB를 확인한 뒤 검사 창의 로그인 상태로 API를 호출한다. 관리자 통계에 쓸 계정과 문의·직접 의뢰에 필요한 두 회원의 프로필과 공고를 준비한다. |
| [`helpers/commerce.ts`](./frontend/e2e/helpers/commerce.ts) | 두 회원의 협상과 서명, 체결 전후 PDF 발급과 자필 서명 그림을 검사한다. 모의 결제, 납품·수정·검수, 후기, 계약별 주문과 기간별 합계를 확인한다. |
| [`helpers/admin.ts`](./frontend/e2e/helpers/admin.ts) | 임시 권한으로 전액 환불 전후의 지출과 수익, 신고 처리 이력, 이용 제한 시 연결 종료와 권한 회수를 검사한다. |

### 거래 검사에 쓰는 도구

[`backend/tests/`](./backend/tests) · 거래 검사를 읽을 때는 `trade-flow.test.ts`부터 연다. 테스트 계정과 DB, 결제사 응답을 누가 준비하는지 아래 파일에서 확인한다.

| 파일 | 역할 |
| --- | --- |
| [`trade-flow.test.ts`](./backend/tests/trade-flow.test.ts) | 회원 가입부터 정산과 후기 또는 전액 환불까지 API, 가상 결제사와 임시 DB에 남은 결과를 대조한다. |
| [`database-config.test.mjs`](./backend/tests/database-config.test.mjs) | 예제에 가짜 값을 채워 로컬 설정을 읽고, 변경용 주소 누락·계정 중복·다른 DB와 잘못된 주소가 처리되는 방식을 확인한다. |
| [`trade-database.ts`](./backend/tests/trade-database.ts) | 임시 DB가 준비됐는지 확인하고 주소·포트·저장 경로와 역할이 검사 설정과 맞을 때만 연결 주소를 넘긴다. |
| [`trade-gateway.ts`](./backend/tests/trade-gateway.ts) | 실제 결제망에 연결하지 않고 주문별 상태를 메모리에 보관해 웹훅과 별개로 조회 결과를 제공한다. |
| [`trade-isolation.test.ts`](./backend/tests/trade-isolation.test.ts) | 가상 결제사의 외부 연결을 차단하고 임시 DB의 실행 정보가 누락되거나 다른 서버를 가리키면 경로를 드러내지 않고 거절하는지 검사한다. |
| [`test-owner.ts`](./backend/tests/test-owner.ts) | 테스트 자료를 관리할 소유자 연결과 실제 접근 권한을 확인할 제한된 앱 연결을 분리한다. |
| [`complete-profile.ts`](./backend/tests/complete-profile.ts) | 통합 검사에서 가입 직후 공통으로 필요한 프로필 저장 절차를 제공한다. |
| [`market-browser.ts`](./backend/tests/market-browser.ts) | 브라우저 검사를 시작하기 전에 일회용 로그인 정보를 확인하고 아래 준비 함수를 호출한다. |
| [`market-fixture.ts`](./backend/tests/market-fixture.ts) | 마켓 API와 브라우저 검사에 필요한 회원 3명, 공고 2건과 공개 작업물 1건을 검증된 임시 DB에만 함께 넣는다. |

### 회원과 마켓 검사

[`backend/tests/`](./backend/tests) · 입력 한 가지를 확인하는 검사부터 API·PostgreSQL·Socket.IO가 함께 동작하는 검사까지 포함한다.

| 파일 | 역할 |
| --- | --- |
| [`app.test.ts`](./backend/tests/app.test.ts) | 인증과 DB를 대체하고 상태 점검 실패와 복구, 출처 확인 순서, 인코딩, 1 MiB 경계와 없는 경로의 오류를 HTTP 응답과 대조한다. |
| [`server.test.ts`](./backend/tests/server.test.ts) | 실제 임시 포트와 모의 DB를 사용해 시작 실패, 포트 충돌, 반복 종료, 요청·공고 작업 종료 순서와 정기 조회 재시도를 확인한다. |
| [`profile.test.ts`](./backend/tests/profile.test.ts) | 프리랜서 찾기의 조건과 기본값, 프로필 부분 수정, 포트폴리오 링크 및 공개 범위의 입력 규칙을 검사한다. |
| [`profile-requirements.test.ts`](./backend/tests/profile-requirements.test.ts) | 활동별로 필요한 필드와 기술명 표준화, 평가 대상에 맞는 후기 태그 및 기존 입력 형식의 호환성을 확인한다. |
| [`profile-completion.test.ts`](./backend/tests/profile-completion.test.ts) | 공고 게시와 지원 전에 빠진 프로필 항목을 정확히 알려주는지 검사한다. 신입 경력 0년도 입력값으로 본다. |
| [`profile-integration.test.ts`](./backend/tests/profile-integration.test.ts) | 임시 DB로 프로필 수정 권한과 공개 범위를 대조하고, 손상된 사진을 저장 전에 거절하는지 확인한다. |
| [`portfolio-storage.test.ts`](./backend/tests/portfolio-storage.test.ts) | S3와 DB 호출을 대체해 기본 프로필 확인, 손상 이미지 차단과 원본 보존, 등록 실패 시 정리, 권한 확인 후 서명 주소 발급을 검사한다. |
| [`google-oauth-integration.test.ts`](./backend/tests/google-oauth-integration.test.ts) | 실제 인증 모듈에 모의 Google 응답을 전달해 상태 쿠키, 로그인 복귀 요청과 계정 생성을 함께 검사한다. |
| [`local-google.test.ts`](./backend/tests/local-google.test.ts) | 개발용 Google 설정이 다른 환경이나 DB 주소를 덮어쓰지 않고 로그인 상태 쿠키가 발급되는지 검사한다. |
| [`market.test.ts`](./backend/tests/market.test.ts) | 공고와 지원 입력, 검색 조건을 검증하고 작성자나 게시 상태를 사용자가 지정하지 못하는지 확인한다. |
| [`market-api.test.ts`](./backend/tests/market-api.test.ts) | DB와 인증을 대체한 Express 요청으로 지원 처리, 접근 제한과 커밋 이후의 알림 순서를 검사한다. |
| [`project-protection-integration.test.ts`](./backend/tests/project-protection-integration.test.ts) | 특수 문자가 있는 분야 검색과 동시 수정 중 목록·전체 건수의 일치, 삭제와 지원 후 거래 조건 보존을 API와 DB 양쪽에서 확인한다. |
| [`project-schedule.test.ts`](./backend/tests/project-schedule.test.ts) | 한국 시간의 모집 시작과 마감 경계, 마감일·예산 검색 범위와 페이지 크기를 검사한다. |
| [`market-integration.test.ts`](./backend/tests/market-integration.test.ts) | 마켓 API와 DB 권한, 동시 선정과 자동 마감, 소켓 알림을 검사한다. 목록을 연 뒤 저장이 확정된 알림이 일괄 읽음에서 제외되는지 확인한다. |
| [`market-socket.test.ts`](./backend/tests/market-socket.test.ts) | 실제 소켓으로 인증 도중과 그룹 가입 직전의 세션 폐기, 이용 제한과 만료를 재현한다. 로그아웃한 기기만 끊고 유효한 다른 기기의 수신은 유지하는지 확인한다. |
| [`invitations-integration.test.ts`](./backend/tests/invitations-integration.test.ts) | 당사자별 권한과 동시 발송·응답, 예약 게시·만료, 지원 거절과 철회, 같은 시각에 보낸 의뢰의 페이지 경계를 검증한다. |
| [`market-demo.test.ts`](./backend/tests/market-demo.test.ts) | 임시 DB에서 북마크, 추천, 지원, 문의, 개인 거래 전후의 공개 자료를 대조한다. 서명한 본인만 PDF를 받는지, 결제 중복과 늦은 응답을 막는지 확인한다. |

### 견적과 외부 연동 검사

[`backend/tests/`](./backend/tests) · 일반 자동 검사는 모의 응답을 사용한다. 실제 Codex 연결을 확인하는 검사는 별도 파일에 있다.

| 파일 | 역할 |
| --- | --- |
| [`estimate-scope.test.ts`](./backend/tests/estimate-scope.test.ts) | 견적용 작업 범위를 추릴 때 기술명 오인과 중복, 연락처와 임의 지시의 외부 전달을 방지하는지 검사한다. |
| [`estimate-quantity.test.ts`](./backend/tests/estimate-quantity.test.ts) | 기능 앞뒤 수량, 천 단위 표기, 연결된 기능의 제외와 부정 표현을 검사한다. 확정할 수 없는 수량과 목록 초과도 확인한다. |
| [`codex.test.ts`](./backend/tests/codex.test.ts) | 실제 CLI 실행 없이 로그인·오류 변환과 전송 범위를 확인한다. 작업 목록을 생략해도 초안 원문이 빠지는지 검사한다. |
| [`codex-private.test.ts`](./backend/tests/codex-private.test.ts) | 로컬 소켓과 모의 분석으로 잘못된 소켓 인계 거부, 종료 시 기존 응답과 새 요청의 구분, 작업 조건별 결과 재사용과 실패 시 재시도를 검사한다. |
| [`codex-live.test.ts`](./backend/tests/codex-live.test.ts) | 별도로 실행하는 Codex 연동 검사다. 실제로 산출한 단가와 초안에 적용된 예산을 대조한다. |
| [`features.test.ts`](./backend/tests/features.test.ts) | 웹 주소 표기 통일, 잘못된 DB 주소와 소유자 계정 거부, 오류에 설정 이름만 표시하는지와 견적·파일 저장·결제의 활성화 조건을 검사한다. |
| [`provider-requests.test.ts`](./backend/tests/provider-requests.test.ts) | 토스페이먼츠 요청을 가로채 인증 방식과 결제 금액, 승인·조회 응답의 잔액 누락을 검사한다. |

### 거래와 운영 기능 검사

[`backend/tests/`](./backend/tests) · 계약부터 정산·후기, 권한, 과거 DB에서 이전된 거래까지 결과를 비교한다.

| 파일 | 역할 |
| --- | --- |
| [`commerce.test.ts`](./backend/tests/commerce.test.ts) | 거래 단계별 입력과 권한, 승인 잔액, 견적의 수량×단가 합계와 금액 상한, 계약 버전을 검사한다. |
| [`contract-pdf.test.ts`](./backend/tests/contract-pdf.test.ts) | 긴 이름과 서명 안내의 간격, 여러 장의 계약 번호와 쪽수, 자필 서명 손상·크기 제한과 원본 대조 값을 검사한다. 개인 거래에서는 역할별 서명 표시와 서명 누락 시 발급 거절을 확인한다. |
| [`commerce-integration.test.ts`](./backend/tests/commerce-integration.test.ts) | 격리 DB와 모의 응답으로 견적·계약·결제·납품·검수·평가를 검사한다. 승인 도중의 취소, 잔액 오류, 중복 환불 차단과 중단 후 복구, 권한 회수도 확인한다. |
| [`chat.test.ts`](./backend/tests/chat.test.ts) | 대화 입력 규칙을 검증한다. 재전송 식별자와 읽음 위치, 과거 메시지 조회 기준이 유효한지 확인한다. |
| [`chat-integration.test.ts`](./backend/tests/chat-integration.test.ts) | 선정 전후의 알림과 대화, 손상 이미지 거절과 정상 첨부, 계약 접근 범위를 검증한다. 자필 서명 저장과 PDF, 계약 상세에서 원본 제외도 확인한다. |
| [`inquiry-integration.test.ts`](./backend/tests/inquiry-integration.test.ts) | 공고·프로필·지원자 문의의 권한과 재사용, 전송 번호가 같지만 이미지가 다른 요청, 과거 대화와 읽음, 첨부 격리 및 소켓 수신자를 검사한다. |
| [`settlement.test.ts`](./backend/tests/settlement.test.ts) | 과거 전액 정산 기록과 수수료가 적용된 정산을 구분해 원 단위 차감액과 순지급액을 검증한다. |
| [`reputation-integration.test.ts`](./backend/tests/reputation-integration.test.ts) | 양측 후기의 권한과 중복, API 응답과 명세의 일치, 역할별 평판과 프로필 공개 변경 후 알림 경로를 확인한다. |
| [`metrics.test.ts`](./backend/tests/metrics.test.ts) | 한국 자정, 연말과 윤일을 지나는 직전 기간 계산과 조회 조건 검증을 확인한다. |
| [`metrics-integration.test.ts`](./backend/tests/metrics-integration.test.ts) | 통계와 원본 거래를 대조하고 기본 응답 유지, 승인·환불 날짜 경계, 비교 기간의 자료 구분과 권한 회수를 검사한다. |
| [`moderation-integration.test.ts`](./backend/tests/moderation-integration.test.ts) | 신고·회원 목록 조건, 동시 처리와 세션 삭제를 확인한다. API와 DB에서 당사자·제한된 담당자·권한을 잃은 작성자의 이력 접근을 검사한다. |
| [`legacy-migration.test.mjs`](./backend/tests/legacy-migration.test.mjs) | 과거 거래 11건의 내역·금액을 대조한다. 문의 기능 추가 전후에 가상 Google 계정 연결, 프로필과 기존 계약 대화·읽음 기록도 그대로인지 비교한다. |

### 마켓 시연 문서

[`frontend/docs/market-demo/`](./frontend/docs/market-demo)에서 로컬 시연 방법과 당시 검사 결과를 따로 확인할 수 있다. 거래 과정을 자동으로 확인하려면 [브라우저 검사](#브라우저에서-확인하는-동작)를 이용한다.

| 파일 | 역할 |
| --- | --- |
| [`docs/market-demo/local-guide.md`](./frontend/docs/market-demo/local-guide.md) | 두 계정으로 거래하거나 예시 상대와 혼자 거래하는 방법, 각 경우에 계약서를 열고 PDF를 받는 순서를 안내한다. |
| [`docs/market-demo/verification-record.md`](./frontend/docs/market-demo/verification-record.md) | 초기 시연 공고 24건과 프리랜서 20명의 예시, 이전 버전의 로컬 검사와 [AWS 배포 확인 결과](./frontend/docs/market-demo/verification-record.md#aws-배포-확인)를 모았다. |

### 백엔드 기술 문서

[`backend/docs/`](./backend/docs) · 요청과 응답은 `api.md`, 저장되는 데이터의 관계는 `erd.md`, 외부 서비스 연결 방법은 `external-services.md`에서 확인한다. `verification.md`에서는 각 기술 요건과 확인한 환경을 비교한다. [검증 명령](#검증하기) 중 `npm run api:generate`는 `openapi.json`을 만든 뒤 이 파일로 프런트엔드의 API 타입을 생성한다.

| 파일 | 역할 |
| --- | --- |
| [`api.md`](./backend/docs/api.md) | HTTP 105개 작업의 권한·처리 결과·주요 실패, 요청 예시와 실시간 이벤트 6개를 정리한다. 상태 조회와 요청 오류, 실시간 연결의 세션 폐기, 이미지 검사, 후기 공개 범위와 이동 주소, 공고 검색과 마감 알림, 개인 거래의 PDF 발급·승인·재조회, 결제 대조와 환불 재시도, 신고·회원 관리, 통계, 직접 의뢰, 견적, 대화, 계약과 검수의 권한과 응답을 정리한다. |
| [`openapi.json`](./backend/docs/openapi.json) | Google 인증 오류 복귀 주소, DB 상태 확인과 실패 응답, 작업물 등록, 후기 응답과 알림 주소, 공고 검색과 마감 알림, 개인 거래의 PDF 발급·승인·재조회, 계약의 대조 필요 여부, 환불과 정산, 신고·회원 관리, 기간별 통계, 직접 의뢰, 견적, 채팅 등 서버 API의 명세다. 웹 타입의 원본이다. |
| [`verification.md`](./backend/docs/verification.md) | 기술 요건 검증서 v1.1 원본이다. 대체 인정한 구성과 AWS HTTPS 응답, PostgreSQL 권한·시드 재현, 인증·파일·알림과 서버 검증의 결과와 한계를 구분한다. |
| [`erd.md`](./backend/docs/erd.md) | 직접 의뢰와 개인 거래를 포함한 관계도 8개로 테이블 35개와 외래 키 51개를 보여 준다. 환불 재시도와 정산 불일치 이력, 신고·회원 이력과 문의 참여자 등 테이블 관계와 행별 접근 정책, 기간별 통계 등 SQL 함수의 호출 위치와 동작을 설명한다. |
| [`external-services.md`](./backend/docs/external-services.md) | Google 인증, Codex 워커의 소켓 인계·종료, 분석 범위와 결과 재사용, 토스 테스트 승인·전액 환불과 파일 저장 등 외부 서비스의 설정·확인 방법을 설명한다. |

### 설치와 실행 도구

[`backend/scripts/`](./backend/scripts) · [루트 패키지 설정](./package.json)에서 명령을 찾은 뒤 아래 표의 파일을 연다. 최초 설치는 `setup.mjs` → `postgres.mjs` 순서로 읽는다. 거래 검사는 `test-trade.mjs`, API 명세 갱신은 `export-openapi.ts`에서 시작한다.

| 파일 | 역할 |
| --- | --- |
| [`setup.mjs`](./backend/scripts/setup.mjs) | 최초 설치에서 없는 환경 파일을 만들고 로컬 DB를 준비한다. Prisma Client 생성과 미적용 마이그레이션만 실행하며 예시 계정이나 공고는 넣지 않는다. |
| [`postgres.mjs`](./backend/scripts/postgres.mjs) | 주소 오류에 접속 정보를 표시하지 않고 앱·소유자 계정을 검사한다. 프로젝트 밖의 개발용 PostgreSQL을 시작하고 종료할 때도 대상 서버를 확인한다. |
| [`test-trade.mjs`](./backend/scripts/test-trade.mjs) | 문의·거래·마켓 등 선택한 검사마다 임시 PostgreSQL에 마이그레이션을 적용하고 회원·공고·계약 등이 비어 있는지 확인한다. 업무 테이블의 행별 접근 제한을 앱 계정으로 확인하고 외래 키와 정책 수를 집계한다. 마켓 화면 검사에만 예시 자료를 준비하고 Playwright에 실행 모드를 전달한다. 종료 시 DB가 멈췄는지와 경로를 확인한 뒤 해당 임시 폴더만 정리한다. |
| [`export-openapi.ts`](./backend/scripts/export-openapi.ts) | 서버에 등록한 API 명세를 JSON으로 내보낸다. 웹의 타입 생성 단계에서 이 JSON을 읽는다. |

[이 장의 목차](#테스트와-운영-도구) · [읽는 순서](#코드를-읽는-순서) · [파일 색인 처음으로](#파일별-역할-색인)
