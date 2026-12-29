/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 내 작업 목록에 새 작업을 추가하고 각 작업의 공개 범위를 바꿀 수 있게 한다.
 */

import { Globe2, LockKeyhole, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { useAddPortfolio, useChangeVisibility } from '../hooks/useProfileActions';
import type { PortfolioItem } from '../profile.types';
import { PortfolioForm } from './PortfolioForm';
import { PortfolioLink } from './PortfolioLink';

/** 등록을 마치면 입력란을 닫는다. 공개 설정을 바꾸는 동안에는 중복 요청을 막기 위해 전환 버튼을 잠근다. */
export function PortfolioManager({ portfolio }: { portfolio: PortfolioItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const add = useAddPortfolio();
  const visibility = useChangeVisibility();

  return (
    <section className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">
          포트폴리오 <span className="text-primary">{portfolio.length}</span>
        </h2>
        <Button
          type="button"
          variant="outline"
          disabled={add.isPending}
          onClick={() => {
            add.reset();
            setExpanded(!expanded);
          }}
          aria-expanded={expanded}
        >
          {expanded ? (
            <>
              <X aria-hidden /> 닫기
            </>
          ) : (
            <>
              <Plus aria-hidden /> 작업 추가
            </>
          )}
        </Button>
      </div>
      {expanded && <PortfolioForm add={add} onSaved={() => setExpanded(false)} />}
      {portfolio.length === 0 && !expanded && (
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
          대표 작업을 링크나 파일로 등록해 보세요. 공개할 작업은 직접 선택할 수 있습니다.
        </p>
      )}
      <ul className="mt-4 divide-y">
        {portfolio.map((work) => (
          <li key={work.id} className="flex items-center justify-between gap-3 py-4 last:pb-0">
            <PortfolioLink work={work} />
            <Button
              variant={work.isPublic ? 'secondary' : 'outline'}
              size="sm"
              type="button"
              disabled={visibility.isPending}
              aria-pressed={work.isPublic}
              aria-label={`${work.title} 공개 설정`}
              onClick={() => visibility.mutate({ id: work.id, isPublic: !work.isPublic })}
            >
              {work.isPublic ? (
                <>
                  <Globe2 aria-hidden /> 공개
                </>
              ) : (
                <>
                  <LockKeyhole aria-hidden /> 비공개
                </>
              )}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
