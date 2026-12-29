/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 이용 가이드에서 일을 맡기는 과정과 지원해서 일하는 과정을 나란히 설명한다.
 */

import { ArrowRight, BriefcaseBusiness, CodeXml } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';

export const metadata = { title: '이용 가이드' };
// 두 활동의 단계와 이동할 주소를 묶어 두면 같은 화면 구성으로 각기 다른 안내를 표시할 수 있다.
const flows = [
  {
    title: '일을 맡길 때',
    icon: BriefcaseBusiness,
    action: '프로젝트 등록',
    href: '/projects/new',
    steps: [
      [
        '프로젝트 초안 작성',
        '필요한 작업, 예산과 기간을 적으세요. 초안을 저장한 뒤 단가 분석 결과를 보고 예산에 반영할 수 있습니다.',
      ],
      [
        '모집과 선정',
        '공고를 게시해 지원서를 받거나, 프리랜서 프로필에서 모집 중인 공고를 골라 직접 의뢰하세요. 한 명이 선정되면 모집이 종료됩니다.',
      ],
      [
        '계약과 검수',
        '계약 조건을 정하고 양측이 서명하면 결제할 수 있습니다. 전달받은 결과물을 확인한 후 검수를 완료하고 리뷰를 남기세요.',
      ],
    ],
  },
  {
    title: '일을 맡아 진행할 때',
    icon: CodeXml,
    action: '프로젝트 찾기',
    href: '/projects',
    steps: [
      [
        '프로필 설정',
        '경력과 사용 기술을 등록하고 포트폴리오마다 공개 여부를 선택하세요. 등록한 기술을 바탕으로 프로젝트를 추천해 드립니다.',
      ],
      [
        '지원과 협의',
        '관심 프로젝트를 저장하고 제안 금액과 기간을 적어 지원하세요. 선정 알림을 받으면 계약 관리에서 세부 조건을 협의합니다.',
      ],
      [
        '납품과 평가',
        '양측 서명과 결제 승인을 확인한 뒤 작업을 시작하세요. 납품 후 의뢰인이 검수를 마치면 정산 내역을 확인하고 후기를 남길 수 있습니다.',
      ],
    ],
  },
];

/** 활동별 안내 자료를 순서 목록으로 만들고 각 흐름에 맞는 첫 화면으로 이동할 링크를 붙인다. */
// 바깥 map은 활동별 안내를 하나씩 만들고, 안쪽 map은 선택한 활동의 단계들을 차례대로 그린다.
export default function Guide() {
  return (
    <main className="wrap pt-12">
      <h1 className="mb-3 text-3xl font-extrabold">워크브릿지 이용 가이드</h1>
      <p className="mb-8 text-slate-600">
        누구나 한 계정으로 프로젝트를 의뢰하고 다른 사람의 프로젝트에 지원할 수 있어요. 필요한 정보는{' '}
        <Link href="/me/profile" className="font-semibold text-primary underline">
          내 프로필
        </Link>
        에서 작성하세요.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        {flows.map(({ title, icon: Icon, steps, action, href }) => (
          <section key={title} className="panel flex flex-col p-6 sm:p-9">
            <h2 className="flex items-center gap-3 text-2xl font-bold">
              <Icon className="text-primary" />
              {title}
            </h2>
            <ol className="my-7 grid gap-6">
              {steps.map(([label, description], i) => (
                <li key={label} className="flex items-start gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-blue-50 text-sm font-bold text-primary">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="mb-1 text-lg font-semibold">{label}</h3>
                    <p className="text-[15px] leading-7 text-slate-600">{description}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Button asChild variant="secondary" className="mt-auto">
              <Link href={href}>
                {action}
                <ArrowRight />
              </Link>
            </Button>
          </section>
        ))}
      </div>
      <p className="mt-6 rounded-xl bg-blue-50 p-5 text-sm leading-6 text-blue-900">
        프로젝트 설명에 개인정보나 기밀 자료를 포함하지 마세요.
      </p>
    </main>
  );
}
