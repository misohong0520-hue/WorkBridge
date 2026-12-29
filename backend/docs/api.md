# WorkBridge 서버 인터페이스 명세

이 문서는 [서버 명세 원본](../src/openapi)과 Express 구현을 기준으로 한다. 먼저 작업별 권한과 처리 결과를 확인하고, 기능별 설명에서 입력 필드와 응답 형식, 실패 시 처리 방법을 찾는다. AWS에서 검증한 시점과 범위는 [운영 검증 기록](../../README.md#이전-운영-검증-기록-읽기)에서 별도로 확인한다.

**로컬 API 서버는 `http://localhost:4000`이다.** 인증은 `/api/auth`, 업무 API는 `/api/v1`, 실시간 알림과 대화는 `/socket.io/`를 사용한다. 예를 들어 아래 표의 `GET /projects`는 `GET http://localhost:4000/api/v1/projects`다. 운영 호스트는 [workbridge.hongsik.blog](https://workbridge.hongsik.blog)다.

[Express 진입점](../src/app.ts) · [인증 설정](../src/lib/auth.ts) · [오류 처리](../src/middleware/error.middleware.ts) · [테이블과 RLS](./erd.md)

## HTTP 작업별 권한과 처리 결과

[OpenAPI](./openapi.json)에 등록한 **94개 경로, 105개 작업**을 메서드별로 표시했다. WorkBridge 화면에서 쓰는 Better Auth 인증 6개와 Express 업무 API 99개를 구분한다. [요청 예시](#요청-예시)에서 각 작업의 본문과 쿼리를 확인할 수 있다. 실시간 이벤트 6개는 [별도 표](#실시간-이벤트와-재연결)에서 다룬다.

- **경로** · `{id}`와 상세 설명의 `:id`는 같은 자리다. 실제 호출에는 해당 리소스의 ID를 넣는다. `/api/v1` 아래의 업무는 [Express 진입점](../src/app.ts)에서 해당 라우터로 전달된다.
- **권한** · 공개와 세션 불필요로 표시한 업무 외에는 로그인해야 한다. 기본 프로필은 첫 활동을 등록한 상태다. 의뢰인과 프리랜서는 각 거래에서 맡은 역할이며, 관리 권한은 [유효한 별도 부여 기록](../src/middleware/admin.middleware.ts)으로 확인한다.
- **실패** · 주요 상태만 표시했다. 로그인 필수 경로의 세션 누락은 401, 이용 제한이나 허용하지 않은 출처는 403이다. 공통 오류와 요청 제한은 [요청과 응답 규칙](#요청과-응답-규칙)을 따른다. OAuth의 302는 이동을 뜻하므로 복귀 주소에서 성공 여부를 구분한다.

[의뢰·체험](#통합-회원의-거래) · [로그인](#1-로그인과-온보딩) · [프로필](#2-사용자와-포트폴리오) · [공고](#3-프로젝트와-북마크) · [지원·알림](#4-지원과-실시간-알림) · [견적·계약](#5-견적-제안과-양측-서명) · [결제·납품](#6-테스트-결제-납품과-상호-평가) · [환불·정산](#7-결제-상태-동기화와-전액-테스트-환불) · [신고·회원](#8-신고와-회원-관리)

### 서비스 상태와 회원 인증

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/health` | 공개 | DB에 질의하고 연동 설정과 기능 상태를 반환 | 503 |
| `POST /api/auth/sign-up/email` | 공개 | 회원·이메일 계정 생성 후 세션 쿠키 발급 | 400·422 |
| `POST /api/auth/sign-in/email` | 공개 | 비밀번호 확인 후 세션 생성과 쿠키 발급 | 400·401 |
| `POST /api/auth/sign-in/social` | 공개 · Google 설정 필요 | 인증 요청 상태를 저장하고 Google 이동 주소 반환 | 400·403·404 |
| `GET /api/auth/callback/google` | Google 복귀 · 상태 검증 | 코드 교환 후 계정 확인, 세션 설정 및 화면 이동 | 302 오류 복귀 |
| `GET /api/auth/get-session` | 공개 · 본인 쿠키 | 세션과 회원 또는 null 반환, 필요시 쿠키 갱신 | 429 |
| `POST /api/auth/sign-out` | 현재 세션 | 쿠키 해제, 세션 삭제 시 해당 소켓 종료 | 403·429 |

### 신고 처리와 회원 관리

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `POST /api/v1/reports` | 로그인 · 타인 신고 | 접수 상태로 신고 저장, 이용 제한은 별도 처리 | 400·404·409 |
| `GET /api/v1/me/reports` | 로그인 · 본인 | 신고 내역과 신고자에게 공개한 결과 조회 | 400 |
| `GET /api/v1/admin/reports` | REPORTS · 비당사자 | 본인 관련 건과 신고자 ID를 뺀 검토 목록 조회 | 400·403 |
| `PATCH /api/v1/admin/reports/{id}` | REPORTS · 비당사자 | 허용된 다음 단계로 변경하고 처리 사유·이력 기록 | 400·403·404·409 |
| `GET /api/v1/admin/members` | MEMBERS | 회원 검색, 이메일을 제외한 활동·제한 정보 조회 | 400·403 |
| `PATCH /api/v1/admin/members/{id}/restriction` | MEMBERS · 타인 | 제한·해제와 이력 기록, 제한 시 세션·소켓 종료 | 400·403·404·409 |
| `GET /api/v1/admin/reports/{id}/history` | REPORTS · 비당사자 | 신고 담당자와 조치 사유 등 이력 최대 100건 조회 | 403·404 |
| `GET /api/v1/admin/members/{id}/history` | MEMBERS · 타인 | 회원의 이용 제한·해제 이력 최대 100건 조회 | 403·404 |

### 본인 정보와 공개 프로필

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/me` | 로그인 · 본인 | 비공개 작업물, 활동별 누락 항목과 관리 권한 조회 | 401·403 |
| `POST /api/v1/me/profile` | 로그인 · 본인 | 첫 활동과 기본 프로필 등록 | 400·409 |
| `PATCH /api/v1/me/profile` | 본인 프로필 | 첫 활동을 유지하고 양쪽 활동 정보 수정 | 400·404 |
| `POST /api/v1/me/avatar` | 기본 프로필 · 본인 | 이미지 검증·저장 후 공개 사진 주소 갱신 | 400·403·429·503 |
| `GET /api/v1/avatars/{id}` | 공개 | 현재 사진 또는 S3 단기 주소로 이동 | 400·404·503 |
| `GET /api/v1/clients/{id}` | 공개 · 공개 기준 충족 시 | 의뢰인 회사 정보와 받은 후기·평점 조회 | 400·404 |
| `GET /api/v1/freelancers` | 공개 | 프리랜서 검색 결과와 전체 건수 조회 | 400 |
| `GET /api/v1/freelancers/{id}` | 공개 · 공개 기준 충족 시 | 프리랜서 경력, 공개 작업물과 받은 후기·평점 조회 | 400·404 |
| `POST /api/v1/me/portfolio` | 기본 프로필 · 본인 | HTTPS 링크 또는 파일 한 건 저장, 기본 비공개 | 400·403·429·503 |
| `PATCH /api/v1/me/portfolio/{id}` | 기본 프로필 · 소유자 | 작업물 공개 여부 변경, 기존 서명 주소는 만료까지 유효 | 400·403·404·429 |
| `GET /api/v1/portfolio/{id}/file` | 공개 항목 또는 소유자 | 첨부 파일 반환 또는 90초 유효한 S3 주소로 이동 | 400·404·503 |

### 공고와 북마크 추천

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/projects` | 공개 | 조건별 공고 최대 10건과 전체 건수 조회 | 400 |
| `POST /api/v1/projects` | 기본 프로필 | 본인 명의의 비공개 초안 생성 | 400·403 |
| `GET /api/v1/projects/{id}` | 공개 · 초안은 작성자 | 공고 상세 조회, 연결된 계약 ID는 당사자에게만 제공 | 400·404 |
| `PATCH /api/v1/projects/{id}` | 기본 프로필 · 작성자 | 허용된 조건 수정 후 버전 증가, 지원 후 예산·마감 고정 | 400·403·404·409 |
| `DELETE /api/v1/projects/{id}` | 기본 프로필 · 작성자 | 지원 이력 없는 공고에 삭제 시각 기록, 노출 중단 | 403·404·409 |
| `POST /api/v1/projects/{id}/publish` | 초안 작성자 · 의뢰인 정보 완비 | 모집 시작 또는 예약으로 전환하고 버전 증가 | 400·403·404·409 |
| `POST /api/v1/projects/{id}/close` | 기본 프로필 · 작성자 | 모집 마감, 대기 지원 거절, 의뢰인과 전체 지원자 알림 | 403·404·409 |
| `GET /api/v1/me/projects` | 기본 프로필 · 본인 | 초안을 포함한 내 공고를 최근 수정순으로 조회 | 401·403 |
| `PUT /api/v1/bookmarks/{projectId}` | 기본 프로필 · 타인 공고 | 공개 공고 북마크 저장, 중복 요청은 기존 상태 유지 | 400·403·404 |
| `DELETE /api/v1/bookmarks/{projectId}` | 기본 프로필 · 본인 | 내 북마크 해제, 이미 해제한 경우에도 같은 결과 반환 | 400·403 |
| `GET /api/v1/me/bookmarks` | 기본 프로필 · 본인 | 삭제된 공고와 초안을 제외하고 최근 저장순 조회 | 401·403 |
| `GET /api/v1/me/recommendations` | 기본 프로필 · 본인 | 본인 공고와 이미 지원한 공고를 뺀 추천 최대 10건 조회 | 401·403 |
| `GET /api/v1/projects/{id}/related` | 공개 공고 | 분야나 기술이 겹치는 모집 공고 최대 3건과 추천 이유 조회 | 400·404 |

### 지원과 알림 및 운영 통계

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/projects/{id}/applications` | 기본 프로필 · 공고 작성자 | 해당 공고의 지원서와 지원자 정보 조회 | 403·404 |
| `POST /api/v1/projects/{id}/applications` | 프리랜서 정보 완비 · 타인 공고 | 대기 지원서 저장 후 공고 작성자에게 알림 | 400·403·404·409 |
| `GET /api/v1/me/applications` | 기본 프로필 · 본인 | 본인 지원서와 처리 상태, 연결된 계약 번호 조회 | 401·403 |
| `POST /api/v1/applications/{id}/accept` | 기본 프로필 · 공고 작성자 | 한 명 선정, 다른 대기자 거절, 계약 생성과 결과 알림 | 403·404·409 |
| `POST /api/v1/applications/{id}/reject` | 기본 프로필 · 공고 작성자 | 거절과 사유 기록, 해당 대기 의뢰도 철회하고 알림 | 400·403·404·409 |
| `GET /api/v1/notifications` | 로그인 · 수신자 | 알림 최대 20건과 미확인 수, 다음 커서 조회 | 400·401 |
| `PATCH /api/v1/notifications/read-all` | 로그인 · 수신자 | 기준까지 읽음 기록, 변경 시 다른 탭에도 한 번 전송 | 400·404 |
| `PATCH /api/v1/notifications/{id}/read` | 로그인 · 수신자 | 최초 읽음 시각 유지, 변경 시 해당 회원에게만 전송 | 400·404 |
| `GET /api/v1/admin/metrics` | METRICS | 기간·자료별 집계와 선택한 직전 기간 비교 반환 | 400·403·500 |

### 진행 기록과 견적

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `POST /api/v1/contracts/{id}/progress` | 계약 프리랜서 | 진행률·메모 저장 후 의뢰인 알림, 100%도 정산은 별도 | 400·403·404·409 |
| `GET /api/v1/contracts/{id}/progress` | 계약 당사자 | 최신순으로 진행 이력 조회 | 404 |
| `POST /api/v1/deliveries/{id}/revisions` | 계약 의뢰인 | 최신 납품에 수정 요청 저장, 단계 변경과 상대방 알림 | 400·403·404·409 |
| `GET /api/v1/projects/{id}/estimate-scope` | 기본 프로필 · 초안 작성자 | 분석 후보와 수량 확인 목록 조회, 외부 호출 없음 | 404·422 |
| `POST /api/v1/projects/{id}/estimates` | 기본 프로필 · 초안 작성자 | Codex 분석과 합계 검증 후 견적 저장 또는 재사용 | 404·409·422·429·502·503·504 |
| `GET /api/v1/projects/{id}/estimates` | 기본 프로필 · 공고 작성자 | 최신 견적 요약 10건과 다음 커서 조회 | 400·404 |
| `GET /api/v1/estimates/{id}` | 기본 프로필 · 공고 작성자 | 저장된 항목과 합계를 검증해 견적 상세 반환 | 404·422 |
| `POST /api/v1/estimates/{id}/apply` | 기본 프로필 · 초안 작성자 | 해당 버전의 예산 갱신, 버전 증가와 적용 시각 기록 | 404·409·422 |

### 협상과 계약 이행

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `POST /api/v1/offers/{id}/reject` | 최신 제안 수신자 | 거절 시각 기록과 제안자 알림, 협상은 유지 | 403·404·409 |
| `POST /api/v1/contracts/{id}/end-negotiation` | 체결 전 계약 당사자 | 협상 종료와 선정 취소, 재모집 또는 마감 후 양측 알림 | 400·404·409 |
| `POST /api/v1/projects/{id}/cancel` | 체결 전 공고 작성자 | 사유 기록, 공고 취소와 대기 지원 거절 또는 협상 종료, 당사자 알림 | 400·403·404·409 |
| `GET /api/v1/contracts/{id}/pdf` | 계약 당사자 · 양측 서명 완료 | 양측 서명과 계약 문안을 담은 PDF 생성 | 401·404·409 |
| `GET /api/v1/contracts` | 로그인 · 당사자 | 본인이 참여한 계약 목록 조회 | 401·403 |
| `GET /api/v1/contracts/{id}` | 계약 당사자 | 제안·서명 정보와 납품·결제·후기 조회, 자필 그림 제외 | 404 |
| `POST /api/v1/contracts/{id}/offers` | 협상·서명 중인 당사자 | 버전 증가와 합의 초기화, 새 제안·대화 저장 및 알림 | 400·404·409 |
| `POST /api/v1/offers/{id}/accept` | 최신 제안 수신자 | 수락 기록, 계약 문안 생성과 서명 단계 전환, 제안자 알림 | 403·404·409 |
| `POST /api/v1/contracts/{id}/signatures` | 계약 당사자 | 현재 버전에 서명, 첫 서명은 상대에게, 체결 시 양측에 알림 | 400·404·409 |
| `POST /api/v1/contracts/{id}/deliveries` | 계약 프리랜서 | 납품 이력 추가, 검수 대기로 전환하고 의뢰인 알림 | 400·403·404·409 |
| `POST /api/v1/contracts/{id}/complete` | 계약 의뢰인 | 최신 납품 승인, 계약·공고 완료와 모의 정산 및 알림을 한 번 처리 | 400·403·404·409 |
| `POST /api/v1/contracts/{id}/reviews` | 완료 계약의 당사자 | 상대 역할별 후기 한 번 저장, 평점 반영과 상대방 알림 | 400·404·409 |

### 테스트 주문과 승인

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `POST /api/v1/contracts/{id}/orders` | 체결 계약의 의뢰인 | 전액 주문 발급 또는 재사용, 만료된 토스 주문은 조회 후 교체 | 403·404·409·502·503 |
| `GET /api/v1/payments/{orderId}` | 주문 의뢰인 | 결제 키를 제외한 주문 상태 조회, 외부 호출 없음 | 400·404 |
| `POST /api/v1/payments/confirm` | 주문 의뢰인 | 중복 승인 차단, 보관 확정 시 거래 진행과 양측 알림 | 400·404·409·503 |
| `POST /api/v1/payments/{orderId}/reconcile` | 주문 의뢰인 | 미확정 주문 조회, 보관 확정 시 거래 진행과 양측 알림 | 400·404·409·503 |

### 메시지함과 대화

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/inbox` | 로그인 · 참여자 | 문의·계약 대화와 안 읽은 상대 메시지 수 조회, 읽음은 유지 | 401·403 |
| `POST /api/v1/inquiries` | 기본 프로필 · 타인에게 문의 | 공고·프로필·지원서의 문의 개설 또는 재개, 거래 생성 없음 | 400·403·404·409 |
| `GET /api/v1/contracts/{id}/messages` | 계약 당사자 | 대화 최대 40건과 양측 읽음 위치, 읽기 전용 여부 조회 | 400·404 |
| `POST /api/v1/contracts/{id}/messages` | 계약 당사자 · 쓰기 가능 | 새 메시지 저장 후 양측에 변경 전송, 같은 요청은 재사용 | 400·404·409 |
| `PATCH /api/v1/contracts/{id}/messages/read` | 계약 당사자 | 확인 순번을 앞으로 옮긴 경우에만 양측에 전송 | 400·404 |
| `POST /api/v1/contracts/{id}/attachments` | 계약 당사자 · 쓰기 가능 | 파일 검증·저장과 메시지 등록, 새 메시지만 양측에 전송 | 400·404·409·429·503 |
| `GET /api/v1/attachments/{id}/file` | 계약 당사자 | 첨부 또는 이미지 미리보기 반환, S3는 단기 주소로 이동 | 400·404·503 |
| `GET /api/v1/inquiries/{id}/messages` | 기본 프로필 · 문의 참여자 | 대화 최대 40건과 읽음 위치, 상대와 공고 정보 조회 | 400·403·404 |
| `POST /api/v1/inquiries/{id}/messages` | 기본 프로필 · 열린 문의 참여자 | 새 메시지 저장 후 양측에 변경 전송, 같은 요청은 재사용 | 400·403·404·409 |
| `PATCH /api/v1/inquiries/{id}/messages/read` | 기본 프로필 · 문의 참여자 | 확인 순번이 커질 때만 기록하고 양측에 전송 | 400·403·404 |
| `POST /api/v1/inquiries/{id}/attachments` | 기본 프로필 · 열린 문의 참여자 | 파일과 메시지 저장 후 양측에 전송, 재전송은 파일 내용도 대조 | 400·403·404·409·429·503 |
| `GET /api/v1/inquiry-attachments/{id}/file` | 기본 프로필 · 문의 참여자 | 첨부 또는 이미지 미리보기 반환, S3는 단기 주소로 이동 | 400·403·404·503 |

### 거래 원장과 환불 및 결제 통지

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/me/payments` | 로그인 · 본인 의뢰 거래 | 승인액·환불액·순지출과 주문별 내역 조회 | 400·401 |
| `GET /api/v1/me/earnings` | 로그인 · 본인 수행 거래 | 보관액·환불과 모의 정산액·수수료·순지급액 조회 | 400·401 |
| `GET /api/v1/admin/settlements` | SETTLEMENTS 또는 REFUNDS | 주문 대조 결과와 환불 처리 이력, 불일치 내역 조회 | 400·403 |
| `POST /api/v1/payments/{orderId}/refunds` | 주문 의뢰인 · 정산 전 | 전액 환불 요청 저장과 양측 알림, 납품·정산 보류 | 400·404·409·503 |
| `POST /api/v1/admin/refunds/{id}/process` | REFUNDS · 타인 주문 | 감사 기록, 전액 취소 처리와 결과 확인 후 양측 알림 | 403·404·409·502·503 |
| `POST /api/v1/admin/settlements/{orderId}/reconcile` | SETTLEMENTS | 사유와 담당자 기록, 토스 재조회 후 승인·환불 상태 대조 | 400·403·404·409·502·503 |
| `POST /api/v1/webhooks/toss` | 세션 불필요 · 주문과 키 대조 | 일치 시 토스 재조회, 승인·취소 상태 반영과 중복 알림 차단 | 400·429·502·503 |

### 직접 의뢰

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/me/invitations` | 로그인 · 의뢰 당사자 | 본인이 주고받은 직접 의뢰 전체 조회 | 401·403 |
| `GET /api/v1/me/invitations/history` | 로그인 · 의뢰 당사자 | 방향·상태별 직접 의뢰 최대 10건과 다음 커서 조회 | 400·401 |
| `POST /api/v1/invitations` | 공고 작성자 · 의뢰인 정보 완비 | 모집 중인 본인 공고의 의뢰 저장과 수신자 알림 | 400·403·404·409 |
| `POST /api/v1/invitations/{id}/accept` | 의뢰 수신자 · 프리랜서 정보 완비 | 선정과 계약 생성, 다른 대기자 거절, 발신자와 탈락자 알림 | 403·404·409 |
| `POST /api/v1/invitations/{id}/decline` | 기본 프로필 · 의뢰 수신자 | 대기 의뢰를 거절하고 발신자에게 알림, 계약 생성 없음 | 403·404·409 |
| `POST /api/v1/invitations/{id}/withdraw` | 기본 프로필 · 의뢰 발신자 | 대기 의뢰를 철회하고 수신자에게 알림, 계약 생성 없음 | 403·404·409 |

### 개인 체험 거래

| 메서드와 전체 경로 | 권한 | 처리 결과와 부수 효과 | 주요 실패 |
| --- | --- | --- | --- |
| `GET /api/v1/practice` | 로그인 · 본인 | 본인 체험 거래만 최근 수정순으로 조회 | 401·403 |
| `POST /api/v1/practice` | 로그인 · 예시 대상 한정 | 개인 거래 시작 또는 같은 방식의 진행 건 재개 | 400·404·409·429 |
| `GET /api/v1/practice/{id}` | 로그인 · 본인 | 본인의 체험 거래 상세 조회, 결제 키 제외 | 401·404 |
| `GET /api/v1/practice/{id}/pdf` | 본인 · 체험 계약 서명 완료 | 본인 이름과 예시 상대의 자동 서명을 구분해 PDF 생성 | 401·404·409 |
| `POST /api/v1/practice/{id}/actions` | 로그인 · 본인 | 단계별 서명·모의 결제·납품·검수·후기 중 하나 기록, 버전 증가 | 400·404·409 |
| `POST /api/v1/practice/{id}/order` | 본인 · 체험 계약 서명 완료 | 토스 테스트 주문 번호·시각 저장 또는 유효 주문 재사용 | 400·404·409·429·503 |
| `POST /api/v1/practice/{id}/confirm` | 체험 주문 소유자 | 금액 대조 후 토스 승인, 미확정이면 새 결제 보류 | 400·404·409·429·503 |
| `POST /api/v1/practice/{id}/reconcile` | 체험 주문 소유자 | 토스 승인 결과만 재조회, 성공 시 진행·거절 확정 시 주문 해제 | 404·409·429·503 |

## 통합 회원의 거래

일반 회원은 같은 세션에서 공고 게시와 지원, 직접 의뢰와 수신을 모두 할 수 있다. 모든 변경은 본인 인증과 해당 거래의 소유권을 확인한다.

| 경로 | 처리 기준 |
| --- | --- |
| `POST /invitations` | 내 모집 공고의 `projectId`, 확인한 `projectVersion`, 수신자 `freelancerId`, 앞뒤 공백을 뺀 `message`(1~1,000자)를 받는다. 의뢰와 수신자 알림을 저장하고 201과 `{id}`를 반환한다. |
| `GET /me/invitations` | 기존 클라이언트용으로 본인이 주고받은 내역 전체를 배열로 반환한다. 각 항목은 아래 이력 조회와 같은 정보를 담는다. |
| `GET /me/invitations/history` | `direction?`, `status?`, `cursor?`로 내 의뢰를 조회한다. 응답은 `{items, nextCursor}`이며 한 번에 최대 10건이다. |
| `POST /invitations/:id/accept` | 프리랜서 필수 정보를 채운 수신자가 수락한다. 공고 선정과 계약 생성을 함께 처리하고 `{contractId}`를 반환한다. |
| `POST /invitations/:id/decline` | 수신자가 거절한다. `DECLINED`와 응답 시각 기록 후 발신자에게 알리고 `{contractId:null}`을 반환한다. |
| `POST /invitations/:id/withdraw` | 발신자가 철회한다. `WITHDRAWN`과 응답 시각 기록 후 수신자에게 알리고 `{contractId:null}`을 반환한다. |
| `POST /practice` | `{kind,targetId,amount,duration,scope}`로 예시 공고(01~24번)에 지원(`APPLY`)하거나 예시 프로필(01~20번)에 직접 의뢰(`DIRECT`, `title` 추가)한다. 같은 대상·방식으로 진행 중인 건을 재사용한다. 새 건의 대상이 없거나 본인이면 404다. |
| `GET /practice`, `GET /practice/:id` | 본인 목록 또는 상세만 반환한다. [개인 거래 응답](../src/modules/practice-trades/practice.schema.ts)은 `status,version,paymentPending,delivery,fee,net` 등을 담는다. 결제 키는 제외한다. |
| `GET /practice/:id/pdf` | 서명을 마친 본인만 [개인 거래 계약서](../src/modules/practice-trades/practice.pdf.ts)를 `WorkBridge-practice-contract.pdf`로 내려받는다. 계약 번호·제목·금액·기간·업무 범위와 양측 역할을 담고 본인이 입력한 서명자 이름과 예시 상대의 자동 서명을 구분한다. 서명 시각은 따로 저장하지 않아 표시하지 않는다. 결제 전부터 후기 작성 후까지 가능하다. 비회원은 401, 타인 또는 없는 거래는 404, 미서명은 409다. 응답은 `application/pdf`이며 `Cache-Control: private, no-store`를 지정한다. |
| `POST /practice/:id/actions` | `{version,action}`으로 현재 단계를 확인한다. `SIGN`은 `name,consent:true`, `PAY`는 모의 결제, `DELIVER`는 지원자의 `message`, `APPROVE`는 의뢰인의 검수, `REVIEW`는 `rating,comment`를 사용한다. 갱신된 거래를 반환한다. |
| `POST /practice/:id/order` | 서명 후 `{version}`으로 유효한 토스 테스트 주문을 재사용하거나 발급한다. 응답은 `{orderId,amount}`다. |
| `POST /practice/:id/confirm` | `{orderId,amount,paymentKey}`를 검증한 뒤 토스에 승인을 요청하고 거래를 반환한다. 금액이나 주문 불일치는 400이다. |
| `POST /practice/:id/reconcile` | 본문 없이 미확정 건을 재조회해 거래를 반환한다. 새 승인을 요청하지 않는다. |

[개인 거래](../src/modules/practice-trades/practice.service.ts)는 결제 후 지원자라면 납품으로, 의뢰인이라면 예시 상대가 납품한 결과물의 검수로 넘어간다. 납품 또는 승인 시 수수료 10%와 순지급액을 계산한다. 거래와 후기는 본인 기록에만 남고 회원 간 거래의 Webhook이나 관리자 원장에는 합치지 않는다.

같은 카드 승인 요청이 겹치면 먼저 접수한 요청만 결제사로 보낸다. `paymentPending: true`이면 새 주문과 바로 결제가 차단된다. `POST /practice/:id/reconcile`로 기존 주문을 확인한다. 실패가 확정되면 주문 정보를 해제하고 버전을 올린 뒤 409 `PAYMENT_DECLINED`를 반환한다. 이때 최신 거래를 열어 다시 결제할 수 있다. 응답을 기다리는 동안 주문이 바뀌면 409 `STAGE_CHANGED`를 반환하고 현재 주문을 유지한다.

### 직접 의뢰의 조회와 응답

- **발송 조건** · 공고를 잠근 뒤 소유권과 버전, 모집 기간, 의뢰인 프로필과 수신 자격을 확인한다. 본인·예시 계정·예시 공고는 403, 의뢰할 수 없는 프리랜서는 404다. 모집 시작 시각이 지난 예약 공고는 발송 중에 게시하고 새 게시 버전을 의뢰에 저장한다. 시작 전은 409 `NOT_STARTED`다.
- **중복 방지** · 같은 공고 버전에서 한 명의 답변만 기다릴 수 있다. 같은 회원에게 재발송하면 409 `ALREADY_INVITED`, 다른 사람의 답변을 기다리는 중이면 409 `INVITATION_PENDING`이다. 해당 공고에 이미 지원한 회원도 409로 차단한다. 발송 뒤 지원한 회원의 지원서를 직접 거절하면 현재 버전의 대기 의뢰도 취소하고 두 결과를 함께 알린다.
- **목록 조회** · `direction`은 `sent` 또는 `received`다. `status`는 `PENDING`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `EXPIRED` 중 하나다. 생략한 조건은 전체로 본다. 만료 여부를 계산하고 필터를 적용한 뒤 발송 시각과 의뢰 ID의 내림차순으로 정렬한다. 응답에는 `Cache-Control: private, no-store`를 설정한다.
- **다음 페이지** · 예를 들어 `GET /me/invitations/history?direction=received&status=PENDING`은 답변을 기다리는 수신 건만 조회한다. 같은 조회 조건에 직전 응답의 `nextCursor`를 `cursor`로 추가한다. 값이 `null`이면 마지막이다. 기준 의뢰가 처리돼도 이어 읽을 수 있다. 타인·반대 방향의 번호는 400 `INVALID_CURSOR`, 잘못된 필터나 임의 회원 지정은 400 `INVALID_INPUT`이다.
- **표시 정보** · [의뢰 응답 형식](../src/openapi/invitations.ts)은 발송 당시 공고 버전, 당사자 이름, 의뢰문, 발송·처리 시각과 계약 번호를 담는다. `terms`는 유효한 대기 건에만 공고 예산·기간·마감 시각을 담고 나머지는 `null`이다. 공고를 열 수 없으면 `projectAvailable`은 `false`다. 이미 수락·거절·취소한 이력은 공고가 사라져도 그대로 남는다.
- **만료** · 미처리 건의 `expirationReason`은 공고 접근 불가 `PROJECT_UNAVAILABLE`, 모집 종료 `RECRUITMENT_ENDED`, 버전 변경 `PROJECT_CHANGED`, 과거 지원 거절 `APPLICATION_REJECTED` 순으로 판정한다. 사유가 있으면 표시 상태는 `EXPIRED`이며, 없으면 사유는 `null`이다. 과거 지원 거절로 남은 대기 건은 다른 회원에게 새로 보낼 때 함께 철회한다.
- **응답 처리** · 당사자가 아니거나 잘못된 쪽에서 답하면 404다. 이미 처리했거나 버전이 바뀌면 409, 공고 삭제는 404다. [수락 함수](../prisma/migrations/202612280021_invitations/migration.sql)는 대기 지원서가 있다면 제안 금액과 기간을 유지하고, 없으면 공고 조건으로 만든다. 한 명을 선정하고 다른 대기자를 거절하며 계약을 한 건만 만든다. 알림은 저장이 확정된 뒤 전송한다.

## 요청과 응답 규칙

- JSON 본문은 `Content-Type: application/json`으로 전송한다. 업무 API의 JSON 제한은 1 MiB다. 파일은 `multipart/form-data`로 보낸다. 경로의 `:id`는 실제 식별자로 교체한다. 표에서 `?`를 붙인 입력 필드는 선택 사항이다.
- 브라우저는 세션 쿠키를 포함해 요청한다. 로컬에서는 `credentials: "include"`를 설정한다. 서버가 세션, 기본 프로필과 대상 소유권을 확인한다.
- `/api/v1`의 변경 요청은 JSON을 읽기 전에 출처를 확인한다. `Origin`이 설정된 프론트 주소와 다르거나, 쿠키가 있는데 `Origin`이 없거나, `Sec-Fetch-Site`가 `cross-site`이면 403 `ORIGIN`으로 거절한다. `/api/auth`의 본문과 출처는 Better Auth가 직접 처리한다.
- 성공은 별도 표시가 없으면 HTTP 200이다. 객체나 배열을 직접 반환한다. 금액은 원화 정수, 기간은 일 단위 정수, 시각은 ISO 8601 문자열이다.
- 업무 오류는 보통 `{code,message,fields?}`다. 예를 들어 이미 지원한 공고에 다시 지원하면 HTTP 409와 `{"code":"ALREADY_APPLIED","message":"이미 지원한 공고입니다."}`를 받는다. 인증 모듈과 업로드 요청 제한은 자체 오류 형식을 쓸 수 있다.

| 상태 | 의미와 호출자 처리 |
| --- | --- |
| 400, 413, 415 | 업무 API의 JSON 형식 오류는 400, 1 MiB 초과는 413, 지원하지 않는 문자 인코딩이나 압축 방식은 415다. 세 경우 모두 `BAD_BODY`로 응답한다. 400 `INVALID_INPUT`은 입력값 검사 오류로, `fields`에 해당 필드 경로가 담긴다. |
| 401, 403, 404 | 로그인 필요, 역할·소유권·출처 불일치, 리소스 없음 또는 비공개 대상이다. |
| 409 | 중복·상태·버전 충돌이다. 상세를 재조회한 뒤 현재 가능한 동작을 안내한다. |
| 422 | 견적 등 요청 내용을 처리할 수 없는 경우다. 오류 코드에 맞춰 분석 범위나 견적 항목을 확인한다. |
| 429 | 요청 제한이다. 개인 거래 시작·주문·승인·재조회는 회원별 합산 분당 20회, 견적 생성은 사용자별로 분당 5회, 채팅 첨부는 사용자별로 분당 15회다. 포트폴리오 등록·공개 범위 변경은 IP별로 분당 15회, 프로필 사진은 10회, 토스 Webhook은 90회다. |
| 500, 502, 503, 504 | 내부 오류, 외부 서비스 응답 문제, 서비스 이용 불가, 응답 시간 초과다. 결제 승인 결과가 불분명하면 기존 주문부터 조회한다. |

## 1. 로그인과 온보딩

Better Auth가 `/api/auth`의 인증 응답과 쿠키를 관리한다. 가입 뒤 첫 활동을 선택하지 않은 사용자에게는 프로필 등록 화면을 보여 준다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | 비회원. `{name,email,password}`. 비밀번호 8~128자 | `{user,token}`과 세션 쿠키. 사용자와 로그인 계정을 만든다. 이메일 중복은 422다. |
| `POST /api/auth/sign-in/email` | `{email,password}` | `{user,token,redirect,url?}`과 세션 쿠키. 로그인 정보 불일치는 401이다. |
| `POST /api/auth/sign-in/social` | `{provider:"google",callbackURL,errorCallbackURL?}`. Google 설정 필요 | `{redirect,url}`을 받으면 브라우저가 Google 인증을 시작한다. |
| `GET /api/auth/callback/google` | Google이 보낸 `state`와 `code` 또는 `error` | 검증 후 302로 복귀한다. 성공하면 세션 쿠키를 설정한다. |
| `GET /api/auth/get-session` | 현재 쿠키 | `{user,session}` 또는 `null`. |
| `POST /api/auth/sign-out` | 현재 세션 쿠키 | `{success:true}`. 쿠키를 해제하고 삭제한 세션에 속한 소켓을 끊는다. |

Google 로그인은 서버에 설정된 클라이언트와 상태 검증을 거친다. OAuth 토큰을 암호화해 저장하며 동일 이메일만으로 계정을 자동 연결하지 않는다. 이용 제한 중에는 세션 생성과 인증이 필요한 업무 요청을 차단한다.

### Google 로그인 복귀 경로

Google에 등록하는 운영 콜백은 `https://workbridge.hongsik.blog/api/auth/callback/google`이다. [가입·로그인 화면](../../frontend/src/features/auth/AuthForm.tsx)이 지정하는 `callbackURL`은 이 처리가 끝난 뒤 브라우저가 열 주소다. [복귀 경로 검사](../../frontend/src/features/auth/redirect.ts)를 통과한 내부 주소만 `next`에 담는다.

| 콜백 입력 | 서버 처리와 화면 이동 |
| --- | --- |
| 유효한 `state`와 `code` | Google과 코드를 교환해 사용자 정보를 확인한다. 세션을 생성하면 `/onboarding`으로 이동한다. 예를 들어 `?next=%2Fcontracts`가 있으면 온보딩을 마친 뒤 계약 목록으로 돌아간다. |
| 유효한 `state`와 `error=access_denied` | 동의 취소다. 화면이 지정한 `errorCallbackURL`에 따라 시작한 `/sign-in` 또는 `/sign-up`으로 돌아가 재시도 방법을 안내한다. |
| `state` 누락 또는 검증 실패 | 새 세션을 만들지 않는다. 상태가 없으면 기본 오류 주소 `/sign-in?error=state_not_found`로 돌아간다. 계정 자동 연결이 차단된 경우의 `account_not_linked`와 구분한다. |

콜백의 302 응답만으로 로그인 성공을 판단하지 않는다. 복귀 후 세션 조회로 회원을 확인한다. 검증 기록에는 토큰·쿠키·인증 코드와 전체 콜백 URL을 남기지 않는다.

## 2. 사용자와 포트폴리오

이하 표에서 업무 API의 `/api/v1`은 생략한다. [프로필 라우터](../src/modules/profile/profile.route.ts)와 [파일 저장소](../src/integrations/s3/s3.client.ts)가 처리한다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `GET /health` | 공개 | DB 확인에 실패하면 503 `DATABASE_UNAVAILABLE`을 반환한다. 성공하면 `status: "ok"`, `aiProvider`, 설정 여부 `googleEnabled`, `aiEnabled`, `s3Enabled`, `tossEnabled`, 동작 가능 여부 `estimateEnabled`, `uploadEnabled`, `mockPaymentsEnabled`를 반환한다. 토스 설정 시 공개 테스트 키 `tossClientKey`를 포함한다. CLI나 외부 API를 호출하지 않는다. |
| `GET /me` | 로그인 | `{id,name,image,email,profile,missingFields,missingClientFields,missingFreelancerFields,permissions}`. 첫 활동과 각 역할별로 빠진 항목을 구분한다. 프로필에는 본인의 비공개 작업물도 포함한다. 온보딩 전에는 `profile: null`이다. |
| `POST /me/profile` | 로그인. `role`과 선택 프로필 필드 | 201, 새 프로필. 역할은 `CLIENT` 또는 `FREELANCER`다. 중복 생성은 409다. |
| `PATCH /me/profile` | 본인. 아래 역할별 필드 중 하나 이상 | 수정된 프로필. 역할은 변경할 수 없다. |
| `POST /me/avatar` | 프로필을 만든 본인. `file`로 PNG·JPEG·WebP 한 개, 최대 5 MiB | 공개 사진을 등록하거나 교체하고 캐시 갱신용 버전이 포함된 `{image}`를 돌려준다. |
| `GET /avatars/:id` | 공개. 사용자 ID | 현재 사진을 이미지로 반환하거나 S3 서명 URL로 302 이동한다. |
| `GET /clients/:id` | 공개 | 의뢰인 소개·회사명·사업 분야·웹사이트, 받은 후기·태그·개수·평균. 의뢰인으로 시작했거나 회사명과 사업 분야를 모두 등록한 경우에 공개하고, 그 외에는 404다. |
| `GET /freelancers` | 공개. `search` 200자, `skill` 40자, `page` 기본 1, `pageSize` 기본 12·최대 100 | `{items,total}`. 이름·소개·경력·기술을 검색하고 기술로 필터링한다. 각 항목은 `id,name,image,bio,skills,portfolioCount,reviewCount,averageRating`을 포함한다. |
| `GET /freelancers/:id` | 공개 | 이름·사진·공개 프로필, 공개 포트폴리오, 받은 리뷰·태그·개수·평균. 프리랜서로 시작했거나 활동 분야와 기술을 모두 등록한 경우에 공개하고, 그 외에는 404다. |
| `POST /me/portfolio` | 기본 프로필을 만든 본인. `title` 1~120자, `isPublic?`, HTTPS `url` 또는 `file` 중 하나 | 201, `{id,title,url,isPublic,contentType}`. 기본 비공개. PNG·JPEG·WebP·PDF 한 개, 최대 5 MiB다. 링크와 파일을 함께 보내면 400이다. |
| `PATCH /me/portfolio/:id` | 기본 프로필을 만든 소유자. `{isPublic:boolean}` | 변경한 항목을 반환한다. 타인의 항목은 404, 기본 프로필 미등록은 403이다. |
| `GET /portfolio/:id/file` | 공개 항목은 누구나, 비공개 항목은 소유자 | S3 사용 시 90초간 유효한 URL로 302 이동한다. 개발용 로컬 저장소에서는 첨부 파일을 반환한다. 미허용·링크 전용 항목은 404다. |

`bio`는 공통이다. 의뢰인은 `companyName,industry,website`를, 프리랜서는 `category,career,skills,yearsExperience,hourlyRate`를 입력할 수 있다. 최초 등록은 시작 활동만으로 가능하다. 최초 등록 시 선택과 무관한 항목은 400 `PROFILE_ROLE`로 거부하며 등록 후에는 누구나 양쪽 필드를 수정할 수 있다. 공고 게시 전에는 소개·회사명·사업 분야, 지원 전에는 소개·활동 분야·기술·경력 연수·시간당 단가·포트폴리오 1건 이상을 확인한다. 누락 시 409 `PROFILE_INCOMPLETE`와 `fields`를 확인해 보완한다. 공개 프로필에는 이메일과 비공개 자료를 표시하지 않는다. 양측의 `averageRating`은 받은 후기가 없으면 `null`이다.

사진과 작업물은 첫 활동을 등록한 회원이라면 어느 쪽으로 시작했든 올릴 수 있다. 미등록은 파일을 처리하기 전에 403으로 거절한다. 사진·작업물·대화 첨부에 쓰는 PNG·JPEG·WebP는 본문을 읽지 못하면 400 `BAD_FILE`로 거절한다. 정상 이미지는 원본을 저장한다.

파일은 비어 있지 않아야 하며 업로드 시 선언한 MIME과 실제 바이트로 판별한 형식이 일치해야 한다. Express는 초과 용량이나 잘못된 형식을 400으로 거부한다. 운영 nginx의 요청 본문 제한인 6 MiB를 넘으면 413이 먼저 반환될 수 있다. S3 장애 또는 권한 오류는 503 `STORAGE_UNAVAILABLE`로 처리한다. 실패 후에는 파일을 다시 시도하거나 HTTPS 링크를 등록할 수 있다.

비공개로 전환하면 다른 사용자에게 새 주소를 발급하지 않는다. 발급한 URL은 최대 90초간 유효하다. 목록과 등록 응답에는 S3 객체 키와 서명 URL을 포함하지 않는다.

## 3. 프로젝트와 북마크

[공고 입력 규격](../src/modules/projects/project.schema.ts)에서 제목 1~120자, 설명 1~10,000자, 분야 1~40자, 기술 최대 20개·각 1~40자를 검사한다. 기간은 1~3,650일, 예산은 0~10억 원이다. 게시 시점부터 예산은 1원 이상이어야 한다.

`startsAt`은 선택 필드다. 날짜 또는 시간대가 있는 ISO 시각을 한국 날짜의 자정으로 환산한다. `deadline`은 시간대가 있는 ISO 시각이며 시작일 이후여야 한다. 추천용 `minExperienceYears`는 0~80년, `estimatedHours`는 1~87,600시간이다. 세 필드는 `null`도 허용한다.

공고 입력의 예시는 다음과 같다. 실제 게시할 때는 마감일을 미래로 설정한다.

```json
{
  "title": "상품 검색 기능 개발",
  "description": "기술별 필터와 검색 결과 페이지를 구현합니다.",
  "category": "웹 개발",
  "skills": ["React", "Next.js"],
  "budget": 1500000,
  "duration": 21,
  "deadline": "2030-04-30T23:59:59+09:00"
}
```

공고 응답은 위 필드와 `id,ownerId,owner,version,status,createdAt,applicationCount,isBookmarked,contractId`를 포함한다. `owner`는 `{id,name,image}`다. 계약 ID는 당사자만 볼 수 있다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `GET /projects` | 공개. 아래 검색 조건 참조 | `{items: 공고[], total}`. 초안과 소프트 삭제한 공고를 제외하고 목록·전체 건수·지원자 수를 한 시점의 자료로 반환한다. |
| `GET /projects/:id` | 공개. 초안은 작성자만 | 공고 한 건. 비공개 초안은 404다. |
| `GET /projects/:id/related` | 비회원도 공개 공고로 조회 가능 | 일반 공고는 일반 공고끼리, 마켓 공고는 마켓 공고끼리 같은 분야 또는 공통 기술이 있는 모집 공고 최대 3건과 `recommendationReasons`를 반환한다. 현재 공고는 제외한다. |
| `GET /me/projects` | 기본 프로필을 등록한 회원 | 초안을 포함한 본인 공고 배열. 최근 수정순이다. |
| `POST /projects` | 기본 프로필을 등록한 회원. 위 공고 입력, `skills`는 선택 | 201, `DRAFT` 공고를 만든다. 의뢰인 필수 정보는 게시할 때 검사한다. |
| `PATCH /projects/:id` | 작성자. 공고 필드 한 개 이상과 `version?` | 초안·예약·모집 중 공고를 수정하고 버전을 올린다. 버전 불일치, 모집 시작 후 시작일 변경, 지원 이력이 있는 공고의 예산·마감 시각 변경은 409다. |
| `POST /projects/:id/publish` | 작성자. 본문 없음 | 미래 시작일이면 `SCHEDULED`, 그 외에는 `OPEN`으로 바꾼다. 예산이 없거나 마감 시각이 지났으면 400이다. |
| `POST /projects/:id/close` | 작성자. 본문 없음 | `CLOSED` 공고. 남은 대기 지원서를 일괄 거절하고 의뢰인과 기존 거절자를 포함한 지원자 전원에게 알린다. 기존 거절 사유는 유지한다. 예약·모집 중인 공고만 처리한다. |
| `DELETE /projects/:id` | 작성자 | `{id}`. 지원 이력이 없는 초안·예약·모집·마감 공고에 `deletedAt`을 기록한다. 관련 자료는 보존하고 노출을 중단한다. 지원 이력이 있으면 409다. |
| `POST /projects/:id/cancel` | 작성자. `{version,reason,contractId?}`, 사유 2~300자 | `{id,status:"CANCELLED"}`. 예약·모집·마감 단계에는 공고 버전으로 대기 지원을 거절하고 알린다. 협상·서명 중에는 계약 ID와 계약 버전을 사용해 협상도 종료한다. 체결 후에는 취소할 수 없다. |
| `PUT /bookmarks/:projectId` | 로그인 및 기본 프로필 등록 | `{isBookmarked:true}`. 다른 회원의 공개 공고를 저장한다. 반복해도 한 건만 남는다. 본인 공고는 403, 초안·삭제된 공고는 404다. |
| `DELETE /bookmarks/:projectId` | 로그인 및 기본 프로필 등록 | `{isBookmarked:false}`. 본인이 저장한 항목만 해제한다. |
| `GET /me/bookmarks` | 로그인 및 기본 프로필 등록 | 본인이 저장한 공고를 최근 저장순으로 반환한다. 초안과 삭제된 공고는 제외한다. |
| `GET /me/recommendations` | 로그인 및 기본 프로필 등록 | 모집 중인 공고 최대 10건과 각 공고의 추천 이유(`recommendationReasons`)를 반환한다. |

북마크와 개인 추천은 첫 활동으로 의뢰인과 프리랜서 중 어느 쪽을 선택해도 이용할 수 있다. 비회원은 401, 로그인 후 기본 프로필을 등록하지 않은 회원은 403(`PROFILE_REQUIRED`)을 받는다.

- 일반 회원의 개인 추천에서는 다른 일반 회원의 공고와 개인 지원이 가능한 기존 마켓 공고(01~24번)를 함께 비교한다. 마켓 계정은 기존처럼 마켓 공고만 추천받는다.
- 본인 공고와 본인이 이미 지원한 공고는 제외한다. 마켓 공고의 개인 지원은 본인의 `practice_trades`에서 `APPLY` 기록으로 확인한다. 다른 회원의 지원이나 본인의 직접 의뢰는 영향을 주지 않는다. 지원해도 북마크는 유지된다.
- 분야·기술·경력이 맞거나 시간당 단가에 예상 작업 시간을 곱한 금액이 예산 이내면 가점을 준다. 비교할 정보가 없으면 해당 항목은 0점이다. 동점이면 등록 시각, 공고 ID 순으로 내림차순 정렬한다. 후보가 없으면 빈 배열을 반환한다.

`GET /projects`의 쿼리 조건은 모두 선택 사항이다.

- `search`는 제목·본문·기술 태그의 일부와 일치해도 된다. `category`와 `skill`은 분야와 기술 이름 전체를 비교한다. 영문 대소문자를 구분하지 않고 `%`, `_`, `\`도 글자 그대로 찾는다. URL에서 `%` 한 글자는 `%25`로 보낸다.
- `minBudget`과 `maxBudget`은 양 끝값을 포함한다. 빈 값이나 공백만 보내면 해당 조건을 생략한다. `0`은 0원으로 적용한다.
- `status`는 기본 `OPEN`이며 `SCHEDULED`, `CLOSED`, `MATCHED`, `IN_PROGRESS`, `COMPLETED`, `ALL`도 허용한다. 서버는 예약 전환 작업과 별도로 조회 시점의 DB 시각으로 실제 모집 상태를 판단한다. `deadlineFrom`과 `deadlineTo`는 한국 시간의 양 끝 날짜를 포함한다.
- `sort`는 기본 `latest`, 마감 임박순 `deadline`, 높은 예산순 `budget` 중 하나다. `page`는 1~100,000, `pageSize`는 1~10이다. 기본은 첫 페이지 10건이다.

## 4. 지원과 실시간 알림

지원서 응답은 `id,projectId,freelancerId,amount,duration,message,status,rejectionReason,createdAt,freelancer,project,contractId`로 구성된다. 공고를 등록한 의뢰인과 지원자 본인만 지원서 내용을 열람할 수 있다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `POST /projects/:id/applications` | 프리랜서 필수 정보를 채운 회원. `{amount,duration,message}`, 1원~10억 원, 1~3,650일, 제안 1~5,000자 | 201, 대기 지원서. 의뢰인에게 알림을 보낸다. 본인 공고나 일반 회원의 예시 공고 지원은 403, 중복·마감 후 지원은 409다. |
| `GET /projects/:id/applications` | 공고 작성자 | 해당 공고 지원서 배열. 다른 의뢰인의 접근은 403이다. |
| `GET /me/applications` | 기본 프로필을 등록한 회원 | 본인의 지원서 배열. |
| `POST /applications/:id/accept` | 공고 작성자 | `{contractId}`. 선택한 지원서를 수락하고 대기자 자동 거절·계약 생성·알림 기록을 함께 커밋한다. 중복 선정은 409다. |
| `POST /applications/:id/reject` | 공고 작성자. `{reason?}`, 사유 최대 500자 | 거절된 지원서와 사유. 당사자에게 알린다. 처리한 지원서는 409다. |
| `GET /notifications` | 로그인. `cursor?`는 직전 응답의 `nextCursor` | `{items,unreadCount,nextCursor}`. 목록 최대 20건과 전체 미확인 수는 같은 시점을 기준으로 한다. 마지막 커서는 `null`이다. 다른 사용자의 커서는 400이다. |
| `PATCH /notifications/read-all` | 로그인. `{throughId}`에 조회 당시 첫 페이지 맨 위 알림 ID를 보낸다. | `{count,unreadCount}`. 새로 읽은 건수와 남은 미확인 건수다. 기준 알림이 없거나 다른 회원의 것이면 404다. |
| `PATCH /notifications/:id/read` | 알림 수신자 | `{id,type,title,message,link,createdAt,readAt}`. 첫 읽음 시각은 유지한다. 타인의 알림은 404다. |

[알림 목록](../src/modules/notifications/notification.service.ts)은 `createdAt`이 최신인 순서로, 같은 시각에는 ID 내림차순으로 정렬한다. 일괄 읽음은 기준 알림과 그보다 오래된 본인 알림에 적용하며 아직 불러오지 않은 페이지도 포함한다. [수신자별 저장 순서](../prisma/migrations/202612290002_notification_order/migration.sql)를 지키므로 먼저 시작한 업무라도 목록 조회 후에 저장이 확정된 알림은 미확인으로 남는다.

직접 의뢰의 발송·거절·철회 알림은 `/invitations`로, 수락 알림은 해당 계약으로 연결된다. [알림 화면](../../frontend/src/features/notifications/NotificationInbox.tsx)은 미확인 알림을 클릭하면 읽음을 저장한 뒤 허용된 내부 경로를 연다.

`REVIEW_CREATED`는 목록과 개별 읽음 응답에서 수신자가 후기를 받은 역할의 공개 조건을 확인한다. 공개된 경우에는 해당 프로필의 `#reviews`, 공개되지 않으면 당사자 전용 `/contracts/:id`로 연결한다. 이미 읽은 후기도 클릭하면 개별 읽음 응답의 최신 `link`로 이동한다. 최초 읽음 시각은 바뀌지 않는다.

### 실시간 이벤트와 재연결

[Socket.IO 서버](../src/realtime/socket.ts)는 `/socket.io/` 연결 시 출처와 세션 쿠키를 확인한다. `Origin`이 있으면 웹 주소와 같아야 하며, 없으면 `Sec-Fetch-Site: cross-site` 요청을 거부한다. 세션을 연장하지 않고 만료·폐기·이용 제한 여부를 확인한 뒤 서버가 `user:{userId}`와 `session:{sessionId}` 룸을 지정한다. 브라우저가 수신자를 지정하거나 알림을 직접 생성하는 경로는 없다.

아래 여섯 이벤트는 모두 [서버에서 브라우저로](../src/realtime/notification.socket.ts) 보낸다. 원문·파일·상대 개인정보는 실어 보내지 않는다. 예를 들어 `chat:changed`로 `{"contractId":"contract_1","sequence":7}`을 받으면 해당 계약의 메시지를 HTTP로 다시 읽는다.

| 이벤트 | 수신 대상과 내용 | 복구와 갱신 |
| --- | --- | --- |
| `notification:created` | 수신자의 모든 연결에 `{id}` | 트랜잭션 커밋 후 발송한다. 알림과 관련 목록을 다시 조회한다. |
| `notification:read` | 읽은 계정의 모든 연결에 `{id}` | 개별 또는 일괄 읽음에 실제 변경이 있으면 발송한다. 일괄 처리 시 기준 ID로 한 번 알린다. |
| `inquiry:changed` | 두 문의 참여자에게 `{inquiryId,sequence}` | 새 메시지나 첨부를 저장한 뒤 메시지함과 열린 문의를 갱신한다. |
| `inquiry:read` | 두 문의 참여자에게 `{inquiryId,sequence}` | 마지막으로 읽은 순번이 커지면 메시지함의 안 읽은 수와 대화의 읽음 표시를 갱신한다. |
| `chat:changed` | 두 계약 당사자에게 `{contractId,sequence}` | 메시지·첨부·제안 저장 후 메시지함과 대화, 관련 계약을 다시 조회한다. |
| `chat:read` | 두 계약 당사자에게 `{contractId,sequence}` | 읽음 순번이 앞으로 이동하면 메시지함과 두 사람의 읽음 위치를 다시 조회한다. |

- **전송과 복구** · 전송에 실패해도 이미 저장한 결과는 유지한다. [브라우저 구독](../../frontend/src/features/notifications/useNotifications.ts)은 연결 때마다 `GET /notifications`와 `GET /inbox`, 열린 대화와 거래 목록을 다시 조회한다. 같은 이벤트가 반복돼도 미확인 수를 직접 더하지 않는다. 새 알림 안내는 알림 ID로 구분한다.
- **연결 종료** · 현재 단일 서버에서 로그아웃은 해당 세션만, 회원 제한은 그 회원의 모든 세션을 폐기한다. 수신 그룹에 들어가기 직전까지 폐기와 만료를 확인하며 연결 후에는 최대 30초 간격으로 세션과 제한을 재확인한다. 서버가 연결을 끊으면 브라우저가 해당 회원의 알림·대화 캐시를 비우고 로그인 상태를 다시 조회한다.

### 메시지함과 계약 전 문의

상단 메뉴의 **메시지함**은 `GET /inbox`로 로그인한 회원의 대화를 최근 메시지순으로 가져온다. [메시지함 서비스](../src/modules/chat/inbox.service.ts)는 첫 메시지를 보낸 대화만 표시한다. 같은 두 사람의 공고 문의, 프로필 문의, 계약 대화도 각각 별개 항목이다. 목록을 보는 것만으로 메시지를 읽음 처리하지 않는다.

- 응답은 `{items,unreadCount}`다. 각 항목의 `kind`가 `INQUIRY`이면 `id`가 문의 번호, `CONTRACT`이면 계약 번호다.
- `counterpart`는 상대방의 `{id,name,image}`다. `project`는 `{id,title}`이며 프로필 문의에서는 `null`이다. `lastMessage`는 마지막 본문 앞 120자 또는 ‘첨부파일’, `updatedAt`은 마지막 메시지의 시각이다.
- 각 항목의 `unreadCount`는 내가 읽은 순번 다음부터 **상대방이 보낸 메시지 수**다. 상단에 표시하는 수는 모든 항목의 합계다. 예를 들어 공고 문의 2건과 계약 대화 1건이 안 읽은 상태면 3으로 표시한다. 알림함의 읽음 처리는 이 값에 영향을 주지 않는다.

문의 시작과 이용에는 로그인과 기본 프로필이 필요하다. `POST /inquiries`에 다음 중 **한 필드만** 보낸다. [문의 서비스](../src/modules/chat/inquiry.service.ts)가 상대를 확인하고 새 대화나 기존 대화의 `{id}`를 200으로 돌려준다. 문의를 열거나 메시지를 보내도 지원서·직접 의뢰·계약은 생성되지 않는다.

| 문의를 여는 화면 | 입력 | 연결되는 상대와 대화 |
| --- | --- | --- |
| 프로젝트 상세 | `{projectId}` | 다른 회원이 모집 중인 공고의 작성자와 대화한다. 지원 전에도 시작할 수 있다. |
| 프리랜서 프로필 | `{freelancerId}` | 공개 프리랜서와 공고 없이 대화한다. 두 사람이 서로의 프로필에서 시작해도 같은 대화를 연다. |
| 지원자 목록 | `{applicationId}` | 모집 중인 공고의 작성자만 검토 중인 지원자에게 연락한다. 그 지원자가 해당 공고에서 이미 문의했다면 같은 대화를 연다. |

여러 번호를 함께 보내거나 임의의 수신자를 추가하면 400이다. 로그인하지 않으면 401, 기본 프로필이 없거나 본인에게 문의하면 403, 접근할 수 없는 대상·지원서·대화는 404다. 모집 기간 밖 공고나 검토가 끝난 지원서에서 새 문의를 시작하면 409다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `GET /inquiries/:id/messages` | 참여자. 과거 내역은 `before`에 직전 응답의 `nextBefore`를 담아 요청한다. | 최근 40건까지 순번 오름차순으로 반환한다. `items,nextBefore,readThrough,otherReadThrough,unreadCount,readOnly`와 `counterpart,project`를 포함한다. 더 오래된 내역이 없으면 `nextBefore`가 `null`이다. |
| `POST /inquiries/:id/messages` | 참여자. `{requestId,text}`, 발송 번호는 UUID v4, 본문은 공백 제거 후 1~2,000자다. | 201, 서버가 순번을 붙인 메시지다. 문의에서는 계약 조건을 제안할 수 없어 `offerId`는 `null`이다. |
| `POST /inquiries/:id/attachments` | 참여자. multipart의 `requestId,text?,file`. PNG·JPEG·WebP·PDF 한 개, 최대 5 MiB다. | 201, 첨부가 포함된 메시지다. `attachment`의 `id`는 해당 메시지 번호다. 저장 경로와 파일 지문은 응답에 포함하지 않는다. |
| `GET /inquiry-attachments/:id/file` | 참여자. 첨부 번호를 사용한다. 이미지에 `preview=1`을 주면 브라우저에서 바로 본다. | 로컬 파일을 보내거나 90초간 유효한 비공개 S3 서명 URL로 302 이동한다. 제삼자는 404다. |
| `PATCH /inquiries/:id/messages/read` | 참여자. `{sequence}`에 실제로 확인한 메시지의 양수 순번을 넣는다. | `{readThrough}`는 본인이 마지막으로 읽은 순번이다. 존재하지 않는 순번은 400이며 늦게 도착한 작은 순번은 무시한다. |

[메시지 저장 서비스](../src/modules/chat/inquiry-message.service.ts)는 같은 문의에서 같은 사람이 동일한 발송 번호로 본문과 파일을 다시 보내면 200과 기존 메시지를 반환한다. 본문이나 파일 내용이 다르면 409다. 파일은 이름 대신 내용으로 계산한 값인 **파일 지문**으로 비교한다.

공고가 마감되거나 지원자 선정으로 모집이 끝나면 `readOnly`가 `true`가 된다. 기존 문의와 첨부는 계속 보고 읽음 처리할 수 있다. 새 메시지와 첨부는 409로 거절한다. 선정된 두 사람은 계약 화면에서 별도로 대화를 이어간다. 공고와 무관한 프로필 문의는 그대로 유지된다.

## 5. 견적, 제안과 양측 서명

`GET /api/v1/health`의 `aiProvider`는 [Codex CLI 실행 조건](./external-services.md#2-codex-cli-단가-분석)에 따라 정한다. `aiEnabled`와 `estimateEnabled`는 두 Codex 모드에서 모두 `true`, 비활성 상태에서 모두 `false`다. 실제 CLI 로그인과 연결은 분석 요청으로 확인한다.

| `aiProvider` | `source` | 견적 처리 방식 |
| --- | --- | --- |
| `codex-private` | `CODEX` | 운영 비공개 워커가 실행한다. 기능명·기술명·수량·단위가 같으면 최대 24시간 동안 분석 결과를 재사용할 수 있다. |
| `codex` | `CODEX` | 웹과 인증 주소가 모두 로컬인 개발 환경에서 CLI를 직접 실행한다. |
| `disabled` | 없음 | 설정을 생략하거나 비활성화했거나 실행 조건과 맞지 않는다. 분석 요청에 503을 반환한다. |

제목과 설명에서 기능명 최대 16개, 제목·설명·기술 목록에서 기술명 최대 8개를 고른다. ‘50개 지점에 예약’과 ‘예약 50개 지점’을 같은 작업량으로 읽고 ‘로그인과 결제 기능은 제외합니다’처럼 연결된 기능은 제외한다. 수량이 없으면 `defaulted`에 기능명을 넣고 1건을 제안한다. 범위·상충·허용치 초과로 자동 결정하기 어려운 항목은 `quantityRequired`에 넣는다. 이때 `work`에 표시된 1건은 임시 값이다. `truncated`가 참이면 기능이 16개를 초과했다.

`work`는 제안된 기능 중 1~16개를 중복 없이 고른 `{name,quantity,unit}` 배열이다. 수량은 1~1,000의 정수이며 단위는 건·지점·화면·페이지·개·종·시간·일이다. `work`를 생략하면 미리보기의 전체 목록을 검증한다. 이때 수량을 직접 확인해야 하거나 목록이 잘렸으면 422 `ESTIMATE_SCOPE`를 반환한다. 인식한 기능이 없거나 후보 밖의 기능을 요청해도 422다. 두 모드 모두 검증한 기능명·수량·단위와 추린 기술명만 전달한다. 분석 중 초안이 바뀌거나 응답의 작업 범위가 다르면 저장하지 않는다.

견적 경로 5개에는 로그인과 기본 프로필이 필요하다. 첫 활동으로 프리랜서를 선택한 회원도 본인 공고에서 사용할 수 있다. 다른 회원의 자료와 삭제한 공고는 404로 처리한다. 조회 응답은 `Cache-Control: private, no-store`를 사용한다. 저장 항목이 비었거나 수량×단가 합이 기록된 총액과 다르면 상세 조회와 예산 반영을 422 `ESTIMATE_INVALID`로 거절한다.

| CLI 오류 | 의미 |
| --- | --- |
| 429 `CODEX_BUSY`, `CODEX_DAILY_LIMIT` | 다른 분석을 처리 중이거나 [워커 실행 한도](./external-services.md#aws-비공개-워커)에 도달했다. 사용자별 요청 제한(`RATE_LIMIT`)과 구분한다. |
| 502 `CODEX_INVALID`, `CODEX_FAILED` | 유효한 결과를 받지 못했다. 로컬 CLI 실행 실패는 `CODEX_FAILED`로 구분한다. |
| 503 `CODEX_UNAVAILABLE` | 운영 워커에 연결할 수 없거나 워커가 CLI를 사용할 수 없다. 실행 중 인증이 취소돼도 같은 응답을 보내며 인증 오류 원문은 노출하지 않는다. |
| 503 `CODEX_BINARY`, `CODEX_LOGIN`, `CODEX_QUOTA` | 로컬 CLI 실행 파일, 로그인 또는 계정 사용 한도에 문제가 있다. 로그인 검사 이후 실행 중 토큰 취소가 확인된 경우도 `CODEX_LOGIN`이다. |
| 504 `CODEX_TIMEOUT` | 분석 제한 시간(운영 45초, 로컬 90초)을 넘겼다. |

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `GET /projects/:id/estimate-scope` | 본인 초안 | `{version,work,quantityRequired,defaulted,truncated}`. 외부 분석과 예산 변경은 없다. |
| `POST /projects/:id/estimates` | 본인 초안, `{version,work?}` | 새 견적은 201, 최근 24시간 내 같은 버전·출처·항목·총액의 미반영 기록을 재사용하면 200이다. `{id,projectId,projectVersion,source,items,total,createdAt,appliedAt}`을 반환한다. 항목의 기능명·설명·수량·단위·단가·근거를 검사하고 총액은 서버가 계산한다. 버전 충돌은 409, 분석 결과 불일치는 502다. |
| `GET /projects/:id/estimates` | 본인 공고, 선택 쿼리 `cursor` | `{estimates,nextCursor}`. 항목 상세를 뺀 요약을 생성 시각과 ID 내림차순으로 10건씩 읽는다. 마지막 페이지의 `nextCursor`는 `null`이다. 다른 공고의 커서는 404다. |
| `GET /estimates/:id` | 본인 공고의 견적 ID | 저장한 견적과 `items`를 반환한다. 옛 기록에 없는 `description`과 `unit`은 생략할 수 있다. |
| `POST /estimates/:id/apply` | 본인 초안의 미반영 견적 ID | `{budget,version}`. 같은 버전의 초안에만 합계를 반영하고 버전 증가와 적용 시각 기록을 한 번에 처리한다. 재적용·버전 충돌은 409다. |
| `GET /contracts` | 로그인 | 참여 계약 배열. 각 항목은 `id,status,amount,updatedAt,project,client,freelancer`를 포함한다. |
| `GET /contracts/:id` | 계약 당사자 | 프로젝트·지원서 요약, 당사자, 제안 이력, 진행 기록, 버전별 납품·수정 요청, 최근 결제, 정산과 리뷰를 포함한 계약. 최근 주문의 `payments[0].needsCheck`는 결제사 확인이 필요한지 나타낸다. `signatures`에는 현재 버전의 `signerId,name,signedAt,version`만 담고 자필 그림은 보내지 않는다. 제3자는 404다. |
| `POST /contracts/:id/offers` | 계약 당사자. `{version,amount,duration,scope}`. 금액은 100원~10억 원의 정수, 작업 범위는 2~4,000자 | 201, 새 제안. 협상·서명 중에만 가능하다. 버전을 올리고 기존 합의 문안을 비운 뒤 상대에게 알린다. 100원 미만 신규 제안은 400, 기존 저액 제안의 수락·서명은 409로 거절하고 재협의로 안내한다. |
| `POST /offers/:id/accept` | 제안 상대방 | 변경된 계약. 최신안의 금액·기간·범위로 문안을 만들고 서명 단계로 전환한다. 본인 제안이면 403, 예전 제안이면 409다. |
| `POST /offers/:id/reject` | 최신 제안을 받은 당사자 | 거절 시각을 기록한 제안을 반환하고 상대에게 알린다. 협상은 유지한다. |
| `POST /contracts/:id/end-negotiation` | 당사자. `{version,reason}`, 사유 2~300자 | 체결 전 계약을 `ENDED`로 바꾸고 선정 지원을 거절해 양측에 알린다. 마감 전이면 재모집하고 기한이 지났으면 마감한다. |
| `POST /contracts/:id/signatures` | 계약 당사자. `{version,name,consent:true,drawing?}`. 이름 1~60자. 자필 서명은 선택이며 Base64 PNG 데이터 URL로 받는다. 최대 70,000자, 가로×세로 200만 픽셀까지 허용한다. | 변경된 계약. 같은 버전에 각각 서명하면 `SIGNED`로 바뀐다. 잘못된 이미지나 허용 범위 초과는 400, 중복·버전 충돌은 409다. |
| `GET /contracts/:id/pdf` | 서명 완료 계약의 당사자 | `WorkBridge-contract.pdf`에 현재 체결본의 한글 문안, 양측 이름과 서명 시각(KST)을 담는다. 자필로 서명한 사람의 칸에는 그림과 원본 SHA-256도 표시한다. 과거 그림을 읽을 수 없으면 해당 위치에 안내를 표시한다. 제3자는 404, 미체결은 409다. 응답은 `application/pdf`이며 `Cache-Control: private, no-store`를 지정한다. |

**계약 버전과 서명** · [제안 처리](../src/modules/contracts/offer.service.ts)에서 새 조건을 제안하면 계약 버전이 올라간다. 이전 버전의 서명은 보존하되 새 조건에는 양측이 다시 서명해야 한다. [서명 처리](../src/modules/contracts/signature.service.ts)는 첫 서명 뒤 `SIGNING`을 유지하고 상대방에게 알린다. 두 번째 서명 뒤에는 `SIGNED`로 바꾸고 양측에 알린다. [PDF 발급](../src/modules/contracts/contract.pdf.ts)은 현재 버전과 서명자 ID를 함께 대조한다.

### 계약 대화와 파일

[대화 서비스](../src/modules/chat/chat.service.ts)는 계약당 한 쌍의 당사자만 허용한다. 대화로 조건을 제안해도 위 제안·수락·거절 API를 사용한다. 제안 카드에는 기존 제안 ID가 연결된다. 완료·협상 종료·취소·환불된 거래는 읽기 전용이다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `GET /contracts/:id/messages` | 당사자. 이전 페이지는 `before=nextBefore` | 순번 오름차순으로 최대 40건의 `items`와 `nextBefore,readThrough,otherReadThrough,unreadCount,readOnly`를 반환한다. |
| `POST /contracts/:id/messages` | 당사자. `{requestId,text}`, UUID v4와 1~2,000자 | 201, 순번이 부여된 메시지. 동일한 요청 재전송은 200과 기존 메시지다. 다른 내용으로 같은 발송 번호를 쓰면 409다. |
| `POST /contracts/:id/attachments` | 당사자. multipart의 `requestId,text?,file`. PNG·JPEG·WebP·PDF 하나, 최대 5 MiB | 201, 첨부 정보가 포함된 메시지. 동일 요청 재전송이면 200이다. |
| `GET /attachments/:id/file` | 해당 계약 당사자. 이미지에 `preview=1`을 주면 인라인 표시 | 다운로드 파일 또는 S3 서명 URL로 302 이동한다. 제3자는 404다. |
| `PATCH /contracts/:id/messages/read` | 당사자. `{sequence}`, 실제 메시지의 양수 순번 | `{readThrough}`. 본인이 읽은 위치를 앞으로만 갱신한다. |

계약 대화에서 같은 작성자가 같은 `requestId`를 다시 쓰면 본문과 첨부 **유무**를 비교한다. 둘이 같으면 이전 메시지를 반환하고, 다르면 409다. 문의와 달리 계약 대화에서는 파일 내용까지 비교하지 않으므로 다른 첨부를 보내려면 새 `requestId`가 필요하다. [첨부 처리](../src/modules/chat/attachment.service.ts)는 DB 저장이 실패하거나 중복으로 판정되면 방금 업로드한 파일을 정리한다.

## 6. 테스트 결제, 납품과 상호 평가

**실제 결제와 송금은 처리하지 않는다.** 주문 응답은 `{orderId,amount,provider,status,contractId}`다. `provider`는 토스페이먼츠 테스트 환경의 `TOSS` 또는 개발·테스트 환경에서 명시적으로 허용한 `MOCK`이다. PG 비밀키와 승인 키는 주문 응답에서 제외한다.

테스트 키가 하나만 있으면 주문 생성을 503으로 차단한다. 두 키가 갖춰지면 결제 대기 중인 `MOCK` 주문만 즉시 만료시키고 `TOSS` 주문을 발급할 수 있다. 유효한 토스 주문은 재사용한다. 30분이 지난 `READY` 주문은 토스에서 결제 내역이 없다고 확인하거나, 주문번호·금액·통화가 일치하면서 승인 중단(`ABORTED`), 만료(`EXPIRED`), 전액 취소 중 하나가 확인돼야 교체한다. 조회 실패는 502, 결제 진행 여부가 불확실한 조회 결과는 409다.

[전액 취소 판정](../src/modules/payments/payment.rules.ts)에는 `status="CANCELED"`와 `balanceAmount=0`이 모두 필요하다. 잔액이 누락되거나 1원이라도 남으면 기존 대기 주문을 교체하지 않는다. 승인 요청의 결과가 이처럼 불명확하면 `UNKNOWN`으로 두고 같은 주문을 다시 조회한다.

서버는 토스 응답의 주문번호, 결제 키, 총액과 통화(`KRW`)를 대조한다. `DONE`이고 잔액이 계약 전액과 일치해야 대금을 보관한다. [카드 승인 거절 또는 세션 만료](https://docs.tosspayments.com/reference/error-codes)가 명시되고 후속 조회에서도 `404 NOT_FOUND_PAYMENT`가 반환되면 `FAILED`로 전환한다. 잔액 누락, 타임아웃 후 404, 조회 오류, 금액 불일치 등 불명확한 경우는 `UNKNOWN`으로 두고 중복 승인을 막는다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `POST /contracts/:id/orders` | 서명 완료 계약의 의뢰인 | 서버가 계약 금액으로 주문을 만든다. 유효한 주문은 재사용하고 만료된 토스 주문은 위 교체 조건을 확인한다. |
| `GET /payments/:orderId` | 주문 의뢰인 | DB에 저장한 주문 상태. 제3자에게는 404다. |
| `POST /payments/confirm` | 주문 의뢰인. `{orderId,paymentKey,amount}` | 주문·계약 금액이 다르면 400이다. 승인 결과를 확인하고 주문을 반환한다. `HELD`가 되면 계약과 공고를 진행 중으로 전환하고 양측에 알린다. |
| `POST /payments/:orderId/reconcile` | 주문 의뢰인 | 결과 미확정 주문의 외부 상태를 조회해 기존 기록을 복구한다. 이미 확정된 주문은 그대로 반환한다. |
| `GET /contracts/:id/progress` | 계약 당사자 | 최신순 진행 이력 배열. 제3자에게는 404다. |
| `POST /contracts/:id/progress` | 계약 프리랜서. `{percent,note}`, 0~100 정수와 1~500자 | 201, 진행 기록과 상대방 알림. 작업 중이거나 수정 요청을 받은 상태에서 가능하며 100%가 되어도 자동 정산하지 않는다. |
| `POST /contracts/:id/deliveries` | 계약 프리랜서. `{message,url?,previousVersion?}`, 2~3,000자, 선택 HTTPS 링크 최대 1,500자 | 201, 납품 기록. `ACTIVE` 또는 `REVISION_REQUESTED` 계약을 `DELIVERED`로 바꾸고 알린다. 재납품에는 직전 버전이 필요하며 이전 제출본을 보존한다. |
| `POST /deliveries/:id/revisions` | 계약 의뢰인. 최신 납품 ID와 `{reason}` 2~1,000자 | 201, 수정 요청. `REVISION_REQUESTED`로 바꾸고 프리랜서에게 알린다. |
| `POST /contracts/:id/complete` | 계약 의뢰인. `{version?}`은 납품 버전이며 생략하면 1로 처리한다. | 검수 대기 중에는 최신 납품 버전과 다르면 409다. 승인 시 납품과 보관 금액을 확인하고 계약·공고 완료, 모의 정산·알림을 함께 기록한다. 완료 후 의뢰인이 유효한 형식으로 다시 요청하면 이전 버전을 보내도 기존 완료 계약을 200으로 돌려주며 정산과 알림을 반복하지 않는다. |
| `POST /contracts/:id/reviews` | 완료 계약 당사자. `{rating,comment,tags?}`, 정수 1~5점, 2~1,000자, 역할별 허용 태그 최대 5개 | 201, 서버가 계약에서 정한 `targetId`, `targetRole`(`CLIENT` 또는 `FREELANCER`)과 `tags`를 포함한 후기다. 생략한 태그는 빈 배열이며 계약 상세에서 예전 후기는 역할이 `null`일 수 있다. 받은 후기와 평균 평점은 상대방의 공개 프로필에 반영된다. 완료 전 또는 같은 작성자의 중복 등록은 409다. |

HTTP 200으로 결제 처리가 끝났다고 판단하면 안 된다. `CONFIRMING` 또는 `UNKNOWN`이면 기존 주문을 조회·대조한다. `FAILED`나 `EXPIRED`이면 새 주문을 요청할 수 있다. `HELD`는 테스트 대금 보관, `RELEASED`는 모의 정산 완료다. 결제창 복귀 여부만으로 승인하지 않는다. 검수 승인 시 신규 계약의 모의 수수료는 총액의 10%에서 원 미만을 버리며 나머지가 순지급액이다. 이전 계약의 0%와 기존 정산 내역은 유지한다.

## 7. 결제 상태 동기화와 전액 테스트 환불

[환불 요청](../src/modules/payments/refund.service.ts)과 검수 승인은 같은 계약 행을 잠가 처리한다. 환불 대기 중이거나 보관 상태(`HELD`)에서 `needsCheck=true`이면 진행 기록·납품·수정 요청·검수 정산을 차단한다. 계약 상세에는 결제사 확인이 필요한지만 표시하고 내부 확인 사유와 결제 키는 제외한다. 실제 결제 취소나 부분 환불은 지원하지 않는다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `POST /webhooks/toss` | 세션 불필요. `{eventType:"PAYMENT_STATUS_CHANGED",data:{orderId,paymentKey}}` | 토스 모드에서 저장된 주문과 결제 키가 일치해야 토스에 조회한다. 대조가 끝났거나 일치하는 주문이 없으면 200과 `{"received":true}`를 보낸다. |
| `POST /payments/:orderId/refunds` | 주문 의뢰인. `{reason}` 2~200자 | 201, `{status}`. 정산 전 보관 중인 전액을 요청해 주문은 `REFUND_PENDING`, 환불은 `REQUESTED`로 전환한다. 처리 중이거나 환불이 완료된 요청은 기존 상태를 반환한다. |
| `POST /admin/refunds/:id/process` | `REFUNDS` 권한. 환불 ID. 본인의 결제는 직접 처리할 수 없다. | `{status}`. 처리 이력에 담당자와 사유를 남긴다. 모의 주문은 즉시 환불한다. 토스에는 환불 ID를 중복 방지 키로 보내며 재처리 전에 기존 결과를 조회한다. |
| `POST /admin/settlements/:orderId/reconcile` | `SETTLEMENTS` 권한. `{reason}` 2~200자 | 감사 이력 저장 후 토스 주문을 대조한다. 성공 시 `{status:"CHECKED"}`를 반환한다. |

### 토스 Webhook의 수신과 대조

1. [입력 검사](../src/modules/payments/ledger.schema.ts)는 사건 종류와 주문번호·결제 키를 확인한다. 주문번호는 영문·숫자·밑줄·하이픈 6~64자, 결제 키는 공백 제거 후 1~200자다. 형식 오류는 400, IP별 분당 90회 초과는 429다.
2. [처리 서비스](../src/modules/payments/payment-sync.service.ts)는 토스 결제를 사용할 수 없으면 503을 반환한다. 저장된 토스 주문과 결제 키가 함께 일치하지 않으면 DB 변경이나 외부 조회 없이 끝낸다. 따라서 `received:true`만으로 승인·환불을 확정할 수 없다.
3. 일치하는 주문이면 토스에 다시 조회해 주문번호·결제 키·통화·금액과 잔액을 대조한다. 조회 실패나 불일치는 확인 사유를 기록하고 502를 반환한다. 서버가 승인 처리 중이거나 결과 미확정인 주문을 대조한 뒤에도 `UNKNOWN`이면 503이다.
4. 같은 주문·상태·토스 최종 거래 키에 동일한 처리 이력 ID를 부여한다. 중복 이력 저장을 건너뛰고 계약을 잠근 뒤 현재 상태를 다시 읽어, 늦게 도착한 응답이 이미 확정된 처리를 반복하지 않도록 한다.

승인 응답과 부분 취소 통지가 겹치면 승인 확정 전에는 `UNKNOWN`으로 보류하고, 이미 보관했다면 `HELD`를 유지하되 납품과 정산을 중단한다. 두 경우 모두 새 조회 결과가 일치해야 거래를 계속할 수 있다. 전액 취소가 확인되면 조회하는 동안 승인이 확정된 주문에도 취소 결과를 반영한다.

보관 중인 거래의 전액 취소가 확인되면 주문·계약·공고를 `REFUNDED`로 바꾸고 양측에 알린다. 이미 환불했다면 같은 취소 통지로 처리 이력이나 알림을 추가하지 않는다. 정산 후 확인한 전액 취소는 정산을 유지하고 `MISMATCH` 이력으로 남긴다. 이후 정상 대조로 일시적인 조회 오류가 해소돼도 이 이력은 보존한다.

### 환불 처리와 재시도

새 환불을 접수하거나 처리할 때 서버에서 사용하는 결제 방식과 주문의 `provider`가 다르면 409, 결제 설정을 사용할 수 없으면 503이다.

[환불 처리 서비스](../src/modules/payments/refund.process.ts)는 환불을 `REQUESTED`에서 `PROCESSING`으로 바꾼 뒤 토스에 취소를 요청한다. 취소 요청이 실패하면 주문을 조회한다. 명시적 거절과 전액 보관이 함께 확인돼야 환불은 `FAILED`, 주문은 `HELD`로 돌아간다. 처리 결과가 `PROCESSING`이면 주문은 `REFUND_PENDING`으로 남는다.

| 주문의 `checkReason` | 담당자가 할 수 있는 작업 |
| --- | --- |
| `CANCEL_IN_PROGRESS` | 취소 응답을 기다린다. 대기 중 중복 처리는 409로 거절한다. 웹훅 조회가 실패해도 중복 취소를 막는다. 서버가 중단돼 이 상태로 남으면 요청 시작 1분 뒤인 `retryAt`부터 같은 환불 ID로 결과를 확인한다. |
| `CANCEL_UNKNOWN` | 취소 결과를 확인하지 못했다. 같은 환불 ID로 다시 처리하면 토스 조회부터 한다. 조회에 실패하면 취소를 다시 보내지 않는다. |
| `PG_MISMATCH`, `LOOKUP_FAILED` | 환불 처리를 보류한다. 정산 담당자의 재조회나 웹훅으로 주문 상태와 잔액이 일치하는지 확인한다. 부분 취소, 잘못된 잔액 등으로 대조에 실패하면 502다. |

재처리 전 조회에서 전액 취소가 확인되면 결과만 복구한다. `DONE`이고 잔액이 원래 결제액과 같으면 담당자 권한을 다시 확인한 뒤 같은 환불 ID로 취소를 요청한다. 권한 부족·이용 제한·본인 결제 처리는 403, 없는 환불은 404, 이미 끝났거나 처리할 수 없는 상태는 409다.

### 거래 내역과 집계

세 내역 경로는 `from?,to?`에 한국 날짜, `status?`에 결제 상태, `contractId?`에 계약 번호를 받는다. 기본은 전체 기간이다. [거래 내역 서비스](../src/modules/payments/ledger.service.ts)는 `{summary,items}`를 반환하며 주문의 생성·승인·환불 요청·환불 처리·정산 중 조회 기간에 해당하는 기록이 있으면 목록에 포함한다. 승인일·환불 완료일·정산일은 각각 독립적으로 합계에 적용한다.

| 메서드와 경로 | 권한 | 조회 내용 |
| --- | --- | --- |
| `GET /me/payments` | 의뢰인 | 본인 계약의 주문 상태, 승인액·환불액·순지출. 미승인 주문은 지출에 합산하지 않는다. |
| `GET /me/earnings` | 프리랜서 | 본인 계약의 보관액과 환불, 모의 정산 총액·수수료·순지급액. |
| `GET /admin/settlements` | `SETTLEMENTS` 또는 `REFUNDS` | 주문별 금액과 상태, 불일치 표시, 재조회·환불 처리 이력. `mismatch=1`로 불일치 건을 필터링한다. `contractAmount`는 계약액, `lastCheck`는 최근 기록된 대조 결과다. `checkReason`과 `retryAt`은 미확정 사유와 권장 재조회 시각이다. 승인 키는 반환하지 않는다. |
| `GET /admin/metrics` | `METRICS` | `from,to`는 함께 지정하거나 둘 다 생략한다. `scope`는 `TEST`(기본), `SEED`, `ALL` 중 하나다. 현재 계약 `status`는 계약·금액에만 적용한다. `compare=previous`를 지정하면 직전 기간도 함께 반환한다. |

세 거래 내역의 `items`에는 주문마다 다음 두 값이 있다. 화면은 값이 `true`일 때 해당 작업을 표시한다. 조회 이후 주문이 바뀌거나 담당자 권한이 회수될 수 있어 서버는 처리 시점에 주문 상태와 [업무별 권한](../src/modules/payments/payment.access.ts)을 다시 검사한다.

| 필드 | `true`가 되는 조건 |
| --- | --- |
| `canRequestRefund` | 의뢰인의 결제 내역에서 계약이 `ACTIVE`, `DELIVERED`, `REVISION_REQUESTED` 중 하나이고 주문이 `HELD`다. 활성 결제 방식과 계약액이 주문과 일치하고, 불일치 표시와 확인 사유가 없어야 한다. |
| `canProcessRefund` | 정산 관리에서 환불 권한이 있는 담당자가 다른 의뢰인의 `REFUND_PENDING` 주문을 본다. 활성 결제 방식이 일치해야 한다. `checkReason`은 `null`, `CANCEL_UNKNOWN` 또는 `retryAt`에 도달한 `CANCEL_IN_PROGRESS`만 허용한다. |

`summary`의 `approvedAmount`는 승인 총액, `refundedAmount`는 환불 완료액, `spentAmount`는 두 금액의 차이다. `heldAmount`는 기간 내 승인되어 아직 보관·환불 처리 중인 금액이다. `grossAmount,feeAmount,netAmount`는 각각 정산 총액·수수료·순지급액이다. 이전 달에 승인한 주문을 이번 달에 환불하면 이번 달 순지출은 음수가 될 수 있다.

### 운영 통계와 직전 기간 비교

예를 들어 `GET /api/v1/admin/metrics?from=2024-03-01&to=2024-03-02&scope=ALL&compare=previous`는 3월 1~2일을 조회한다. 응답의 `previous`에는 바로 앞 이틀인 2월 28~29일의 집계가 들어간다. 두 기간은 [한 SQL 문](../src/modules/admin-metrics/metrics.query.ts)으로 조회하며 자료 구분과 현재 계약 상태가 같다. 비교를 생략하면 기존 응답에 `previous` 필드가 생기지 않는다.

- **기간** · 한국 시간 기준으로 시작일과 종료일을 모두 포함한다. 날짜를 생략하면 요청할 때마다 이번 달 1일부터 오늘까지 집계한다. 고정 기간은 `YYYY-MM-DD`로 보낸다.
- **자료** · `TEST`는 회원 활동, `SEED`는 고정 번호로 등록한 예시 자료, `ALL`은 둘을 합친 값이다. 예시 회원이 직접 만든 거래는 회원 활동이다. 개인 연습 거래는 제외한다.
- **응답** · 각 기간에 `from`, `to`, `scope`, 지정한 `status`와 아래 지표가 들어간다. 금액은 원 단위다. 개별 회원·주문 내역은 제공하지 않는다.

| 필드 | 집계 기준 |
| --- | --- |
| `newMembers`, `postedProjects` | 생성일 기준 회원 수와 공고 수. 초안과 삭제된 공고는 제외하며 거래 상태로 제한하지 않는다. |
| `contractsByStatus` | 기간 중 생성된 계약을 현재 상태별로 묶은 `{status, count}` 배열. 해당 계약이 없으면 빈 배열이다. |
| `approvals`, `refunds` | 각각 대금 보관일과 환불 완료일의 `{count, amount}`. 이후 환불된 결제도 승인 실적에 남는다. |
| `settlements` | 정산일의 `{count, amount, feeAmount, netAmount}`. 저장된 수수료와 순지급액을 사용하며 순지급액이 없는 과거 정산은 전액 지급으로 센다. |

잘못된 날짜·필터, 한쪽 날짜만 지정하거나 기간을 거꾸로 입력한 경우, 비교 기간이 서기 1년보다 앞서는 경우에는 400 `INVALID_INPUT`을 반환한다. 미로그인은 401, 유효한 통계 권한이 없으면 403이다. 집계값의 형식이나 예시 자료 보정 결과에 오류가 있으면 500 `INVALID_METRICS`로 처리한다. 성공 응답에는 `Cache-Control: private, no-store`를 설정한다.

## 8. 신고와 회원 관리

[신고와 회원 관리 경로](../src/modules/moderation/moderation.route.ts)는 로그인이 필요하며 응답에 `Cache-Control: private, no-store`를 설정한다. [관리 권한](../src/modules/moderation/moderation.access.ts)은 활동 역할과 별개다. 요청을 받을 때와 관리 업무의 DB 작업을 시작할 때 권한과 이용 제한을 확인한다. 신고를 조치 완료로 바꿔도 회원 이용은 자동으로 제한되지 않는다.

[입력 규칙](../src/modules/moderation/moderation.schema.ts)에 따라 `reason`은 앞뒤 공백을 뺀 5~1,000자다. [목록](../src/modules/moderation/moderation.query.ts)은 `page`(1~100,000, 기본 1)를 받아 생성일이 최신인 순서로 최대 20건을 `items`에, 같은 조건의 전체 건수를 `total`에 담는다. 상태를 생략하면 조회 권한이 있는 모든 상태를 포함한다.

| 메서드와 경로 | 입력과 권한 | 성공 결과와 부수 효과 |
| --- | --- | --- |
| `POST /reports` | 로그인. `{targetId,reason}`, 프로필이 있는 다른 회원 ID | 201과 접수된 신고. 처음에는 `status=RECEIVED`, `result=null`이다. |
| `GET /me/reports` | 로그인. `page?,status?` | 본인이 제출한 신고의 대상·사유·상태·공개 결과를 반환한다. 담당자도 이 경로에서는 본인 신고만 본다. |
| `GET /admin/reports` | `REPORTS`. `page?,status?` | 본인이 신고자 또는 대상자인 건을 제외한다. 신고자 ID를 반환하지 않는다. |
| `PATCH /admin/reports/:id` | `REPORTS`. `{status,reason,expectedStatus?}` | 변경된 신고를 반환한다. 담당자와 처리 사유는 별도 이력에 기록한다. |
| `GET /admin/reports/:id/history` | `REPORTS`. 담당자가 당사자가 아닌 신고 ID | 최근 처리자 이름·행위·사유·일시 최대 100건. |
| `GET /admin/members` | `MEMBERS`. `page?,search?,state?` | 회원 ID·이름·가입일·프로필 역할과 이용 제한 일시를 반환한다. 이용 중이면 `restriction=null`이다. 이메일은 제외한다. |
| `PATCH /admin/members/:id/restriction` | `MEMBERS`. 다른 회원 ID와 `{restricted,reason}` | `restricted`가 `true`면 제한, `false`면 해제한다. 사유를 기록하고 `{restricted}`를 반환한다. |
| `GET /admin/members/:id/history` | `MEMBERS`. 다른 회원 ID | 최근 제한·해제 처리자 이름·행위·사유·일시 최대 100건. |

### 신고 단계와 처리 결과

[신고 처리](../src/modules/moderation/moderation.service.ts)는 접수(`RECEIVED`) → 검토 중(`REVIEWING`) → 조치 완료(`ACTIONED`) 또는 기각(`DISMISSED`) → 종결(`CLOSED`) 순서다. 조치 완료·기각 사유만 신고자에게 `result`로 보여 준다. 검토 시작과 종결 사유는 담당자 이력에만 남기며 종결 후에도 기존 결과를 유지한다.

검토 중인 신고를 기각할 때는 `{"expectedStatus":"REVIEWING","status":"DISMISSED","reason":"신고 내용을 확인할 자료가 부족합니다."}`처럼 조회한 상태와 다음 상태를 함께 보낸다. 기존 요청에서 `expectedStatus`를 생략해도 서버는 현재 단계에서 가능한 결정인지 확인한다.

### 회원 검색과 이용 제한

`GET /api/v1/admin/members?search=kim&state=RESTRICTED`는 이용 제한 중인 회원 가운데 이름에 ‘kim’이 들어가거나 ID가 정확히 ‘kim’인 회원을 찾는다. `search`는 앞뒤 공백을 제외하고 최대 128자다. 이름 검색은 대소문자를 구분하지 않으며 `%`, `_`, 역슬래시도 문자 그대로 찾는다. `state=ACTIVE`는 이용 중인 회원만 조회한다.

[이용 제한](../src/modules/moderation/member.service.ts) 시 대상 회원의 기존 세션을 폐기하고 저장이 끝나면 해당 세션의 실시간 연결을 끊는다. 해제 후에는 다시 로그인해야 한다.

[처리 이력 접근 정책](./erd.md#행-수준-보안과-api-권한)은 조회와 기록에 모두 적용된다. 담당자가 직접 남긴 이력도 해당 업무 권한을 잃거나 이용이 제한되면 조회할 수 없다.

### 거절과 동시 요청

- **400** · 본인 신고, 허용되지 않은 본문 필드나 목록 조건, 잘못된 상태 값 또는 사유를 거절한다.
- **401·403** · 세션이 없으면 401이다. 이용 제한, 권한 부족·만료·회수, 담당자 본인의 제한 변경·회원 이력 조회는 403이다.
- **404** · 대상이 없을 때 반환한다. 담당자가 신고자이거나 신고 대상이면 해당 건의 처리와 내부 이력 조회에도 404를 반환한다.
- **409** · 같은 대상에게 본인이 접수한 미종결 신고가 있으면 `REPORT_PENDING`, 조회한 단계가 달라졌거나 다음 단계가 허용되지 않으면 `REPORT_CONFLICT`, 이미 같은 이용 상태면 `RESTRICTION_CONFLICT`다. 같은 단계에서 두 담당자가 동시에 결정하거나 동일한 제한·해제를 중복 요청해도 변경과 이력은 한 번만 저장한다. 다시 요청하기 전에 최신 목록과 이력을 확인한다.

## 요청 예시

[전체 경로 표](#http-작업별-권한과-처리-결과)의 각 작업에 넣을 본문과 쿼리다. 표에서는 업무 경로의 `/api/v1`을 생략했다. `?`는 주소 뒤에 붙일 쿼리다. `multipart`는 파일과 각 필드를 나누어 보내며, 중괄호로 감싼 본문은 JSON이다. 각 예시는 독립적인 요청으로, 같은 거래에서 순서대로 실행하는 절차는 [회원 간 거래 확인](../../README.md#회원-간-거래-확인)을 참조한다.

- ID·버전·커서 등은 예시다. 실제로는 직전 응답의 값을 사용한다. `requestId`는 새 메시지마다 다른 UUID v4를 쓰고 같은 발송을 재시도할 때만 재사용한다.
- 비밀번호·결제 키는 자리 표시자로 대체했다. Google 콜백의 상태값은 브라우저에서 새로 만드는 값이 아니며, Google이 돌려준 값을 서버에서 검증한다.
- 아래 입력이 없는 작업은 경로와 필요한 세션만으로 호출한다. 예를 들어 `GET /api/v1/contracts/contract_1/pdf`는 계약 번호를, `POST /api/v1/payments/wb_example/reconcile`은 주문번호를 주소에 넣는다. 브라우저의 변경 요청은 [출처 조건](#요청과-응답-규칙)도 충족해야 한다.

### 인증과 회원 입력 예시

| 요청 | 쿼리 또는 본문 |
| --- | --- |
| `POST /api/auth/sign-up/email` | `{"name":"예시회원","email":"member@example.com","password":"<가입 비밀번호>"}` |
| `POST /api/auth/sign-in/email` | `{"email":"member@example.com","password":"<가입 비밀번호>"}` |
| `POST /api/auth/sign-in/social` | `{"provider":"google","callbackURL":"http://localhost:3000/onboarding","errorCallbackURL":"http://localhost:3000/sign-in"}` |
| `GET /api/auth/callback/google` | `?state=example_state&error=access_denied` |
| `POST /reports` | `{"targetId":"member_2","reason":"계약 관련 허위 정보를 확인해 주세요."}` |
| `GET /me/reports` | `?page=1&status=RECEIVED` |
| `GET /admin/reports` | `?page=1&status=REVIEWING` |
| `PATCH /admin/reports/{id}` | `{"expectedStatus":"RECEIVED","status":"REVIEWING","reason":"첨부 자료 검토를 시작합니다."}` |
| `GET /admin/members` | `?page=1&state=ACTIVE` |
| `PATCH /admin/members/{id}/restriction` | `{"restricted":true,"reason":"반복된 이용 규칙 위반을 확인했습니다."}` |
| `POST /me/profile` | `{"role":"CLIENT"}` |
| `PATCH /me/profile` | `{"bio":"서비스를 운영합니다.","industry":"교육","companyName":"예시 회사"}` |
| `POST /me/avatar` | `multipart · file=avatar.png` |
| `GET /freelancers` | `?skill=React&page=1&pageSize=10` |
| `POST /me/portfolio` | `{"title":"검색 화면","url":"https://example.com/work","isPublic":false}` |
| `PATCH /me/portfolio/{id}` | `{"isPublic":true}` |

### 공고와 지원 입력 예시

| 요청 | 쿼리 또는 본문 |
| --- | --- |
| `GET /projects` | `?skill=React&minBudget=1000&sort=latest` |
| `POST /projects` | `{"title":"검색 화면","description":"상품 검색과 필터를 구현합니다.","category":"웹 개발","budget":1500000,"duration":21,"deadline":"2030-04-30T23:59:59+09:00"}` |
| `PATCH /projects/{id}` | `{"version":1,"skills":["React"]}` |
| `POST /projects/{id}/applications` | `{"amount":1500000,"duration":21,"message":"검색과 필터를 구현하겠습니다."}` |
| `POST /applications/{id}/reject` | `{"reason":"일정이 맞지 않습니다."}` |
| `GET /notifications` | `?cursor=notice_20` |
| `PATCH /notifications/read-all` | `{"throughId":"notice_21"}` |

### 통계와 계약 입력 예시

| 요청 | 쿼리 또는 본문 |
| --- | --- |
| `GET /admin/metrics` | `?from=2026-12-01&to=2026-12-10&scope=TEST&compare=previous` |
| `POST /contracts/{id}/progress` | `{"percent":75,"note":"검색과 필터 구현을 마쳤습니다."}` |
| `POST /deliveries/{id}/revisions` | `{"reason":"모바일에서도 필터를 표시해 주세요."}` |
| `POST /projects/{id}/estimates` | `{"version":2}` |
| `GET /projects/{id}/estimates` | `?cursor=estimate_10` |
| `POST /contracts/{id}/end-negotiation` | `{"version":2,"reason":"납품 일정 협의가 어렵습니다."}` |
| `POST /projects/{id}/cancel` | `{"version":3,"reason":"프로젝트 일정이 변경되었습니다."}` |
| `POST /contracts/{id}/offers` | `{"version":0,"amount":1500000,"duration":21,"scope":"검색과 기술별 필터 구현"}` |
| `POST /contracts/{id}/signatures` | `{"version":1,"name":"예시회원","consent":true}` |
| `POST /contracts/{id}/deliveries` | `{"message":"수정한 화면입니다.","previousVersion":1,"url":"https://example.com/work/v2"}` |
| `POST /contracts/{id}/complete` | `{"version":2}` |
| `POST /contracts/{id}/reviews` | `{"rating":5,"comment":"합의한 범위를 잘 구현했습니다.","tags":["품질"]}` |
| `POST /payments/confirm` | `{"orderId":"wb_example","amount":1500000,"paymentKey":"<결제창에서 받은 키>"}` |

### 대화와 파일 입력 예시

| 요청 | 쿼리 또는 본문 |
| --- | --- |
| `POST /inquiries` | `{"projectId":"project_1"}` |
| `GET /contracts/{id}/messages` | `?before=41` |
| `POST /contracts/{id}/messages` | `{"requestId":"cf0dc99e-7bdf-4ca5-a7fa-77b7fd5ffa14","text":"첫 시안을 보냅니다."}` |
| `PATCH /contracts/{id}/messages/read` | `{"sequence":7}` |
| `POST /contracts/{id}/attachments` | `multipart · requestId=688d30e2-90ae-42e8-a3a5-cf1319e20d4a, file=screen.png` |
| `GET /attachments/{id}/file` | `?preview=1` |
| `GET /inquiries/{id}/messages` | `?before=41` |
| `POST /inquiries/{id}/messages` | `{"requestId":"8656a626-d85e-4c42-a419-12ec3630e67b","text":"모바일 화면도 포함되나요?"}` |
| `PATCH /inquiries/{id}/messages/read` | `{"sequence":3}` |
| `POST /inquiries/{id}/attachments` | `multipart · requestId=d89a8d55-545c-4f4d-8fc9-ca069b10aa22, file=scope.pdf` |
| `GET /inquiry-attachments/{id}/file` | `?preview=1` |

### 내역과 직접 의뢰 및 체험 입력 예시

| 요청 | 쿼리 또는 본문 |
| --- | --- |
| `GET /me/payments` | `?contractId=contract_1&status=HELD` |
| `GET /me/earnings` | `?from=2026-12-01&to=2026-12-29` |
| `GET /admin/settlements` | `?mismatch=1` |
| `POST /payments/{orderId}/refunds` | `{"reason":"거래 취소에 합의했습니다."}` |
| `POST /admin/settlements/{orderId}/reconcile` | `{"reason":"주문의 잔액을 재확인합니다."}` |
| `POST /webhooks/toss` | `{"eventType":"PAYMENT_STATUS_CHANGED","data":{"orderId":"wb_example","paymentKey":"<저장된 결제 키>"}}` |
| `GET /me/invitations/history` | `?direction=received&status=PENDING` |
| `POST /invitations` | `{"projectId":"project_1","projectVersion":3,"freelancerId":"member_2","message":"검색 화면을 의뢰드립니다."}` |
| `POST /practice` | `{"kind":"APPLY","targetId":"wb-market-project-01","amount":1000,"duration":7,"scope":"검색 화면 구현"}` |
| `POST /practice/{id}/actions` | `{"version":0,"action":"SIGN","name":"예시회원","consent":true}` |
| `POST /practice/{id}/order` | `{"version":1}` |
| `POST /practice/{id}/confirm` | `{"orderId":"practice_example","amount":1000,"paymentKey":"<결제창에서 받은 키>"}` |
