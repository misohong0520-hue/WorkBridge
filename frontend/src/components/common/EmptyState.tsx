/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 조회에 성공했지만 보여줄 항목이 없을 때의 공통 안내 영역이다.
 */

import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

type EmptyStateProps = { title: string; description?: string; action?: ReactNode };

/** 제목을 기본으로 보여주고 설명이나 다음 행동을 위한 버튼이 전달되면 함께 배치한다. */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="panel flex flex-col items-center gap-3 px-5 py-14 text-center">
      <Inbox aria-hidden size={32} className="mb-1 text-slate-400" />
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {description && <p className="text-sm break-keep text-slate-600">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
