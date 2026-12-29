/*
 * features/direct-invitations는 회원 간 직접 의뢰와 답변을 보여 준다.
 * 발송 전 공고를 고를 때와 받은 의뢰에 답할 때 같은 단위와 한국 시각으로 조건을 표시한다.
 */
import { formatCurrency } from '@/features/projects/manage/project.format';
import type { components } from '@/generated/api';

type Terms = NonNullable<components['schemas']['Invitation']['terms']>;
const deadlineFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'long',
  timeStyle: 'medium',
  timeZone: 'Asia/Seoul',
});

/** 화면에서 확인한 버전의 예산, 작업 기간, 모집 마감 시각을 표시한다. */
export function InvitationTerms({ terms, version }: { terms: Terms; version: number }) {
  return (
    <div className="text-sm leading-6 wrap-anywhere">
      <p className="font-semibold">
        예산 {formatCurrency(terms.budget)} · 작업 기간 {terms.duration}일
      </p>
      <p className="text-slate-600">
        모집 마감{' '}
        <time dateTime={terms.deadline}>{deadlineFormat.format(new Date(terms.deadline))}</time> (한국
        시간)
      </p>
      <p className="text-xs text-slate-500">공고 버전 {version}</p>
    </div>
  );
}
