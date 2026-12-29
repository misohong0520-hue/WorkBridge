/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 설명에서 기능과 기술을 찾아 정해진 이름과 단위로 바꾼다. 비공개 실행기도 이 규칙으로 입력을 검증한다.
 */

import { z } from 'zod';

const MAX_FEATURES = 16;
const MAX_SKILLS = 8;

// 매칭한 원문 대신 이 표의 키만 반환한다. 표 순서로 중복을 제거해 같은 범위는 캐시를 공유한다.
const featureRules = {
  로그인: /로그인|\b(?:login|sign[ -]?in|oauth)\b/i,
  회원가입: /회원\s*가입|\bsign[ -]?up\b/i,
  '본인 인증': /(?:이메일|휴대폰|전화번호|본인)\s*인증/,
  '계정 관리': /계정\s*관리|마이\s*페이지|프로필|비밀번호\s*(?:변경|찾기|재설정)/,
  '권한 관리': /권한\s*(?:관리|설정|구분)|역할별\s*접근/,
  예약: /예약|예매|\b(?:booking|reservation)\b/i,
  취소: /취소|\bcancel(?:lation)?\b/i,
  '예약 중복 방지': /중복\s*(?:예약|예매)|예약\s*중복|중복\s*없는\s*예약/,
  '일정 관리': /빈\s*시간|가능\s*시간|일정\s*(?:관리|변경|조회)|캘린더|달력/,
  검색: /검색(?!\s*광고)|\bsearch\b/i,
  필터: /필터|조건별\s*조회|\bfilter\b/i,
  '목록 조회': /목록|리스트\s*(?:화면|조회)/,
  '상세 화면': /상세\s*(?:보기|정보|페이지|화면|조회)/,
  '상품 관리': /상품\s*(?:등록|관리|수정)|재고\s*관리/,
  장바구니: /장바구니|\bcart\b/i,
  주문: /주문|\bcheckout\b/i,
  결제: /결제|\b(?:payment|pg)\b/i,
  환불: /환불|\brefund\b/i,
  배송: /배송|송장\s*조회/,
  정산: /정산/,
  구독: /구독\s*(?:관리|결제|신청)|정기\s*결제/,
  관리자: /관리자|어드민|백오피스|\badmin\b/i,
  대시보드: /대시보드|통계\s*(?:화면|조회)|시각화|\bdashboard\b/i,
  알림: /알림|푸시\s*발송|\bnotifications?\b/i,
  채팅: /채팅|메신저|실시간\s*(?:대화|메시지)|\bchat\b/i,
  게시판: /게시판|게시글|게시물|커뮤니티\s*(?:구축|개발)/,
  댓글: /댓글|답글/,
  '리뷰 작성': /리뷰|후기|별점/,
  북마크: /북마크|즐겨찾기|찜\s*하기/,
  '파일 관리': /업로드|다운로드|파일\s*(?:첨부|보관|관리)|첨부\s*파일/,
  '지도 연동': /지도\s*(?:연동|검색|표시)|위치\s*기반|길\s*찾기/,
  '전자 계약': /전자\s*(?:계약|서명)|계약서\s*생성/,
  매칭: /매칭/,
  '인공지능 연동': /인공\s*지능|챗봇|\b(?:ai|llm|chatgpt)\b/i,
  '데이터 분석': /데이터\s*(?:분석|처리|수집)|성과\s*(?:지표|분석)|이탈률\s*분석/,
  '외부 서비스 연동': /\bwebhook\b|외부\s*연동|\bapi\s*연동/i,
  '서버 기능 개발': /\bapi\b(?!\s*(?:명세|연동))|(?:서버|백엔드)\s*(?:구축|개발|설계)/i,
  '데이터베이스 설계': /(?:데이터베이스|\bdb\b)\s*(?:구축|설계)|데이터\s*모델링/i,
  '반응형 화면': /반응형|모바일\s*최적화/,
  '랜딩 페이지': /랜딩\s*페이지|\blanding page\b/i,
  '홈페이지 제작': /홈페이지|웹\s*사이트|웹\s*페이지|웹\s*개발|사이트\s*구축/,
  '쇼핑몰 구축': /쇼핑몰|자사몰|이커머스/,
  '모바일 앱 개발': /앱\s*(?:개발|제작|구축)|모바일\s*애플리케이션/,
  '배포 환경 구축': /배포\s*(?:자동화|설정|환경)|인프라\s*구축|\bci\/cd\b/i,
  유지보수: /유지\s*보수|오류\s*수정|버그\s*수정|성능\s*개선/,
  '서비스 기획': /서비스\s*기획|정보\s*구조|정책\s*정리|요구사항\s*정의/,
  '사용자 조사': /리서치|사용자\s*조사|인터뷰|설문\s*조사/,
  '화면 설계': /와이어프레임|화면\s*설계|프로토타입/,
  '화면 디자인': /(?:앱|웹|화면)\s*디자인|디자인\s*시스템|\b(?:ui|ux)\b/i,
  '브랜드 디자인': /브랜딩|로고|아이콘|컬러\s*가이드/,
  '인쇄물 디자인': /패키지\s*디자인|인쇄\s*감리|포스터|브로슈어|명함/,
  '콘텐츠 기획': /콘텐츠\s*(?:기획|제작)|카드\s*뉴스/,
  '마케팅 운영': /캠페인|광고|마케팅|\bsns\s*운영/i,
  '영상 제작': /영상\s*(?:제작|편집)|브랜드\s*필름|모션\s*그래픽|쇼츠|릴스/,
  촬영: /촬영/,
  '사진 보정': /사진\s*(?:편집|보정)|리터칭/,
  번역: /번역|현지화|용어집/,
  '문서 작성': /문서\s*(?:제작|작성)|매뉴얼|지침서|글쓰기|원고|카피라이팅/,
};

const skillRules = {
  React: /\breact(?:\.?js)?\b(?!\s*native)|리액트(?!\s*네이티브)/i,
  'Next.js': /\bnext\.?js\b|넥스트\s*제이에스/i,
  TypeScript: /\b(?:typescript|ts)\b|타입스크립트/i,
  JavaScript: /\bjavascript\b|자바스크립트/i,
  'Vue.js': /\bvue(?:\.?js)?\b|뷰제이에스/i,
  'Node.js': /\bnode\.?js\b|노드\s*제이에스/i,
  Express: /\bexpress(?:\.?js)?\b/i,
  NestJS: /\bnest\.?js\b/i,
  Java: /\bjava\b|자바(?!스크립트)/i,
  'Spring Boot': /\bspring\s*boot\b|스프링\s*부트/i,
  Python: /\bpython\b|파이썬/i,
  Django: /\bdjango\b|장고/i,
  FastAPI: /\bfastapi\b/i,
  PostgreSQL: /\bpostgres(?:ql)?\b/i,
  MySQL: /\bmysql\b/i,
  MongoDB: /\bmongodb\b/i,
  Redis: /\bredis\b/i,
  Prisma: /\bprisma\b/i,
  AWS: /\baws\b/i,
  Docker: /\bdocker\b|도커/i,
  Firebase: /\bfirebase\b/i,
  Flutter: /\bflutter\b|플러터/i,
  'React Native': /\breact\s*native\b|리액트\s*네이티브/i,
  Swift: /\bswift\b/i,
  Kotlin: /\bkotlin\b|코틀린/i,
  'Chart.js': /\bchart\.?js\b/i,
  Figma: /\bfigma\b|피그마/i,
  Illustrator: /\billustrator\b|일러스트레이터/i,
  Photoshop: /\bphotoshop\b|포토샵/i,
  'Premiere Pro': /\bpremiere\s*pro\b|프리미어\s*프로/i,
  'After Effects': /\bafter\s*effects\b|애프터\s*이펙트/i,
  Notion: /\bnotion\b|노션/i,
  Instagram: /\binstagram\b|인스타그램/i,
  'Google Ads': /\bgoogle\s*ads\b|구글\s*광고/i,
  'Google Analytics': /\b(?:ga4|google\s*analytics)\b/i,
};

/** 중복을 제거한 개수와 원래 개수를 비교해 같은 항목이 두 번 청구 대상으로 들어오는 것을 막는다. */
function isUnique(labels: string[]) {
  return new Set(labels).size === labels.length;
}

export const workItem = z.strictObject({
  name: z.enum(Object.keys(featureRules)),
  quantity: z.int().min(1).max(1000),
  unit: z.enum(['건', '지점', '화면', '페이지', '개', '종', '시간', '일']),
});
// 한 작업은 한 행으로 표현하고 반복 횟수는 수량으로 구분한다.
export const workItems = z
  .array(workItem)
  .min(1)
  .max(MAX_FEATURES)
  .refine((items) => isUnique(items.map((i) => i.name)));
export type WorkItems = z.infer<typeof workItems>;

// 허용한 키와 이름만 받고 작업 상세가 있다면 기능 목록과 빠짐없이 대응하는지 검사한다.
export const scopeSchema = z
  .strictObject({
    features: z
      .array(z.enum(Object.keys(featureRules)))
      .min(1)
      .max(MAX_FEATURES)
      .refine(isUnique),
    skills: z
      .array(z.enum(Object.keys(skillRules)))
      .max(MAX_SKILLS)
      .refine(isUnique),
    work: workItems.optional(),
  })
  .refine(
    (s) =>
      !s.work ||
      (s.work.length === s.features.length && s.work.every((i) => s.features.includes(i.name))),
  );

/** 입력 텍스트 중 하나라도 규칙에 맞으면 해당 이름을 모아 허용한 개수까지만 반환한다. */
function matchLabels(rules: Record<string, RegExp>, inputs: string[], limit: number) {
  return Object.entries(rules)
    .filter(([, pattern]) => inputs.some((text) => pattern.test(text)))
    .slice(0, limit)
    .map(([label]) => label);
}

/** 기능 이름 바로 뒤에 제외나 불필요 표현이 이어지면 견적 대상에서 뺀다. */
function isExcluded(name: string, text: string) {
  const match = featureRules[name as keyof typeof featureRules].exec(text);
  // 첫 일치 지점 바로 뒤만 읽는다. 예를 들어 ‘결제 필요, 검색 제외’에서 ‘제외’가 앞쪽 결제까지 취소하지 않게 한다.
  return Boolean(
    match &&
    /^(?:[은는을를이가]?\s*)(?:기능\s*)?(?:제외|불필요|필요\s*(?:없|하지\s*않)|미포함|없이)/.test(
      text.slice(match.index + match[0].length),
    ),
  );
}

/** 기능명 뒤에 적힌 수량과 단위를 읽어 편집 가능한 초안을 만든다. 별도 표시가 없으면 1건을 제안한다. */
export function suggestWork(draft: Parameters<typeof extractScope>[0]): WorkItems {
  const text = searchableText(draft.description);
  return extractScope(draft).features.map((name) => {
    const m = featureRules[name as keyof typeof featureRules].exec(text);
    const suffix = m ? text.slice(m.index + m[0].length) : '';
    // ‘예약 2개 지점’에서 숫자 2와 단위 ‘지점’을 각각 꺼낸다. 뒤에 나오는 다른 기능의 수량은 가져오지 않는다.
    const quantity =
      /^[은는을를이가]?\s*([1-9]\d{0,2}|1000)\s*(?:개\s*)?(지점|화면|페이지|종|건|개|시간|일)/.exec(
        suffix,
      );
    return workItem.parse({ name, quantity: Number(quantity?.[1] ?? 1), unit: quantity?.[2] ?? '건' });
  });
}

/** 이메일이나 URL의 일부를 기능명으로 오인하지 않도록 해당 단어를 검색 대상에서 제거한다. */
function searchableText(text: string) {
  // 전각 숫자 ‘２’를 ‘2’로 맞추는 등 같은 뜻의 문자 표현을 통일한 뒤 단어별로 검사한다.
  return text
    .normalize('NFKC')
    .split(/\s+/)
    .filter((word) => !word.includes('@') && !/(?:https?:\/\/|www\.)/i.test(word))
    .join(' ');
}

/** 프로젝트와 기술 목록에서 규칙에 맞는 이름만 추린다. 원문을 보내지 않고도 실행기가 요청 범위를 알 수 있다. */
export function extractScope(draft: {
  title?: string;
  category?: string;
  description: string;
  skills: string[];
}) {
  // 분야만으로 작업을 추정하지 않는다. 구체적인 기능이 없으면 호출자가 분석 전에 중단한다.
  const project = [draft.title ?? '', draft.description].map(searchableText);
  const stack = draft.skills.map(searchableText);
  return {
    // 기능 후보는 제목과 설명에서 찾고, 제외할 기능은 설명에서 확인한다. 기술 후보는 사용자가 따로 입력한 목록까지 살핀다.
    features: matchLabels(featureRules, project, MAX_FEATURES).filter(
      (name) => !isExcluded(name, project[1]),
    ),
    skills: matchLabels(skillRules, [...project, ...stack], MAX_SKILLS),
  };
}
