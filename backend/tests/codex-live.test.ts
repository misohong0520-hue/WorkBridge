/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 별도로 실행하는 Codex 연동 검사다. 일회용 DB에서 초안 작성자의 권한으로 산출한 단가와 적용된 예산을 대조한다.
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { parse } from 'dotenv';
import request from 'supertest';
import { expect, it, vi } from 'vitest';

import { estimateOutput } from '../src/integrations/ai/estimate.schema.js';
import { prepareProfile } from './complete-profile.js';
import { tradeDatabaseUrl } from './trade-database.js';

// 실제 ChatGPT 사용량이 차감되므로 일반 테스트와 별도로 명시적으로 실행한다.
it.runIf(process.env.WORKBRIDGE_CODEX_LIVE === '1')(
  'Codex로 내 초안을 분석하고 한 번만 예산에 반영한다',
  async () => {
    const databaseUrl = tradeDatabaseUrl('app');
    const codexBin =
      process.env.CODEX_BIN ?? parse(readFileSync(new URL('../.env', import.meta.url))).CODEX_BIN;
    const origin = 'http://localhost:3000';
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', origin);
    // 로컬 CLI를 쓸 수 있도록 앱에는 개발 모드를 지정한다. DB 주소는 앞에서 확인한 일회용 테스트 DB를 그대로 쓴다.
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AI_PROVIDER', 'codex');
    vi.stubEnv('CODEX_BIN', codexBin);
    const { app } = await import('../src/app.js');
    const { prisma, withActor } = await import('../src/lib/prisma.js');
    const client = request.agent(app).set('Origin', origin);
    const email = randomUUID() + '@example.com';
    try {
      const health = await client.get('/api/v1/health').expect(200);
      expect(health.body).toMatchObject({ aiEnabled: true, aiProvider: 'codex' });
      const signup = await client
        .post('/api/auth/sign-up/email')
        .send({ email, password: randomUUID(), name: '견적 테스트' })
        .expect(200);
      const profile = await prepareProfile(client, 'CLIENT');
      expect(profile.status).toBe(201);
      const draft = await client
        .post('/api/v1/projects')
        .send({
          title: '회의실 예약 웹 개발',
          category: '개발',
          budget: 100_000,
          duration: 15,
          deadline: new Date(Date.now() + 86400000).toISOString(),
          skills: ['Next.js', 'PostgreSQL'],
          description:
            '이메일 로그인과 회의실 목록, 날짜별 빈 시간 조회, 중복 없는 예약 및 취소를 구현해 주세요.',
        })
        .expect(201);
      const path = '/api/v1/projects/' + draft.body.id;
      const { version } = draft.body;
      const start = Date.now();
      const analysis = await client.post(path + '/estimates').send({ version });
      expect(analysis.status, analysis.body.code).toBe(201);
      const { items } = estimateOutput.parse(analysis.body);
      // 서버의 합계가 맞는지 확인하기 위해 응답의 각 수량과 단가를 다시 곱해 합산한다.
      const total = items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
      expect(analysis.body).toMatchObject({ source: 'CODEX', total, projectVersion: version });
      console.log({ source: 'CODEX', lines: items.length, total, durationMs: Date.now() - start });
      /** 비공개 초안을 읽을 수 있도록 작성자 ID를 전달해 분석 직후와 적용 후의 예산과 버전을 비교한다. */
      const current = () =>
        withActor(signup.body.user.id, (tx) =>
          tx.project.findUniqueOrThrow({ where: { id: draft.body.id } }),
        );
      expect(await current()).toMatchObject({ budget: 100_000, version });
      const apply = '/api/v1/estimates/' + analysis.body.id + '/apply';
      await client.post(apply).expect(200);
      expect(await current()).toMatchObject({ budget: total, version: version + 1 });
      // 예산 반영으로 초안 버전이 올라갔다. 이전 버전의 견적을 다시 적용하면 충돌(409)로 거절되어야 한다.
      await client.post(apply).expect(409);
    } finally {
      // 앱 계정에는 공고 삭제 권한이 없다. 연결을 닫으면 test-trade.mjs가 일회용 DB 전체를 정리한다.
      await prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  },
  120_000,
);
