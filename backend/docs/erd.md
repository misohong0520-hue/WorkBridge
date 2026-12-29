# WorkBridge 데이터 모델과 접근 권한

공고나 프리랜서 프로필에서 계약 전에 문의할 수 있다. 의뢰인은 공고별로 한 명을 선정한다. 협상이 끝난 뒤 재모집하면 이전 거래 기록을 보존하면서 새 지원서에 대한 계약을 만들 수 있다. 선정 이후의 대화·제안·서명·진행 기록·납품은 계약 단위로 분리한다. 테스트 대금은 검수 승인 후 모의 정산하거나 정산 전에 전액 환불한다.

2026년 12월 30일 · v1.0 · 앱 `72dfbb2` 기준. 이 문서는 제출용 ERD의 편집 원본이다. Prisma 모델 35개와 PostgreSQL 마이그레이션 21건을 대조했다. 아래 수치는 로컬 소스 기준이며 AWS 적용 현황과 운영 데이터는 별도로 확인한다.

[API 명세](./api.md) · [Prisma 모델](../prisma/schema) · [초기 테이블 정의](../prisma/migrations/202612280001_initial/migration.sql) · [전체 마이그레이션](../prisma/migrations) · [업무별 권한](../prisma/migrations/202612280007a_authorization/migration.sql)

## ERD 읽는 법

회원 간 거래에서는 공고(`projects`)에 낸 지원서(`applications`)가 선정되면 계약(`contracts`)이 생긴다. 직접 의뢰를 수락해도 지원서를 거쳐 같은 계약 절차로 합류한다. 서명과 결제(`payments`) 후 납품을 승인하면 정산(`settlements`)과 후기(`reviews`)로 이어진다. 예시 상대와 혼자 진행하는 거래는 `practice_trades` 한 곳에서 처리한다.

| 업무별 관계도 | 테이블 | 외래 키 | RLS 정책 | 확인할 내용 |
| --- | ---: | ---: | ---: | --- |
| [회원, 인증과 프로필](#회원-인증과-프로필) | 7 | 5 | 7 | 회원과 프로필, 아바타, 포트폴리오 |
| [공고와 지원](#공고와-지원) | 5 | 9 | 12 | 지원과 공고에서 계약으로 이어지는 두 외래 키 포함 |
| [직접 의뢰와 개인 거래](#직접-의뢰와-개인-거래) | 2 | 5 | 4 | 회원 간 수락과 예시 거래의 경계 |
| [협상, 계약 서명과 납품](#협상-계약-서명과-납품) | 6 | 10 | 14 | 계약 당사자, 제안·서명·납품 버전 |
| [계약 전 문의와 메시지함](#계약-전-문의와-메시지함) | 3 | 5 | 7 | 공고·프로필 문의와 읽음 위치 |
| [채팅, 제안과 첨부](#채팅-제안과-첨부) | 3 | 4 | 7 | 계약 대화와 파일, 제안 연결 |
| [테스트 결제, 정산과 상호 평가](#테스트-결제-정산과-상호-평가) | 5 | 8 | 13 | 결제 복구, 환불, 정산, 후기 |
| [관리 권한과 신고](#관리-권한과-신고) | 4 | 5 | 10 | 담당 권한, 회원 제한과 처리 이력 |
| **합계** | **35** | **51** | **74** | **업무 테이블 31개에 RLS 적용, 인증 테이블 4개는 별도 관리** |

- 같은 테이블이 여러 그림에 나와도 열을 정의한 그림에서만 테이블과 정책 수를 센다. 외래 키는 선을 그린 곳에서 한 번씩 센다. 각 선의 이름은 오른쪽 테이블의 외래 키 열이다.
- `||`는 반드시 하나, `|o` 또는 `o|`는 없거나 하나, `o{`는 0개 이상이다. 예를 들어 `contracts |o--o| invitations`는 한 계약에 직접 의뢰가 최대 한 건이고 의뢰에도 연결된 계약이 최대 한 건이라는 뜻이다.
- PostgreSQL의 실제 테이블명과 주요 열을 쓴다. PK는 기본 키, FK는 외래 키, UK는 단일 열 고유 제약이다. 여러 열로 구성된 기본 키는 각 열에 PK를 붙인다. 복합 고유 제약과 특정 조건에서만 중복을 막는 부분 고유 인덱스는 본문에서 설명한다.
- 외래 키 51개 중 `inquiries.project_id`, `invitations.contract_id`, `chat_messages.offer_id` 세 열은 비워 둘 수 있다. 나머지 48개는 필수다. 부모 행 하나에 자식 행이 최대 하나인 관계는 10개다.

### 회원, 인증과 프로필

```mermaid
erDiagram
    users ||--o{ sessions : user_id
    users ||--o{ accounts : user_id
    users ||--o| profiles : user_id
    profiles ||--o{ portfolio_items : user_id
    profiles ||--o| profile_avatars : user_id

    users {
        text id PK
        text email UK
        text name
        boolean email_verified
    }
    sessions {
        text id PK
        text user_id FK
        text token UK
        timestamptz expires_at
    }
    accounts {
        text id PK
        text user_id FK
        text provider_id
        text account_id
    }
    verifications {
        text id PK
        text identifier
        text value
        timestamp expires_at
    }
    profiles {
        text user_id PK, FK
        Role role
        text bio
        text career
        text[] skills
        text company_name
        text industry
        text website
        text category
        int years_experience
        int hourly_rate
    }
    profile_avatars {
        text user_id PK, FK
        text object_key UK
        text content_type
    }
    portfolio_items {
        text id PK
        text user_id FK
        text title
        text url
        text object_key
        boolean is_public
    }
```

Better Auth가 `users`, `accounts`, `sessions`, `verifications`를 관리한다. 계정은 `(provider_id, account_id)`로 식별하며, 검증 자료는 별도의 식별자와 유효기간을 가져 사용자 외래 키가 없다. 가입 직후에는 프로필이 없을 수 있다. 온보딩에서 첫 활동을 정한다. 거래별 권한은 공고 소유자, 지원자, 계약 당사자로 결정한다. 공고를 게시할 때 의뢰인의 소개·회사명·업종을 확인한다. 지원할 때 프리랜서의 소개·분야·기술·경력 연수·시간당 단가·포트폴리오를 확인한다. 포트폴리오는 외부 HTTPS 링크와 저장소 객체 중 하나를 사용한다. 사진을 등록하면 `users.image`는 아바타 조회 경로를 가리키고 실제 객체 키는 `profile_avatars`에 저장한다.

### 공고와 지원

```mermaid
erDiagram
    users ||--o{ projects : owner_id
    users ||--o{ applications : freelancer_id
    users ||--o{ bookmarks : user_id
    users ||--o{ notifications : recipient_id
    projects ||--o{ bookmarks : project_id
    projects ||--o{ applications : project_id
    projects ||--o{ estimates : project_id
    applications ||--o| contracts : application_id
    projects ||--o{ contracts : project_id

    projects {
        text id PK
        text owner_id FK
        text title
        text category
        text[] skills
        int budget
        int duration
        int min_experience_years
        int estimated_hours
        timestamptz starts_at
        timestamptz deadline
        timestamptz deleted_at
        timestamptz cancelled_at
        text cancellation_reason
        ProjectStatus status
        int version
    }
    applications {
        text id PK
        text project_id FK
        text freelancer_id FK
        int amount
        int duration
        text message
        ApplicationStatus status
        text rejection_reason
    }
    bookmarks {
        text user_id PK, FK
        text project_id PK, FK
        timestamptz created_at
    }
    estimates {
        text id PK
        text project_id FK
        int project_version
        text source
        jsonb items
        int total
        timestamptz applied_at
    }
    notifications {
        text id PK
        text recipient_id FK
        text event_key
        text type
        text link
        timestamptz created_at
        timestamptz read_at
    }
```

| 업무 조건        | 저장과 검증                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 예산과 지원 금액 | 원화 정수로 10억 원까지 저장한다. 초안은 0원으로 시작할 수 있다. 게시 예산과 지원 금액은 1원 이상, 기간은 1~3,650일이다.                                                                                           |
| 모집 예약        | `starts_at`은 한국 날짜의 자정이다. 생략하거나 당일이면 바로 모집하고, 미래 날짜면 예약한다. 시작일이 있으면 마감 시각은 그 이후여야 한다.                                                                         |
| 삭제와 조건 고정 | 지원 이력이 있으면 예산과 마감일을 고정하고 삭제를 차단한다. 삭제 시 `deleted_at`과 버전만 갱신해 견적·북마크 원본은 남기고 조회에서 제외한다.                                                                     |
| 견적 적용        | 생성 시점의 `project_version`과 현재 초안 버전이 일치할 때만 예산을 바꾸고 버전을 올린다.                                                                                                                          |
| 지원과 선정      | `(project_id, freelancer_id)`가 고유하다. 부분 고유 인덱스 `one_selected`가 프로젝트별 `ACCEPTED`를 한 건으로 제한한다.                                                                                            |
| 마감             | 지원·수락·거절·마감은 프로젝트 행을 먼저 잠근다. 잠금 대기 후 DB 시각으로 다시 판단한다. 예약 시작·마감 작업은 기동 직후와 매분 대상 공고를 최대 100건씩 처리한다. 목록과 지원 시점에도 시작·마감 시각을 확인한다. |
| 북마크와 알림    | 북마크의 기본 키는 `(user_id, project_id)`다. 알림은 `(recipient_id, event_key)`가 고유하다. 소켓으로 보낸 뒤에도 DB에 남아 재접속 후 복구할 수 있다.                                                              |

`DRAFT → SCHEDULED → OPEN → MATCHED → IN_PROGRESS → COMPLETED`가 예약 공고의 정상 흐름이다. 즉시 모집 공고는 예약 단계를 건너뛴다. 모집 중 선정 없이 마감하면 `CLOSED`가 된다. 한 명을 선정할 때 그 지원서만 `ACCEPTED`로, 나머지 대기 지원서는 `REJECTED`로 바꾼다. 계약과 수신자별 알림까지 같은 트랜잭션에서 저장한 뒤에만 소켓으로 알린다.

### 직접 의뢰와 개인 거래

```mermaid
erDiagram
    projects ||--o{ invitations : project_id
    users ||--o{ invitations : client_id
    users ||--o{ invitations : freelancer_id
    contracts |o--o| invitations : contract_id
    users ||--o{ practice_trades : user_id

    invitations {
        text id PK
        text project_id FK
        text client_id FK
        text freelancer_id FK
        int project_version
        text message
        InvitationStatus status
        text contract_id FK, UK
        timestamptz created_at
        timestamptz responded_at
    }
    practice_trades {
        text id PK
        text user_id FK
        text kind
        text target_id
        text title
        text counterpart
        int amount
        int duration
        text scope
        text status
        int version
        text signer
        text order_id UK
        text payment_key UK
        boolean payment_pending
        timestamptz paid_at
        timestamptz settled_at
        int fee
        int net
        int rating
        int partner_rating
    }
```

- [직접 의뢰](../prisma/migrations/202612280021_invitations/migration.sql)는 공고 작성자(`client_id`)와 수신자(`freelancer_id`)를 구분한다. `(project_id, freelancer_id, project_version)`이 고유해 같은 버전을 같은 사람에게 다시 보낼 수 없다. `invitations_one_pending_per_version`은 공고 버전마다 답변 대기 중인 의뢰를 최대 한 건으로 제한한다.
- [수락 처리](../src/modules/direct-invitations/invitation.service.ts)는 기존 대기 지원서를 사용하거나 새로 만들고 계약을 연결한다. `ACCEPTED`일 때만 `contract_id`가 필수이고 나머지 상태에서는 비워 둔다. 일반 지원에서 시작한 계약에는 의뢰가 없어도 된다.
- [개인 거래](../prisma/migrations/202612280020_dual_practice/migration.sql)의 유일한 외래 키는 소유 회원 `user_id`다. `target_id`는 지원(`APPLY`)한 공고 또는 직접 의뢰(`DIRECT`)한 프리랜서의 식별자다. [거래 시작](../src/modules/practice-trades/practice.service.ts) 때 대상을 확인하고 제목과 상대방 이름을 복사한다. 원본 공고, 상대 계정과 회원 간 계약에는 쓰지 않는다.
- `practice_trades_open_target`은 `(user_id, kind, target_id)`별로 후기 작성 전(`status <> 'REVIEWED'`) 거래를 하나만 허용한다. 정산을 마쳐도 후기를 쓰기 전에는 기존 거래를 다시 연다. 주문 번호와 결제 키는 값이 있을 때 각각 고유하다. 예시 상대의 후기는 공개 평점에 합산하지 않는다.

### 협상, 계약 서명과 납품

```mermaid
erDiagram
    users ||--o{ contracts : client_id
    users ||--o{ contracts : freelancer_id
    contracts ||--o{ offers : contract_id
    contracts ||--o{ signatures : contract_id
    contracts ||--o{ deliveries : contract_id
    contracts ||--o{ progress_entries : contract_id
    deliveries ||--o| revision_requests : delivery_id
    users ||--o{ offers : author_id
    users ||--o{ signatures : signer_id
    users ||--o{ deliveries : author_id

    contracts {
        text id PK
        text project_id FK
        text application_id FK, UK
        text client_id FK
        text freelancer_id FK
        ContractStatus status
        int version
        int amount
        int duration
        text terms
        int fee_rate
        timestamptz ended_at
        text end_reason
        timestamptz completed_at
    }
    offers {
        text id PK
        text contract_id FK
        text author_id FK
        int version
        int amount
        int duration
        text scope
        timestamptz accepted_at
        timestamptz rejected_at
    }
    signatures {
        text id PK
        text contract_id FK
        text signer_id FK
        int version
        text name
        text drawing
        timestamptz signed_at
    }
    progress_entries {
        text id PK
        text contract_id FK
        text author_id
        int percent
        text note
        timestamptz created_at
    }
    deliveries {
        text id PK
        text contract_id FK
        text author_id FK
        int version
        text message
        text url
        timestamptz created_at
    }
    revision_requests {
        text delivery_id PK, FK
        text reason
        timestamptz created_at
    }
```

- [계약 이력](../prisma/migrations/202612280008_negotiation/migration.sql)에서 `contracts_one_current`는 `ended_at IS NULL`인 계약을 프로젝트당 한 건만 허용한다. 기존 협상이 `ENDED`로 끝나면 선정했던 지원을 거절로 바꾸고 기한에 따라 재모집하거나 마감한다. 공고를 취소하면 `CANCELLED`로 기록한다. 이미 자동 거절한 지원은 복원하지 않는다.
- 제안의 `(contract_id, version)`과 서명의 `(contract_id, version, signer_id)`가 고유하다. 재제안은 새 버전을 만든다. 이전 서명을 보존하고 양측이 같은 최신 버전에 서명하면 `SIGNED`로 바뀐다. PDF는 체결된 계약에서 현재 버전의 당사자 서명만 사용한다.
- [진행·수정 기록](../prisma/migrations/202612280015_trade_history/migration.sql)에서 진행률은 0~100 정수다. 납품의 `(contract_id, version)`은 고유하다. `DELIVERED → REVISION_REQUESTED → DELIVERED`마다 직전 버전을 대조하고 새 납품을 추가한다. 수정 요청은 납품당 최대 한 건이다. 승인 시 최신 납품 버전을 검사하고 `contracts.completed_at`에 완료 시각을 남긴다. 별도 승인 버전 열이나 수정 요청자 열은 없다. 계약 의뢰인과 마지막 납품으로 확인한다.

### 계약 전 문의와 메시지함

```mermaid
erDiagram
    users ||--o{ inquiries : host_id
    users ||--o{ inquiries : member_id
    projects |o--o{ inquiries : project_id
    inquiries ||--o{ inquiry_messages : inquiry_id
    inquiries ||--o{ inquiry_reads : inquiry_id

    inquiries {
        text id PK
        text host_id FK
        text member_id FK
        text project_id FK
    }
    inquiry_messages {
        text id PK
        text inquiry_id FK
        text sender_id
        text request_id
        int sequence
        text text
        text object_key UK
        text content_type
        int size
        text file_hash
        timestamptz created_at
    }
    inquiry_reads {
        text inquiry_id PK, FK
        text user_id PK
        int sequence
    }
```

한 문의에는 서로 다른 두 회원만 참여한다. [Prisma의 세 모델](../prisma/schema/chat.prisma)과 [문의 마이그레이션](../prisma/migrations/202612280022_inquiries/migration.sql)은 다음과 같이 대화가 섞이거나 중복되는 일을 막는다.

- **공고 문의**는 `Inquiry`의 `host_id`에 공고 작성자, `member_id`에 문의하거나 지원한 회원을 기록한다. `(project_id, member_id)` 조합은 고유하다. 예를 들어 한 회원이 공고에서 먼저 질문한 뒤 지원하면 작성자가 지원자 목록에서 연락해도 기존 대화를 연다. 다른 지원자의 문의는 별도 대화다.
- **프로필 문의**는 `project_id`가 비어 있다. 최초 문의를 받은 프로필 주인이 `host_id`, 문의한 회원이 `member_id`다. DB의 `inquiry_profile_pair` 인덱스가 두 회원 번호를 정렬한 조합으로 중복을 막아 누가 먼저 문의해도 한 대화만 생긴다.
- **메시지**는 `InquiryMessage`에 저장한다. 같은 문의에서 `sequence`는 표시 순서, `(sender_id, request_id)`는 한 사람이 보낸 요청의 중복을 구분한다. 첨부가 있으면 저장 경로·파일 종류·크기·파일 지문 네 값을 함께 기록한다. 파일 자체는 비공개 저장소에 두며 지문은 같은 요청으로 다른 파일을 보내는지 확인하는 데 쓴다.
- **읽은 위치**는 `InquiryRead`에 문의·참여자마다 한 행씩 둔다. 메시지를 볼 때마다 본인이 마지막으로 확인한 순번만 앞으로 옮긴다. 아직 기록이 없으면 0부터 계산한다.

[메시지함](../src/modules/chat/inbox.service.ts)은 별도 테이블 없이 문의와 계약 대화를 함께 조회한다. 메시지가 있는 대화만 마지막 발송 시각순으로 보여 준다. 각 대화에서 내가 읽은 위치보다 뒤에 있는 상대방 메시지만 세고, 이를 합쳐 상단 메뉴에 표시한다. 문의를 시작해도 지원서나 계약은 생기지 않는다. 선정 후에도 기존 문의 내용을 계약 대화로 옮기거나 다시 쓰지 않는다.

### 채팅, 제안과 첨부

```mermaid
erDiagram
    contracts ||--o{ chat_messages : contract_id
    contracts ||--o{ chat_reads : contract_id
    offers |o--o| chat_messages : offer_id
    chat_messages ||--o| chat_attachments : message_id

    chat_messages {
        text id PK
        text contract_id FK
        text sender_id
        text request_id
        int sequence
        text text
        text offer_id FK, UK
        timestamptz created_at
    }
    chat_reads {
        text contract_id PK, FK
        text user_id PK
        int sequence
    }
    chat_attachments {
        text id PK
        text message_id FK, UK
        text object_key UK
        text content_type
        int size
    }
```

[계약 채팅 테이블](../prisma/migrations/202612280007_chat/migration.sql)은 `(contract_id, sequence)`로 순서를 보장하고 `(contract_id, sender_id, request_id)`로 재전송을 구분한다. 참여자별 읽음 위치는 `(contract_id, user_id)` 한 행이며 서버는 더 큰 순번만 저장한다. 제안 생성과 연결 메시지 저장은 같은 트랜잭션에서 처리한다. 파일 자체는 비공개 저장소에 보관한다.

### 테스트 결제, 정산과 상호 평가

```mermaid
erDiagram
    contracts ||--o{ payments : contract_id
    contracts ||--o| settlements : contract_id
    payments ||--o| settlements : payment_id
    payments ||--o{ payment_events : payment_id
    payments ||--o{ refunds : payment_id
    contracts ||--o{ reviews : contract_id
    users ||--o{ reviews : author_id
    users ||--o{ reviews : target_id

    payments {
        text id PK
        text contract_id FK
        text order_id UK
        text payment_key UK
        PaymentProvider provider
        PaymentStatus status
        int amount
        timestamptz updated_at
        timestamptz held_at
        text check_reason
        timestamptz retry_at
    }
    payment_events {
        text id PK
        text payment_id FK
        text result
        timestamptz created_at
    }
    refunds {
        text id PK
        text payment_id FK
        text requested_by
        int amount
        text reason
        text status
        timestamptz created_at
        timestamptz processed_at
    }
    settlements {
        text id PK
        text contract_id FK, UK
        text payment_id FK, UK
        int amount
        int fee_rate
        int fee_amount
        int net_amount
        timestamptz created_at
    }
    reviews {
        text id PK
        text contract_id FK
        text author_id FK
        text target_id FK
        Role target_role
        int rating
        text comment
        text[] tags
    }
```

| 단계        | 유지해야 하는 조건                                                                                                                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 주문과 복구 | 부분 고유 인덱스 `payments_one_live`가 계약별로 `FAILED`와 `EXPIRED` 이외 상태의 주문을 합쳐 한 건으로 제한한다. 확정 실패나 만료 주문은 `FAILED`, `EXPIRED`로 남는다.                                                                                                |
| 납품과 완료 | 승인 후 대금은 모의 보관 상태인 `HELD`로 바뀐다. 납품 후 의뢰인이 검수하면 결제는 `RELEASED`가 된다. 계약과 결제에 각각 고유한 정산 기록을 한 건만 만든다. 실제 지급은 없다.                                                                                          |
| 수수료      | [신규 계약](../prisma/migrations/202612280004_settlement/migration.sql)의 기본 `fee_rate`는 10이다. 원 단위 미만을 버린 수수료를 총액에서 뺀 값이 순지급액이다. 기존 계약은 0%를 유지한다. 이전 정산 행의 `net_amount`가 비어 있으면 총액을 그대로 보여 준다. |
| 환불        | `HELD → REFUND_PENDING → REFUNDED`가 정상 경로다. `one_refund_per_order`는 실패 이외의 환불을 주문당 한 건으로 제한한다. 실패가 확인되면 `FAILED` 환불 기록을 남기고 대금을 다시 `HELD`로 돌린다. 계약 행 잠금으로 검수와 환불을 직렬화한다.                          |
| 외부 대조   | 주문 번호와 결제 키가 일치해야 서버가 토스 상태를 재조회한다. 동기화 이벤트 식별자는 결제 ID·상태·마지막 거래 키를 조합한다. 환불 처리 이벤트는 환불 ID로 구분한다. 동일 ID 중복 삽입은 건너뛴다.                                                                     |
| 상호 리뷰   | 서버가 계약 상대방을 대상으로 정한다. `(contract_id, author_id)`가 고유하고, 자기 평가와 범위를 벗어난 별점은 DB에서 차단한다. 허용 별점은 정수 1~5다.                                                                                                                |

[후기 작성](../src/modules/contract-reviews/review.service.ts) 때 서버가 계약에서 상대방의 역할을 확인해 `reviews.target_role`을 기록한다. [역할별 후기 집계](../src/modules/profile/profile.service.ts)는 이 값이 없는 기존 후기에만 대상 회원의 최초 프로필 역할을 사용한다.

[환불 처리](../src/modules/payments/refund.process.ts)는 토스에 취소를 요청하기 전에 기존 `payments` 행의 상태·확인 사유·수정 시각(`updated_at`)과 해당 환불의 처리 상태를 대조한다. 조건이 맞는 한 요청만 `check_reason`을 `CANCEL_IN_PROGRESS`로 바꾸고 `retry_at`에 1분 뒤 시각을 기록한다. 이후 서버가 중단되면 이 시각부터 같은 환불 ID로 결과를 다시 확인할 수 있다. [DB 제약](../prisma/migrations/202612280019_payment_check/migration.sql)은 확인 사유와 재시도 시각을 함께 기록하거나 함께 비우도록 한다.

[결제 대조](../src/modules/payments/payment-sync.service.ts)에서 정산 후 전액 취소가 확인되면 `settlements`를 유지하고 `payment_events.result`에 `MISMATCH`를 남긴다. 일시적인 조회 오류가 풀려도 이 기록은 남는다. 계약 상세의 `needsCheck`와 거래 내역의 `canRequestRefund`, `canProcessRefund`는 조회할 때 계산하므로 별도 열에 저장하지 않는다.

### 관리 권한과 신고

```mermaid
erDiagram
    users ||--o{ admin_grants : user_id
    users ||--o| member_restrictions : user_id
    users ||--o{ reports : reporter_id
    users ||--o{ reports : target_id
    users ||--o{ audit_entries : actor_id

    admin_grants {
        text user_id PK, FK
        AdminPermission permission PK
        timestamptz expires_at
        timestamptz revoked_at
    }
    member_restrictions {
        text user_id PK, FK
        timestamptz restricted_at
    }
    reports {
        text id PK
        text reporter_id FK
        text target_id FK
        text reason
        ReportStatus status
        text result
        timestamptz created_at
        timestamptz updated_at
    }
    audit_entries {
        text id PK
        text actor_id FK
        text target_id
        text action
        text reason
        timestamptz created_at
    }
```

관리 권한은 역할과 별개다. 유효한 권한별로 통계·정산·환불·회원·신고 업무를 제한한다. [신고 정책](../prisma/migrations/202612280012_reports/migration.sql)은 자기 신고를 금지한다. 동일한 신고자와 대상 조합의 미종결 신고는 한 건까지만 허용한다. 처리 이력은 `action`에 따라 회원·신고·결제·환불 ID를 `target_id`로 사용한다.

- [신고 처리](../src/modules/moderation/moderation.service.ts)는 조회한 `reports.status`가 저장 시점에도 같을 때만 단계를 변경한다. 조치·기각 사유는 신고자가 볼 수 있는 `reports.result`에 저장한다. 담당자가 단계별로 입력한 사유는 `audit_entries.reason`에 남기며 검토·종결 메모는 공개 결과에 넣지 않는다.
- [회원 제한과 해제](../src/modules/moderation/member.service.ts)는 대상의 `users` 행을 먼저 잠근다. `member_restrictions`에 행이 있으면 제한 중이다. 제한을 바꿀 때만 `MEMBER:RESTRICT` 또는 `MEMBER:RESTORE` 이력을 함께 남긴다. 제한 시에는 같은 트랜잭션에서 대상의 `sessions` 행도 삭제한다.

`audit_entries.target_id`와 `chat_messages.sender_id`, `chat_reads.user_id`, `inquiry_messages.sender_id`, `inquiry_reads.user_id`, `progress_entries.author_id`, `refunds.requested_by`는 직접적인 사용자 외래 키가 아니다. 업무 코드와 행 수준 정책에서 대상 또는 당사자를 대조한다.

## 행 수준 보안과 API 권한

행 수준 보안(RLS)은 같은 쿼리를 실행해도 현재 요청자가 접근할 수 있는 행만 허용한다. 업무 테이블 31개의 정책 74개는 최종 마이그레이션까지의 `CREATE POLICY`를 세고 `ALTER POLICY`는 기존 정책의 변경으로 처리한 수다. 인증 테이블 4개는 [Better Auth 설정](../src/lib/auth.ts)과 [세션 검사](../src/middleware/auth.middleware.ts)를 거친다. [앱 계정의 SQL 권한](../prisma/migrations/202612280002_guards/migration.sql) 자체는 이 네 테이블을 회원별로 나누지 않는다.

[실행 계정 설정](../src/lib/prisma.ts)에서 `withActor`는 인증된 ID를 `set_config('app.user_id', …, true)`로 현재 트랜잭션에만 넣는다. 업무 권한 검사는 마이그레이션 소유자와 분리한 `workbridge_app` 계정으로 수행한다. 테이블 소유자·슈퍼유저·RLS 우회 권한을 가진 계정은 이 검증에 사용하지 않는다.

| 테이블                                                 | PostgreSQL 정책                                                                                                                         | Express가 추가로 검사하는 내용                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `bookmarks`                                            | [`own_bookmarks`](../prisma/migrations/202612280020_dual_practice/migration.sql)는 본인과 프로필 존재를 확인하고 저장할 공고가 초안이거나 삭제된 경우를 제외한다.                                                       | [기본 프로필이 있는 로그인 회원](../src/modules/bookmarks/bookmark.route.ts)이 이용한다. [저장 시](../src/modules/bookmarks/bookmark.service.ts) 본인 공고는 403, 초안·삭제한 공고는 404로 거절한다.                                                    |
| `notifications`                                        | `read_notifications`와 `update_notifications`는 수신자 본인에게만 적용한다. 실행 계정은 `read_at`만 갱신할 수 있고 삭제 권한이 없다.    | 첫 읽음 시각만 기록한다. 커서도 수신자 소유인지 확인한다.                                                           |
| `notifications` 생성                                   | `insert_notifications`는 다른 사람에게 생성할 수 있도록 `WITH CHECK (true)`다. 서버가 ID를 정하고 `createMany`로 반환 행 없이 저장한다. | 외부용 알림 생성 경로는 없다. 업무 서비스가 수신자·이벤트 키를 결정한다. 실행 계정의 연결 정보는 서버에만 보관한다. |
| `users`, `accounts`, `sessions`, `verifications`       | Better Auth 관리 영역이다. 업무 테이블의 사용자별 RLS가 적용되지 않는다.                                                                | 세션 유효성, 회원 제한, 공개·관리 응답에 필요한 필드만 선택한다.                                                    |
| `profiles`, `profile_avatars`, `portfolio_items`       | 프로필·사진은 조회 허용, 포트폴리오는 공개 또는 본인만 조회한다. 본인만 수정하며 역할 수정 권한은 없다.                                 | 공개 필드, 작업별 필수 항목, 파일 접근을 검사한다.                                                             |
| `projects`, `estimates`                                | 비삭제 공개 공고 또는 소유자에게 조회를 허용한다. 견적은 소유자만 접근한다. 협상 결렬 직전에는 선정자에게 재모집·마감 전환을 허용한다.  | 삭제한 공고·견적을 제외하고 버전·모집 기간·기존 지원을 확인한다.                                                    |
| `applications`                                         | 지원자와 공고 작성자가 조회한다. 본인 지원만 생성한다. 선정자의 협상 종료 시 수락 상태를 거절로 바꾸는 예외가 있다.                     | 프리랜서 프로필과 중복·마감·선정 여부를 확인한다.                                                                   |
| `invitations` | 발신·수신자만 조회한다. 공고 작성자는 발송·철회하고 수신자는 거절할 수 있다. 수락은 `wb_accept_invitation`에서 따로 처리한다. | 발송 대상, 필수 프로필과 기존 지원 이력을 검사한다. 응답 전 공고를 잠그고 모집 기한과 버전을 확인한다. |
| `practice_trades` | `practice_owner`가 본인 행만 허용한다. 실행 계정에는 조회·추가와 지정한 열의 수정만 허용한다. | 소유자와 거래 단계·버전·결제 확인 여부를 검사한다. |
| `contracts`, `offers`, `signatures`                    | 계약 당사자와 정산·환불 권한 보유자가 계약을 읽는다. 제안·서명은 당사자 전용이며 제안자는 자기 제안에 응답할 수 없다.                   | 계약 상세·PDF와 제안·서명에는 당사자 조건과 현재 버전을 확인한다.                                                   |
| `inquiries` | 조회·생성 정책 2개. 두 참여자만 조회한다. 공고 작성자가 먼저 문의할 때는 모집 중인 본인 공고의 검토 중인 지원서가 필요하다. 프로필 문의는 공개 프리랜서를 대상으로 한다. | 로그인·기본 프로필·상대방과 대상의 상태를 확인한다. 본인에게는 문의할 수 없다. |
| `inquiry_messages` | 조회·발송 정책 2개. 참여자가 본인 명의로만 보낸다. 공고 문의는 모집 중에만 발송할 수 있다. | 메시지 순번과 중복을 검사한다. 원본과 미리보기를 열기 전에 해당 대화 참여 여부를 다시 확인한다. |
| `inquiry_reads` | 조회·추가·변경 정책 3개. 두 참여자가 읽은 순번을 볼 수 있다. 본인 위치만 실제 메시지 순번으로 저장한다. | 서버는 이전보다 큰 순번만 반영한다. 모집 종료 후에도 과거 메시지를 읽음 처리할 수 있다. |
| `chat_messages`, `chat_attachments`, `chat_reads`      | 당사자만 대화를 읽으며 첨부는 해당 메시지에 귀속한다. 읽음 위치는 본인만 변경한다.                                                      | 종료 후 발송 차단, 파일 형식·용량, 순번·요청 ID와 읽음 위치를 확인한다.                                             |
| `progress_entries`, `deliveries`, `revision_requests`  | 당사자만 조회한다. 수행자가 진행률과 납품을 등록하고 의뢰인이 수정을 요청한다.                                                          | 보관 상태, 최신 납품과 중복 요청을 확인한다.                                                                        |
| `payments`, `refunds`, `payment_events`, `settlements` | 당사자 및 정산·환불 권한 보유자가 조회한다. 결제·정산 기록은 의뢰인 문맥에서 변경하며 별도 정책으로 담당자의 환불 처리 시작을 허용한다. | 관리 권한·본인 결제 처리 금지, 계약액과 PG 조회 결과, 중복 환불·정산을 검사한다.                                    |
| `reviews`                                              | 공개 조회와 완료한 계약의 상대방에 대한 본인 작성만 허용한다.                                                                           | 작성자 역할별 허용 태그와 중복 후기를 검사하고 평가 대상의 계약상 역할을 서버가 정한다.                                                                     |
| `admin_grants`, `member_restrictions`                  | 실행 계정은 본인 권한만 읽을 수 있다. 회원 제한은 본인 또는 회원 담당자가 확인하며 담당자 본인의 제한 변경을 금한다.                    | 만료·회수 여부와 업무별 권한을 검사한다. 제한 시 세션을 폐기하고 관련 소켓을 끊는다.                                |
| `reports` | 신고자는 본인 신고를 읽는다. 신고 담당자는 본인이 대상인 신고를 읽을 수 없고 본인이 신고자이거나 대상이면 수정할 수 없다. | [관리 목록](../src/modules/moderation/moderation.query.ts)에서 두 경우 모두 제외한다. 다음 단계와 공개할 결과를 확인하고 상태와 이력을 함께 저장한다. |
| `audit_entries` | [기존 이력 정책](../prisma/migrations/202612280005_profile/migration.sql)과 [신고·회원 이력 제한 정책](../prisma/migrations/202612290001_moderation_audit/migration.sql)을 모두 적용한다. | 해당 업무 권한과 대상의 존재를 확인한다. 본인이 당사자인 신고와 본인 회원 이력은 제외하고 대상 ID와 행위 종류를 함께 대조한다. |

`moderation_audit_scope`는 앱 계정이 신고·회원 이력을 조회하거나 추가할 때 이용 제한과 현재 권한을 확인한다. 권한을 잃으면 자신이 작성한 이력도 읽을 수 없다. `REPORT:`로 시작하는 이력은 신고자와 신고 대상자를 제외한 신고 담당자만, `MEMBER:`로 시작하는 이력은 대상 회원을 제외한 회원 담당자만 접근할 수 있다. 결제·환불 등 다른 이력에는 기존 권한 기준을 유지한다.

[통합 테스트](../tests/market-integration.test.ts)는 격리된 `workbridge_test`에 필요한 계정을 만들어 타인의 북마크 조회·알림 변경과 사용자 정보 없는 조회가 차단되는지 확인한다. 같은 시각의 알림 24건을 커서로 복구하고 다른 회원의 커서는 거절하는지 검사한다. 같은 회원에게 보낼 알림 두 건을 동시에 저장할 때는 목록 조회 후 확정된 두 건 모두 일괄 읽음에서 제외되는지 확인한다.

## PostgreSQL 함수와 변경 이력

[schema](../prisma/schema)는 현재 모델을 보여 주고 [migrations](../prisma/migrations)는 빈 DB에서 그 구조까지 도달하는 순서를 기록한다. 이미 적용된 SQL에는 저장된 체크섬이 있어 설명을 이곳에 모았다. 아래 함수명은 정의로, 본문의 링크는 서비스의 호출 지점으로 연결된다.

| SQL 함수 | 입력과 결과, 사용하는 이유 |
| --- | --- |
| [`wb_actor()`](../prisma/migrations/202612280007a_authorization/migration.sql#L2) | [withActor](../src/lib/prisma.ts)가 현재 트랜잭션에 지정한 사용자 ID를 읽는다. 값이 없거나 비어 있으면 `NULL`을 반환해 비회원으로 처리한다. |
| [`wb_owner(pid)`](../prisma/migrations/202612280007a_authorization/migration.sql#L8) | 공고 번호로 작성자와 현재 사용자가 같은지 확인한다. 지원서 등 관련 자료의 접근 정책에서 쓴다. |
| [`wb_participant(cid)`](../prisma/migrations/202612280007a_authorization/migration.sql#L4) | 계약 번호로 현재 사용자가 의뢰인 또는 프리랜서인지 확인한다. 계약에 딸린 자료를 읽을 때 두 참여자 모두를 구별할 수 있다. |
| [`wb_selected(pid)`](../prisma/migrations/202612280013_selection/migration.sql#L1) | 공고에서 현재 회원이 협상 또는 서명 중인 선정자인지 판정한다. [처음 정의한 버전](../prisma/migrations/202612280007a_authorization/migration.sql#L12)과 달리 종료된 협상의 선정자에게는 이 권한이 남지 않는다. |
| [`wb_has_permission(requested)`](../prisma/migrations/202612280005_profile/migration.sql#L52) | 요청한 관리 권한이 현재 회원에게 있고 회수되지 않았으며 만료 전이거나 기한이 없는지 확인한다. |
| [`wb_application_count(project_id)`](../prisma/migrations/202612280006_schedule/migration.sql#L10) | [공고 조회](../src/modules/projects/project.query.ts)에서 지원서 본문을 공개하지 않고 건수만 구한다. 삭제한 공고와 다른 회원의 초안은 집계에서 제외한다. |
| [`wb_lock_project(project_id)`](../prisma/migrations/202612280006_schedule/migration.sql#L23) | [공고 잠금](../src/modules/projects/project.lock.ts)에서 접근 가능한 공고 한 행을 잠그고 ID를 돌려준다. 지원과 마감이 겹치면 먼저 시작한 변경이 끝난 뒤 다음 요청이 상태를 검사한다. |
| [`wb_accept_invitation(iid)`](../prisma/migrations/202612280021_invitations/migration.sql#L48) | [직접 의뢰 수락](../src/modules/direct-invitations/invitation.service.ts)에서 공고를 먼저 잠그고 수신자와 버전, 기한을 다시 확인한다. 대기 중인 지원서를 활용하거나 새로 만든 뒤 계약 ID와 나머지 지원자에게 거절을 알릴 정보를 돌려준다. |
| [`wb_notification_time(recipients)`](../prisma/migrations/202612290002_notification_order/migration.sql#L3) | [`notify`](../src/modules/notifications/notification.service.ts)가 수신자 ID 목록을 넘긴다. 같은 수신자를 포함하는 저장 요청은 앞선 트랜잭션이 끝날 때까지 기다린다. DB 현재 시각과 해당 수신자들의 최신 알림보다 1밀리초 뒤인 시각 중 늦은 값을 새 묶음의 `created_at`으로 쓴다. 기존 행은 변경하지 않는다. |
| [`wb_toss_owner(oid, pkey)`](../prisma/migrations/202612280015_trade_history/migration.sql#L29) | [결제 상태 동기화](../src/modules/payments/payment-sync.service.ts)에서 토스 주문 번호와 저장된 결제 키가 모두 맞을 때만 의뢰인 ID를 찾는다. 결제 성공 여부는 이후에 결제사 조회 결과로 확인한다. |
| [`wb_metrics(day_from, day_to, sample_scope, trade_status)`](../prisma/migrations/202612280018_metrics/migration.sql#L2) | [운영 통계 조회](../src/modules/admin-metrics/metrics.query.ts)에서 기간별로 호출한다. 통계 권한과 이용 제한을 확인하고 한국 시각의 시작일 자정부터 종료일 다음 날 자정 직전까지 집계한 JSON을 반환한다. [통계 서비스](../src/modules/admin-metrics/metrics.service.ts)가 마켓 예시 자료를 구분한다. 직전 기간 비교에도 같은 함수와 자료 구분을 쓴다. |

함수 외에 [초기 제약](../prisma/migrations/202612280002_guards/migration.sql)은 중복 선정을 막고, [공고 보존](../prisma/migrations/202612280003_project_protect/migration.sql)은 삭제 시각을 추가한다. [수수료](../prisma/migrations/202612280004_settlement/migration.sql)는 기존 계약과 새 계약의 적용률을 구분한다. [채팅](../prisma/migrations/202612280007_chat/migration.sql)은 메시지 순서와 재전송 기준을, [협상](../prisma/migrations/202612280008_negotiation/migration.sql)은 결렬과 취소를, [신고](../prisma/migrations/202612280012_reports/migration.sql)는 회원별 처리 기록을 정의한다.

[거래 상태](../prisma/migrations/202612280014_trade_states/migration.sql)에서 수정 요청과 환불을 구분한다. [환불 권한](../prisma/migrations/202612280016_refund_admin/migration.sql)은 담당자의 처리 시작 조건을, [결제 재확인](../prisma/migrations/202612280019_payment_check/migration.sql)은 대조 사유와 재시도 시각을 정의한다. [통합 회원과 개인 거래](../prisma/migrations/202612280020_dual_practice/migration.sql)는 회원 한 명의 활동을 거래별로 나누고 개인 거래를 일반 거래와 분리한다.

## 검증 범위

[공고 보존](../tests/project-protection-integration.test.ts), [직접 의뢰](../tests/invitations-integration.test.ts), [개인 거래 격리](../tests/market-demo.test.ts), [계약 전 문의와 메시지함](../tests/inquiry-integration.test.ts), [계약 채팅](../tests/chat-integration.test.ts), [거래](../tests/commerce-integration.test.ts), [회원·신고](../tests/moderation-integration.test.ts), [통계](../tests/metrics-integration.test.ts) 통합 테스트에서 역할별 API 접근과 주요 저장 결과를 확인할 수 있다. 테스트 준비와 정리는 격리된 DB의 소유자 권한을 사용하고 업무 요청은 앱 권한으로 수행한다.
