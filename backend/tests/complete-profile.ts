/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 통합 검사에서 가입 직후 공통으로 필요한 프로필 저장 절차를 제공한다.
 */

import type request from 'supertest';

/** 로그인한 세션에 활동별 필수 정보를 저장하고 프리랜서이면 포트폴리오까지 추가한 뒤 프로필 응답을 반환한다. */
export async function prepareProfile(
  agent: ReturnType<typeof request.agent>,
  role: 'CLIENT' | 'FREELANCER',
) {
  const input =
    role === 'CLIENT'
      ? { role, bio: '테스트', companyName: '개인', industry: '교육' }
      : {
          role,
          bio: '테스트',
          category: '개발',
          skills: ['React'],
          yearsExperience: 1,
          hourlyRate: 50000,
        };
  const saved = await agent.post('/api/v1/me/profile').send(input);
  // 프로필 저장과 작업물 등록은 서로 다른 요청이다. 지원에 필요한 작업물은 같은 로그인 세션으로 추가한다.
  if (role === 'FREELANCER')
    await agent
      .post('/api/v1/me/portfolio')
      .send({ title: '테스트', url: 'https://example.com/portfolio' })
      .expect(201);
  return saved;
}
