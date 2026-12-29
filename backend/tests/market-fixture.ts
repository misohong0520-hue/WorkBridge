/*
 * backend/tests는 일회용 DB에서 서버와 브라우저의 거래 과정을 검사한다.
 * 이 파일은 두 회원이 함께 진행할 거래와 한 회원이 혼자 진행할 거래의 시작 조건을 준비한다.
 */

import { hashPassword } from 'better-auth/crypto';

import { fixtures } from './test-owner.js';

// 예시 거래는 공고와 회원의 번호를 함께 검사한다. 01번은 선정 후 모집이 끝나므로 개인 거래에는 02번을 쓴다.
export const marketIds = {
  client: 'wb-market-client-01',
  freelancer: 'wb-market-freelancer-01',
  project: 'wb-market-project-01',
  practiceProject: 'wb-market-project-02',
  practiceFreelancer: 'wb-market-freelancer-02',
};

/** 검사 중 로그인할 두 회원만 일회용 비밀번호를 받아 Better Auth가 확인할 수 있는 형태로 저장한다. */
async function loginAccount(id: string, password: string) {
  return {
    id,
    email: id + '@workbridge.test',
    emailVerified: true,
    accounts: {
      create: { id, accountId: id, providerId: 'credential', password: await hashPassword(password) },
    },
  };
}

/** 두 분야를 필터로 구분할 수 있도록 같은 의뢰인에게 모집 중인 공고 두 건을 연결한다. */
function openProjects() {
  const terms = {
    status: 'OPEN' as const,
    deadline: new Date(Date.now() + 86_400_000),
    budget: 3_000_000,
    duration: 24,
  };
  return [
    {
      ...terms,
      id: marketIds.project,
      title: '강의실 예약 목록 개발',
      description: '날짜별 강의실 예약을 조회하는 화면을 구현해 주세요.',
      category: '개발',
      skills: ['React'],
    },
    {
      ...terms,
      id: marketIds.practiceProject,
      title: '수강 신청 화면 디자인',
      description: '휴대폰에서 볼 수 있는 신청 화면을 설계해 주세요.',
      category: '디자인',
      skills: ['Figma'],
    },
  ];
}

/** 마켓 검사에서만 회원과 공고를 넣는다. 임시 DB 검증이나 고유 번호 등록에 실패하면 기존 행을 변경하지 않는다. */
export async function prepareMarketFixture(password: string) {
  if (process.env.WORKBRIDGE_MARKET_API !== '1' && process.env.WORKBRIDGE_MARKET_UI !== '1')
    throw Error('마켓 테스트 실행기 전용입니다.');

  // fixtures가 실행기가 만든 임시 DB인지 확인한다. 세 회원은 모두 생성에 성공했을 때만 함께 저장한다.
  await fixtures(async (db) => {
    const client = await loginAccount(marketIds.client, password);
    const freelancer = await loginAccount(marketIds.freelancer, password);
    const profile = { role: 'FREELANCER' as const, yearsExperience: 2, hourlyRate: 50_000 };
    await db.$transaction([
      db.user.create({
        data: {
          ...client,
          name: '김하늘',
          profile: {
            create: { role: 'CLIENT', bio: '강의 기획', industry: '교육', companyName: '봄 학원' },
          },
          projects: { create: openProjects() },
        },
      }),
      db.user.create({
        data: {
          ...freelancer,
          name: '한봄',
          profile: {
            create: {
              ...profile,
              bio: '예약 서비스 개발',
              category: '개발',
              skills: ['React', 'PostgreSQL'],
              // 공개 작업 화면은 프로필과 연결된 작업의 번호와 주소가 모두 일치해야 열린다.
              portfolio: {
                create: {
                  id: 'wb-market-sample-01',
                  title: '예약 대기 명단',
                  url: '/samples/01',
                  isPublic: true,
                },
              },
            },
          },
        },
      }),
      db.user.create({
        data: {
          id: marketIds.practiceFreelancer,
          email: marketIds.practiceFreelancer + '@workbridge.test',
          name: '이여름',
          profile: { create: { ...profile, bio: '화면 설계', category: '디자인', skills: ['Figma'] } },
        },
      }),
    ]);
  });
}
