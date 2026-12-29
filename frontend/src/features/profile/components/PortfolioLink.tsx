/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 공개 프로필과 내 작업 목록에서 같은 방식으로 포트폴리오를 열 수 있게 한다.
 */

import { Download, ExternalLink, FileText, Link2 } from 'lucide-react';

import { API_ORIGIN } from '@/lib/api';

import type { PortfolioItem } from '../profile.types';

const fileLabels: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};

/** 주소가 있으면 외부 작업으로 연결한다. 첨부 파일은 작업 ID를 넣은 다운로드 경로로 연결하고 파일 형식을 표시한다. */
export function PortfolioLink({ work }: { work: PortfolioItem }) {
  const Icon = work.url ? Link2 : FileText;
  const Action = work.url ? ExternalLink : Download;
  const fileType = fileLabels[work.contentType ?? ''];
  const label = work.url ? '링크 열기' : '파일 다운로드';
  // 첨부 파일은 저장소 주소를 직접 열지 않고 서버에 작업 ID를 보낸다. 서버에서 공개 여부와 열람 권한을 확인할 수 있다.
  const href = work.url || `${API_ORIGIN}/api/v1/portfolio/${encodeURIComponent(work.id)}/file`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl text-slate-800 hover:text-primary"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-primary">
        <Icon size={19} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold group-hover:underline">{work.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {!work.url && fileType && <span>{fileType}</span>}
          {label} <Action aria-hidden size={13} />
        </span>
      </span>
    </a>
  );
}
