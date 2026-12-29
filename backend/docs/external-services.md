# WorkBridge 외부 서비스 발급과 연결

먼저 Google 로그인을 연결한다. 나머지는 키와 권한이 준비된 순서에 따라 한 서비스씩 적용하고 확인한다. 현재 운영 사이트는 [workbridge.hongsik.blog](https://workbridge.hongsik.blog)다.

## 1. Google 로그인

**필요한 것은 웹 애플리케이션용 OAuth 클라이언트 ID와 클라이언트 보안 비밀번호 두 개다.** 일반 API 키와 서비스 계정은 이 로그인에 사용할 수 없다.

1. [Google Cloud 콘솔](https://console.cloud.google.com/) 상단의 프로젝트 선택기에서 WorkBridge용 프로젝트를 선택하거나 만든다. 이름은 `WorkBridge`로 정할 수 있다.
2. [Google 인증 플랫폼](https://console.cloud.google.com/auth/overview)에서 처음 설정할 때 **시작하기**를 누른다. 앱 이름은 `WorkBridge`, 사용자 지원 이메일과 개발자 연락처는 확인 가능한 본인 이메일을 입력한다. 일반 Gmail 계정도 로그인할 수 있도록 대상은 **외부**로 선택한다. 안내 내용을 검토하고 앱을 만든다.
3. 테스트 단계에서는 [대상](https://console.cloud.google.com/auth/audience)에서 **테스트 사용자 → 사용자 추가**로 직접 로그인할 계정을 등록한다. 기본 로그인 범위는 `openid`, `email`, `profile`이다. Gmail·Drive 데이터 접근은 요청하지 않는다.
4. [클라이언트](https://console.cloud.google.com/auth/clients)에서 **클라이언트 만들기 → 웹 애플리케이션**을 선택한다. 이름은 `WorkBridge Web`으로 입력한다.
5. **승인된 리디렉션 URI**에 아래 표에서 해당 환경의 주소를 등록한다. Express가 인증 코드를 교환하므로 로컬에서는 4000번 포트로 돌아온다. 주소 끝에 슬래시를 추가하지 않는다. 개발용 클라이언트는 운영과 분리하는 것을 권장한다.
6. **만들기**를 누른 뒤 같은 클라이언트의 ID와 보안 비밀번호를 각각 서버의 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`에 설정한다. 두 값과 내려받은 JSON은 채팅·이슈·스크린샷에 공유하지 않는다.

| 환경 | 로그인 화면 | 승인된 리디렉션 URI |
| --- | --- | --- |
| 로컬 개발 | [localhost:3000](http://localhost:3000/sign-in) | `http://localhost:4000/api/auth/callback/google` |
| AWS 운영 | [workbridge.hongsik.blog](https://workbridge.hongsik.blog/sign-in) | `https://workbridge.hongsik.blog/api/auth/callback/google` |

**로컬 개발** · `backend/.env`의 `WORKBRIDGE_DEV_GOOGLE_FILE`이 가리키는 파일이 있으면 [서버](../src/config/env.ts)가 그 파일의 두 값을 우선한다. [예시 설정](../.env.example)의 `../.local/market/google.env`는 `backend/` 기준 경로다. 파일을 지정하지 않았거나 파일이 없으면 서버 환경변수나 `backend/.env`의 두 값을 사용한다.

**AWS 운영** · [운영 서버 설정](#비밀값을-출력하지-않고-적용하기)에서 운영용 클라이언트를 관리한다. **승인된 JavaScript 원본**을 별도로 등록한다면 `https://workbridge.hongsik.blog`를 입력한다.

**확인 순서** · 해당 환경의 로그인 화면에서 **Google로 계속하기**를 누르고 테스트 계정을 선택한다. 첫 가입 때 시작할 활동을 선택하고 로그아웃한 뒤 같은 계정으로 다시 로그인해 기존 설정이 유지되는지 확인한다. 동의를 취소하면 로그인 화면으로 돌아와야 한다. `redirect_uri_mismatch`가 보이면 선택한 클라이언트의 리디렉션 URI와 표의 주소를 프로토콜·호스트·포트·끝 슬래시까지 대조한다.

[Google 동의 화면 설정](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Google 웹 클라이언트 만들기](https://developers.google.com/workspace/guides/create-credentials) · [Better Auth Google 연동](https://better-auth.com/docs/authentication/google)

## 2. Codex CLI 단가 분석

WorkBridge는 단가 분석에 Codex CLI만 사용한다. CLI를 실행하는 계정의 [ChatGPT 로그인](https://learn.chatgpt.com/docs/auth)과 인터넷 연결이 필요하다. 실제 분석은 해당 계정의 Codex 사용량에 반영된다.

| `AI_PROVIDER` | 실행 조건 | 동작 |
| --- | --- | --- |
| `codex-private` | `NODE_ENV=production` | EC2의 비공개 워커에서 CLI를 실행한다. |
| `codex` | `NODE_ENV=development`이고 `FRONTEND_ORIGIN`과 `BETTER_AUTH_URL`이 모두 로컬 주소 | 개발 PC의 백엔드가 CLI를 실행한다. |
| `disabled` 또는 설정 생략 | 모든 환경 | 분석을 끄고 예산을 직접 입력한다. |

[서버 설정 예시](../.env.example)는 로컬 개발용으로 `AI_PROVIDER=codex`를 지정한다. 설정한 모드의 실행 조건이 맞지 않으면 분석을 끈다. `GET /api/v1/health`의 `aiProvider`는 [서버가 설정을 확인한 결과](../src/config/features.ts)다. CLI 설치, 로그인과 워커 연결은 실제 분석으로 확인한다.

### 분석 범위와 예산 반영

1. 기본 프로필을 등록한 계정으로 ‘50개 지점에 예약 기능이 필요합니다. 로그인과 결제 기능은 제외합니다.’를 적어 본인 초안을 저장한다. 서버는 [미리 정한 목록](../src/integrations/ai/estimate.scope.ts)을 기준으로 제목과 설명에서 기능명 최대 16개, 제목·설명·필요 기술에서 기술명 최대 8개를 찾는다. 이때는 CLI를 실행하지 않는다.
2. **분석할 기능과 수량을 확인하세요**에서 예시 문장의 예약 수량이 50지점이고 로그인과 결제가 빠졌는지 확인한다. 수량이 없는 기능은 1건을 제안한다. ‘3~5개 지점’처럼 수량이 불분명하면 직접 수량을 입력하거나 항목을 해제한다.
3. 한 항목 이상 선택하고 **예산 분석하기**를 누른다. 화면에서 보낸 작업 목록(`work`)을 서버가 검증한 뒤 두 모드 모두 선택한 기능명·수량·단위와 추린 기술명만 CLI에 전달한다. 분석할 기능이 없으면 초안에 구체적인 기능을 추가하거나 예산을 직접 입력한다.
4. 항목별 소계와 근거, 합계와 기존 예산의 차이를 확인한다. **이전 견적 보기**에서 이력을 선택해 비교한다. 같은 초안 버전에서 **초안 예산에 반영** 또는 **선택한 견적 반영**을 눌러야 예산이 바뀐다. 분석에 실패하면 재시도하거나 직접 예산을 입력한다.

[견적 API](./api.md#5-견적-제안과-양측-서명)에서 `work`를 생략해도 두 모드 모두 미리보기에서 검증한 작업과 기술명만 전달한다. 초안 원문은 보내지 않는다. 기능이 없거나 자동으로 결정할 수 없는 수량이 있거나 기능 목록이 잘렸으면 이 요청은 CLI 호출 전에 422로 끝난다.

서버는 **분석 결과를 받은 뒤** 같은 초안 버전에서 최근 24시간 내에 저장한 동일한 미반영 견적이 있으면 그 기록을 돌려준다. 이력 중복을 막는 처리이므로 로컬 CLI 실행 횟수를 줄이지는 않는다.

### AWS 비공개 워커

1. [AWS 배포 계획](../../구현계획서.md#aws-배포-계획)에 따라 `workbridge-ai` 전용 계정으로 ChatGPT 로그인을 준비하고 systemd 워커와 소켓을 구성한다. [워커](../src/integrations/ai/codex.worker.ts)가 `/opt/workbridge-codex/codex`를 실행할 수 있는지 확인한다. 웹 프로세스와 브라우저에 로그인 정보를 전달하지 않는다.
2. 운영 백엔드에 `AI_PROVIDER=codex-private`을 설정한다. 백엔드는 EC2 내부의 유닉스 소켓 `/run/workbridge-codex.sock`으로만 워커에 요청한다. 소켓 소유자는 `workbridge`, 권한은 `0600`이다. 별도 공개 포트나 프록시 경로는 필요 없다.
3. [분석 범위와 예산 반영](#분석-범위와-예산-반영) 순서대로 본인 초안에서 분석을 확인한다.

[워커 시작 코드](../src/codex-worker.ts)는 systemd가 현재 프로세스에 소켓 하나를 넘겼는지 확인한다. TCP 포트가 넘어오면 닫고 시작을 중단한다. [견적 서버](../src/integrations/ai/codex.worker.ts)는 요청 헤더 5초, 본문을 포함한 전체 요청 10초의 수신 기한을 1초마다 확인한다.

`SIGTERM` 또는 `SIGINT`를 받으면 새 연결을 막는다. 종료 전에 연결했어도 본문이 뒤늦게 도착하면 분석을 시작하지 않고 503으로 응답한다. 이미 시작한 분석은 응답을 보낼 수 있도록 기다리고 종료 신호를 받은 뒤 54초가 지나면 남은 HTTP 연결을 닫는다.

워커는 셸을 끈 `codex exec --ephemeral`로 한 번에 1건을 처리한다. 분석 제한 시간은 45초다. 기능명·기술명과 작업별 수량·단위가 같으면 최대 24시간 동안 결과를 재사용할 수 있다. 워커 기동 후 첫 요청부터 24시간에 최대 60회 실행하며 실패한 시도도 횟수에 포함한다. 캐시 사용은 횟수에서 제외한다. 한도와 캐시는 메모리에 저장되므로 워커가 재시작되면 초기화된다. 별도로 [견적 API](./api.md#5-견적-제안과-양측-서명)의 생성 요청은 사용자당 분당 5회까지 허용한다.

### 로컬 개발

`backend/.env`에서 `AI_PROVIDER=codex`, `FRONTEND_ORIGIN=http://localhost:3000`, `BETTER_AUTH_URL=http://localhost:4000`을 확인한다. 백엔드를 실행하는 OS 사용자로 `codex login`에서 ChatGPT 로그인을 마친 뒤 `codex login status`로 로그인 방식을 확인한다.

백엔드가 Windows에서 `codex.exe`, 다른 환경에서 `codex`를 PATH로 찾는다. Windows에서 npm으로 설치해 `codex.cmd`나 `codex.ps1`만 보이면 다음 명령으로 실제 실행 파일을 찾아 절대 경로를 `CODEX_BIN`에 넣는다. 경로에 공백이 있으면 큰따옴표로 감싼다.

```powershell
Get-ChildItem -LiteralPath (Join-Path (npm root -g) '@openai/codex') -Recurse -Filter codex.exe |
  Select-Object -ExpandProperty FullName
```

Express를 다시 시작하고 [로컬 상태](http://localhost:4000/api/v1/health)에서 `aiProvider`가 `codex`인지 확인한다. [비대화형 실행](https://learn.chatgpt.com/docs/non-interactive-mode)은 별도 임시 폴더에서 JSON 스키마와 표준 입력을 사용한다. 읽기 전용 모드로 실행하며 셸, 외부 앱, 플러그인, 훅, 웹 검색을 끈다. 서버 프로세스 하나당 분석 1건, 분석당 최대 90초로 제한한다.

**실제 연동 테스트**  
일반 자동 테스트는 Codex 응답을 모의 처리한다. 실제 연동을 확인할 때만 아래 명령을 실행한다. 프로젝트 밖에 일회용 테스트 DB를 만들고 실제 분석 1회가 계정의 Codex 사용량에 반영된다. 임시 의뢰인 가입, 초안 저장, 항목 합산, 수동 반영, 재적용 거부를 확인하고 생성 데이터를 정리한다.

```powershell
node backend/scripts/test-trade.mjs --codex-live
```

## 3. 토스페이먼츠 테스트 결제

로컬과 AWS에 기존 테스트 상점의 키를 설정했다. 현재는 새 키를 발급할 필요가 없다. 같은 상점의 테스트 내역은 개발자센터에 함께 표시될 수 있다. 다른 프로젝트와 기록을 분리하거나 키를 교체할 때는 다음 순서를 따른다.

1. [토스페이먼츠 개발자센터 API 키](https://developers.tosspayments.com/my/api-keys)에 로그인하고 테스트할 상점을 선택한다. 계약 전에는 개발 연동 체험 상점에서 제공되는 테스트 키를 확인한다.
2. 현재 WorkBridge가 사용하는 [결제창 연동 방식](https://docs.tosspayments.com/guides/v2/payment-window/integration)에 맞춰 **API 개별 연동 키 → 결제창(구버전)**에서 동일한 상점의 **테스트** 키 한 쌍을 선택한다.
3. 로컬에서는 `backend/.env`에 `TOSS_CLIENT_KEY`와 `TOSS_SECRET_KEY`를 함께 설정한다. 접두사는 순서대로 `test_ck_`, `test_sk_`다. [위젯 키나 라이브 키](https://docs.tosspayments.com/reference/using-api/api-keys)는 지원하지 않는다. AWS의 키는 [운영 서버 설정](#비밀값을-출력하지-않고-적용하기)에서 별도로 관리한다.
4. 로컬은 `ALLOW_MOCK_PAYMENTS=false`로 두고 백엔드를 재시작한다. 공개 테스트 키는 백엔드가 전달한다. 프런트엔드에 시크릿 키를 넣지 않는다.
5. [로컬 상태](http://localhost:4000/api/v1/health)에서 `tossEnabled`가 `true`인지 확인한다. 두 키가 같은 상점에 속하고 실제 테스트 승인이 되는지는 아래 절차로 확인한다.

### 서명한 계약에서 확인하기

1. [토스 카드 결제 하한](https://docs.tosspayments.com/guides/v2/get-started/payment-methods)에 맞춰 100원 이상으로 제안하고 양측이 같은 버전의 계약에 서명한다. 의뢰인으로 **계약 상세 → 결제하기 → 결제 요청**을 누른다. 토스 창에서 테스트 안내, 상품명과 금액을 확인한다.
2. **신용·체크카드 → 더 보기 → 해외VISA**에서 [토스가 제공하는 테스트용 해외 카드](https://docs.tosspayments.com/guides/v2/learn/foreign-payment)와 테스트 계정 이메일로 승인 흐름을 점검할 수 있다. 창을 닫고 재시도하면 유효한 주문을 재사용한다. [국내 카드 테스트](https://docs.tosspayments.com/blog/how-to-test-toss-payments)는 본인이 결제창에서 인증한다. 카드 정보와 인증번호를 채팅, 소스 코드 또는 로그에 남기지 않는다.
3. 인증을 마치면 서버가 승인 결과를 검증한다. **결제 승인**과 계약 진행 상태를 확인한다. 결과가 불확실하면 **승인 결과 다시 조회**를 누른다. 결제사 확인이 필요하다는 안내가 남아 있으면 담당자가 주문을 대조한 뒤 납품과 검수를 진행한다. 검수가 끝나면 **정산 완료**와 상호 리뷰를 확인한다. 실제 청구와 송금은 없다.

### 별도 주문으로 전액 환불 확인하기

1. 정산 전인 다른 토스 테스트 주문으로 진행한다. 의뢰인이 **결제 내역 → 전액 환불 요청**에서 사유를 입력하고 확인한다. 기존 결제 화면에 **환불 처리 중**이 표시되고 납품과 검수가 중단되는지 확인한다.
2. 다른 환불 담당자가 **정산 관리**에서 계약 번호로 주문을 찾아 금액을 확인하고 **전액 환불 처리**를 선택한다. 토스에서 전액 취소와 잔액 0원을 확인하면 결제 화면과 양측 거래 내역에 **환불 완료**가 표시된다.
3. 응답이 끊기면 같은 주문의 **환불 처리 재확인**을 사용한다. 서버가 취소 도중 중단되면 요청 시작 1분 뒤부터 재확인할 수 있다. 잔액 차이나 조회 오류로 처리가 막혔다면 정산 담당자가 **토스 재조회**에서 사유를 입력해 대조한다. [재시도 조건](./api.md#환불-처리와-재시도)에 따라 이미 취소된 주문은 결과만 복구한다.

[격리 테스트](../../README.md#검증하기)는 토스 응답을 모의 처리한다. 실제 테스트 상점의 승인·취소와 토스에서 보낸 웹훅 수신 여부는 따로 확인한다.

## 4. AWS S3 비공개 포트폴리오

**운영 사이트는 별도의 키 발급 없이 사용한다.** 프리랜서로 [내 프로필](https://workbridge.hongsik.blog/me/profile)에 접속해 **포트폴리오 → 작업 추가 → 파일**을 선택한다. 작업명과 PNG·JPEG·WebP·PDF 한 개를 골라 등록한다. 제한은 5 MiB(5,242,880바이트)이며 기본값은 비공개다.

1. 파일 등록 후 작업명을 누르면 다운로드한다. 공개로 전환하면 로그인하지 않은 방문자도 공개 프로필에서 파일을 받을 수 있다. 다시 비공개로 변경하면 새 주소 발급은 즉시 제한된다. 이미 발급한 [서명 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)은 최대 90초간 사용할 수 있다.
2. 운영 버킷은 [서울 리전의 CloudFormation 스택](https://ap-northeast-2.console.aws.amazon.com/cloudformation/home?region=ap-northeast-2#/stacks) `workbridge-portfolio`의 출력값 `Bucket`에서 찾는다. [퍼블릭 액세스 차단](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html) 4개를 모두 켜고 ACL을 끈다. 객체는 SSE-S3로 암호화한다. 브라우저 업로드는 Express를 거친다.
3. 기존 EC2 역할은 유지한다. Express 전용 [임시 역할](https://docs.aws.amazon.com/sdkref/latest/guide/feature-assume-role-credentials.html)은 `portfolio/*`에만 `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`를 허용한다. 삭제는 DB 등록이 실패했을 때 이번에 올린 파일을 정리하는 데 쓴다. 운영 서버에서는 기존 전용 프로필과 버킷 이름을 확인하고 DB 백업용 역할과 분리한다.
4. 로컬 개발에서는 `S3_BUCKET`을 비워 `backend/.local/uploads`를 사용한다. 별도로 개발용 S3가 필요하면 개발 버킷과 권한을 준비한 뒤 `backend/.env`에 `AWS_REGION`, `AWS_PROFILE`, `S3_BUCKET`을 지정한다. 개발 버킷도 같은 경로·권한·비공개 설정을 따른다.

## 비밀값을 출력하지 않고 적용하기

**로컬 개발** · [서버 환경변수 예시](../.env.example)에서 변수 이름을 확인한다. 백엔드를 다시 시작하면 [환경변수 검사](../src/config/env.ts)를 거쳐 [기능별 활성화 조건](../src/config/features.ts)을 적용한다. 비밀값은 저장소, 로그, 화면이나 `NEXT_PUBLIC_` 환경변수에 남기지 않는다.

**AWS 운영** · 로컬 설정을 바꿔도 EC2에 자동으로 반영되지 않는다. 운영 변경 요청이 있을 때만 [AWS 업데이트와 복구 순서](../../구현계획서.md#aws-업데이트와-복구-순서)에 따라 EC2에 설치된 WorkBridge 서비스의 설정과 실행 권한을 확인한다. 로컬 환경 파일과 인증 키는 배포 파일에서 제외한다.

**연동 확인** · [로컬 상태](http://localhost:4000/api/v1/health)와 [운영 상태](https://workbridge.hongsik.blog/api/v1/health)에서 `googleEnabled`, `aiProvider`, `tossEnabled`, `s3Enabled`를 확인한다. 이 값은 서버가 읽은 설정을 나타낸다. 실제 연결은 변경한 서비스에 맞춰 Google 로그인, 초안 단가 분석, 토스 테스트 승인, 비공개 파일 업로드와 다운로드로 확인한다.
