/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 예시 작업 상세 주소와 실제 공개 프로필의 포트폴리오를 대조해 연결된 작업만 표시한다.
 */

import { ArrowLeft, FileText } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { portfolioSamples } from '@/features/profile/portfolioSamples';
import { getFreelancer } from '@/features/profile/profile.api';
import { ApiError } from '@/lib/api';

export const metadata = { title: '포트폴리오', robots: { index: false } };

/** 두 자리 번호와 공개 항목을 확인한다. 해당 인물이나 작업을 찾을 수 없으면 상세 내용을 표시하지 않는다. */
export default async function PortfolioExample({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  if (!/^\d{2}$/.test(number) || !portfolioSamples[number]) notFound();
  // 주소의 두 자리 번호로 공개 프로필을 다시 조회한다. 화면용 샘플 데이터가 있어도 현재 공개 목록에서 빠진 작업은 보여 주지 않는다.
  const id = 'wb-market-freelancer-' + number;
  const person = await getFreelancer(id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  // URL만 같거나 ID만 같은 항목을 잘못 표시하지 않도록 두 값이 모두 같은지 본다.
  const work = person.profile.portfolio.find(
    (item) => item.id === 'wb-market-sample-' + number && item.url === '/samples/' + number,
  );
  if (!work) notFound();
  return (
    <main className="wrap py-9 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <Link
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-primary"
          href={'/freelancers/' + id}
        >
          <ArrowLeft aria-hidden size={16} />
          {person.name}님의 프로필
        </Link>
        <article className="panel mt-5 overflow-hidden">
          <header className="border-b bg-slate-50 p-6 sm:p-9">
            <div className="flex items-center gap-3 text-sm font-semibold text-slate-600">
              <FileText aria-hidden size={18} />
              {person.profile.category} 포트폴리오
            </div>
            <h1 className="mt-4 text-2xl font-bold break-keep sm:text-3xl">{work.title}</h1>
          </header>
          <section
            aria-label="작업 내용"
            className="space-y-5 p-6 leading-8 break-keep text-slate-700 sm:p-9"
          >
            {portfolioSamples[number].map((line, index) => (
              <p key={index} className={index === 0 ? 'font-semibold text-slate-900' : undefined}>
                {line}
              </p>
            ))}
          </section>
        </article>
      </div>
    </main>
  );
}
