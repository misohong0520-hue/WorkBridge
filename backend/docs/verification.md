# WorkBridge 기술 요건 검증서

2026년 12월 30일 · v1.1 · 배포 앱의 로컬 커밋 `72dfbb2` · [공개 GitHub 저장소](https://github.com/misohong0520-hue/WorkBridge) · [산출물 구현계획서](../../산출물-구현계획서.md#workbridge에서-제시할-자료)

[배포·HTTPS](#1-aws-배포와-https) · [DB·접근 정책·시드](#2-postgresql-구조와-재현-절차) · [인증·파일·실시간](#3-인증과-파일-접근-실시간-알림) · [서버 명세](#4-express-요청과-처리-결과)

## 1. AWS 배포와 HTTPS

WorkBridge는 개발자 1명이 Codex를 활용해 설계·구현·검증·배포한 개인 프로젝트다. [운영 서비스](https://workbridge.hongsik.blog)는 AWS EC2에서 Next.js와 Express를 각각 실행한다. Nginx가 웹 요청은 Next.js로, API 요청은 Express로, 실시간 연결은 Socket.IO로 전달한다. 이번 문서 개정으로 운영 앱과 DB는 변경되지 않았다.

### 운영 응답 기록

2026년 12월 30일 00시 58분 KST · 세션 쿠키 없이 요청했다. 인증서 검증을 켜고 서버가 보낸 상태와 응답 유형을 확인했다.

| 확인한 주소 | 응답 | 확인한 내용 |
| --- | --- | --- |
| `http://workbridge.hongsik.blog/` | 308 | 같은 호스트의 HTTPS로 이동했다. |
| `https://workbridge.hongsik.blog/` | 200 | TLS 1.3 연결과 인증서 검증에 성공했다. 인증서 만료일은 2027년 3월 28일 UTC였다. |
| `/sign-in`, `/contracts` | 200 | 두 화면의 HTML을 받았다. 개인 계약 데이터 열람은 별도 권한이 필요하다. |
| [상태 API](https://workbridge.hongsik.blog/api/v1/health) | 200 | DB 질의에 성공했다. Google·S3·토스 사용 설정을 확인했다. |
| `/api/v1/me` | 401 | 세션 없는 요청에 `UNAUTHORIZED`를 반환했다. |
| `/socket.io/` | 101 | WebSocket 전환 후 비회원의 Socket.IO 연결 요청은 오류 패킷 `44`로 거부했다. |

### 로컬 빌드 결과

| 실행 환경과 작업 | 결과 |
| --- | --- |
| Node.js 22.23.4 · npm 10.9.9 | [검사 설정](../../.github/workflows/verify.yml)과 같은 웹·API 테스트 주소를 사용했다. |
| `npm run build` | Prisma Client 7.10.1 생성과 Express 컴파일에 성공했다. Next.js 16.5.3은 정적 페이지 30개를 생성했다. |
| [빌드한 화면 검사](../../README.md#검증하기) | `WORKBRIDGE_E2E=1`로 만든 빌드를 사용했다. `E2E_USE_BUILD=1`로 일반 브라우저 26건과 마켓 3건을 통과했다. |

> [기술 스택 대체 인정](../../산출물-구현계획서.md#workbridge에서-제시할-자료) · 사용자 확인에 따라 기존 AWS 기반 구성을 대체 인정으로 반영했다. Vercel의 배포 역할은 EC2가 맡는다. Supabase의 DB·권한·인증·저장소·실시간 기능은 PostgreSQL과 행 수준 보안(RLS), Better Auth, 비공개 S3, Socket.IO로 구현했다. Server Actions와 Route Handlers에 해당하는 요청 처리는 Express가 담당한다.

## 2. PostgreSQL 구조와 재현 절차

[Prisma 모델](../prisma/schema)과 [마이그레이션](../prisma/migrations)을 적용한 일회용 DB에서 집계했다. 운영은 PostgreSQL 16, 격리 검사는 내장 PostgreSQL 17을 사용한다. 운영 데이터는 복사하지 않는다.

### 마이그레이션 직후 집계

| 대상 | 확인값 | 대조 방법 |
| --- | --- | --- |
| 마이그레이션 | 21건 | 새 DB에서 모든 이력 적용에 성공했다. |
| 테이블과 외래 키 | 35개 · 51개 | `public`에서 Prisma 관리 테이블을 제외했다. [관계도 8개](./erd.md#erd-읽는-법)의 필수 48개와 선택 3개를 대조했다. |
| 행 수준 보안(RLS) | 31개 테이블 | 실제 앱 계정에서 `row_security_active`로 업무 테이블별 적용 여부를 확인했다. |
| 정책 | 74개 | `pg_policy` 집계와 [접근 권한표](./erd.md#행-수준-보안과-api-권한)를 대조했다. 정책 수와 동작 검사를 구분한다. |
| 별도 인증 영역 | 4개 테이블 | `users`, `accounts`, `sessions`, `verifications`는 Better Auth와 서버가 접근을 관리한다. |

### 예시 데이터로 다시 검사하기

1. [설치 안내](../../README.md#로컬에서-시작하기)를 확인한다. 의존성과 브라우저가 설치된 프로젝트 루트에서 `npm run db:validate`로 모델을 검사한다. 새 환경에는 `npm ci`와 `npm run db:generate`가 필요하다.
2. `npm run test:market`을 실행한다. [검사 실행기](../scripts/test-trade.mjs)가 API와 브라우저에 각각 다른 임시 DB를 만든다. 마이그레이션 후 회원·계정·프로필·공고·계약이 비어 있어야 한다.
3. [시드 코드](../tests/market-fixture.ts)가 회원 3명과 공고 2건을 한 트랜잭션에 저장한다. 로그인용 의뢰인과 프리랜서, 체험용 프리랜서가 있다. 공고는 개발과 디자인 각 한 건이며 예산은 각각 300만 원, 기간은 24일이다.
4. 회원 간 거래와 개인 체험의 기록 분리, 서명한 본인의 계약서 PDF 접근을 검사한다. 이번 실행에서 API 11건과 브라우저 3건을 통과했다. 실행기가 DB 종료와 임시 경로를 확인한 뒤 정리했다.

> [권한 확인](../tests/trade-flow.test.ts) · 업무 요청은 소유자와 분리한 `workbridge_app`으로 수행했다. 슈퍼유저와 RLS 우회 권한이 모두 꺼져 있다. [withActor](../src/lib/prisma.ts)는 현재 트랜잭션에만 사용자 ID를 설정한다.

## 3. 인증과 파일 접근, 실시간 알림

이메일 로그인과 실시간 연결에는 격리 서버의 실제 세션을 썼다. Google과 S3는 외부 응답을 대체했다. 운영에서 실행했던 검사는 아래에 시점을 따로 표시했다.

### 이번 격리 검사

| 검사와 근거 | 입력과 확인한 결과 |
| --- | --- |
| [이메일 로그인](../tests/trade-flow.test.ts) | 회원가입과 프로필 등록, 로그아웃 후 내 정보 401, 다시 로그인한 뒤 같은 회원과 활동 정보 200을 확인했다. |
| [Google 콜백](../tests/google-oauth-integration.test.ts) | 상태 쿠키가 없으면 코드 교환 없이 거부했다. 취소와 일시 오류 때 로그인 화면으로 복귀했다. 정상 콜백은 원래 브라우저에만 세션을 만들고 프로필 등록에 성공했다. |
| [포트폴리오](../tests/profile-integration.test.ts) | 비공개 파일은 소유자 302, 다른 회원과 비회원 404였다. 공개 후 접근과 비공개 전환 뒤 새 요청 차단을 확인했다. |
| [비공개 S3](../tests/portfolio-storage.test.ts) | 5 MiB 경계와 파일 형식, 저장 실패와 정리, 90초 서명 주소 발급 조건을 모의 검사했다. 이미 발급한 주소는 만료까지 유효할 수 있다. |
| [수신자와 세션](../tests/market-integration.test.ts) | 지원 알림의 ID와 REST 목록을 대조했다. 로그아웃한 세션의 소켓이 끊기고 같은 계정의 다른 세션은 유지됐다. |
| [연결 복구](../../frontend/e2e/direct-invitations.spec.ts) | 수신자만 오프라인으로 전환하고 의뢰 한 건을 보냈다. 재접속 후 목록에 한 번만 나타났다. 모두 읽음 뒤 새 의뢰 알림 한 건만 미확인으로 집계됐다. |

### 이전 운영 기록과 현재 범위

| 점검 시점 | 실제 확인한 범위 |
| --- | --- |
| [12월 28일 기록](../../구현계획서.md#보완-전-구현-범위) | Google 동의·세션 생성, S3 PNG 업로드와 다운로드, 두 계정과 비회원의 공개 범위, 90초 주소 만료·재발급, 실시간 알림·읽음을 확인했다. |
| [통합 회원 적용 후](../../README.md#이전-운영-검증-기록-읽기) | Google 인증 화면 진입과 복귀 주소, 취소 후 화면을 점검했다. |
| 12월 30일 공개 점검 | HTTPS와 비회원 차단을 확인했다. 최신 배포의 실회원 로그인·파일 전송·두 계정 간 알림은 다시 실행하지 않았다. |

> 운영 리허설에서는 두 계정과 비회원으로 공개 범위를 비교한다. 같은 계약·알림의 처리 결과만 기록하고 세션 쿠키, 서명 URL, 개인 서명은 공유 자료에서 제외한다.

## 4. Express 요청과 처리 결과

[작업별 인터페이스](./api.md#http-작업별-권한과-처리-결과)와 [OpenAPI](./openapi.json)는 HTTP 경로 94개에서 수행하는 105개 작업을 다룬다. Express 업무 99개와 화면에서 쓰는 Better Auth 인증 6개다. [실시간 이벤트](./api.md#4-지원과-실시간-알림) 6개는 별도로 분류했다.

### 주요 경계에서 확인할 내용

| 요청 | 권한·입력과 처리 결과 |
| --- | --- |
| `GET /api/auth/callback/google` | 요청 상태와 인증 코드 또는 오류를 확인한다. 302 이동 뒤 성공·취소를 구분한다. 로그인 시작 명세에 선택 입력 `errorCallbackURL`을 반영했다. |
| `GET /api/v1/contracts/{id}/pdf` | 같은 버전에 서명한 계약 당사자에게 PDF를 제공한다. 비회원 401, 제3자 404, 미서명 409를 구분한다. |
| `GET /api/v1/practice/{id}/pdf` | 개인 거래는 서명한 소유자만 열 수 있다. 예시 상대의 자동 서명은 실제 회원의 서명과 구분한다. |
| `POST /api/v1/webhooks/toss` | 세션 없이 이벤트를 받는다. 저장한 주문과 결제 키가 일치하면 토스에서 다시 조회한다. 수신 응답만으로 승인을 확정하지 않는다. |
| `notification:created`, `notification:read` | 저장 후 수신자의 세션에 알림 ID를 전달한다. 재접속하면 목록과 미확인 수를 다시 조회한다. |

### 실행 결과

| 명령 | 2026년 12월 30일 로컬 결과 |
| --- | --- |
| `npm run api:generate` | [명세 원본](../src/openapi)을 고친 뒤 JSON과 웹 타입을 다시 생성했다. 반복 생성 결과도 동일했다. |
| 정적 검사 | `db:validate`, `lint`, `format:check`, `typecheck`와 두 앱의 빌드가 성공했다. |
| `npm test` | 298건 통과, 환경 조건에 따라 120건 제외. 격리 검사는 아래 명령으로 따로 실행했다. |
| `npm run test:trade:api` | 114건 통과. [모의 결제](../tests/trade-flow.test.ts)에서 1,000원 승인과 900원 정산, 별도 주문의 환불·중복 처리 차단을 확인했다. |
| 브라우저와 마켓 | `test:e2e` 26건, `test:market` API 11건과 브라우저 3건을 통과했다. |

> 외부 결제사에서 보낸 Webhook 수신, 실제 Google 동의, S3 전송과 Codex 실호출은 이번 자동 검사에 포함하지 않았다. 실제 청구나 송금은 하지 않았다.
