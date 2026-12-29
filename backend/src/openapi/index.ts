/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 서비스 상태와 각 기능의 경로를 등록한 뒤 서버 문서 화면과 JSON 내보내기가 공유할 명세를 만든다.
 */

import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';

import { healthSchema } from '../config/features.js';
import { registerAuth, registerProfile } from './account.js';
import { registerChat } from './chat.js';
import { registerCommerce } from './commerce.js';
import { registerInvitations } from './invitations.js';
import { registerLedger } from './ledger.js';
import { registerMarket } from './market.js';
import { registerMetrics } from './metrics.js';
import { registerModeration } from './moderation.js';
import { registerPractice } from './practice.js';
import { endpoint, registry } from './registry.js';

endpoint({
  method: 'get',
  tag: '서비스 상태',
  path: '/health',
  summary: 'DB 연결과 로그인·견적·업로드·테스트 결제 설정 확인',
  public: true,
  result: healthSchema,
});
// 각 기능이 같은 registry에 요청과 응답의 모양을 기록한다. 이 호출로 실제 API 요청이 발생하지는 않는다.
registerAuth();
registerModeration();
registerProfile();
registerMarket();
registerMetrics();
registerCommerce();
registerChat();
registerLedger();
registerInvitations();
registerPractice();

// 모든 경로가 모인 뒤 문서를 만든다. 프런트엔드에서 사용하는 API 타입도 이 문서를 바탕으로 생성한다.
export const openapiDocument = new OpenApiGeneratorV31(registry.definitions).generateDocument({
  openapi: '3.1.0',
  info: {
    title: 'WorkBridge API',
    version: '1.0.0',
    description:
      'Better Auth 세션 쿠키를 사용합니다. 결제와 정산은 테스트 전용입니다. 실시간 알림은 backend/docs/api.md의 Socket.IO 명세를 참조하세요.',
  },
  servers: [{ url: '/', description: '현재 API 호스트' }],
});
