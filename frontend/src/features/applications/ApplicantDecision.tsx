/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 검토 중인 지원자와 채팅을 연결한다. 수락·거절은 별도로 확인받고 수락 시 계약 화면을 연다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { InquiryButton } from '@/features/chat/InquiryButton';
import { refreshProjects } from '@/features/projects/manage/useProject';
import type { Application } from '@/features/projects/project.types';

import { acceptApplication, rejectApplication } from './application.api';

type Decision = 'accept' | 'reject';

/** 선택한 결정에 맞춰 확인 창을 연다. 거절할 때만 선택 사항인 사유를 입력받는다. */
export function ApplicantDecision({ application }: { application: Application }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [choice, setChoice] = useState<Decision | null>(null);
  const [reason, setReason] = useState('');
  const accepting = choice === 'accept';
  const targetName = application.freelancer.name;
  // useMutation은 서버에 변경을 요청할 때 쓴다. 버튼으로 결정을 고르는 단계와 확인 창에서 mutate를 호출하는 단계를 분리한다.
  const { mutate, isPending } = useMutation({
    // 수락 응답에는 계약 ID가 있다. 거절은 이동할 계약이 없어 null로 구분한다.
    mutationFn: async (decision: Decision) => {
      if (decision === 'accept') return acceptApplication(application.id);
      await rejectApplication(application.id, reason.trim());
      return null;
    },
    // 선정된 경우에는 새 계약에서 바로 조건을 논의하고 거절한 경우에는 목록에 머문다.
    onSuccess: (contract) => {
      if (!contract) return void toast.success('지원을 거절했어요.');
      toast.success('지원을 수락했어요. 계약 조건을 협의해 주세요.');
      router.push(`/contracts/${contract.contractId}`);
    },
    // 이미 모집이 끝난 경우처럼 서버에서 요청이 실패하면 그 이유를 같은 화면에서 안내한다.
    onError: (error) => toast.error(error.message),
    // 요청 중 다른 곳에서 모집이 끝났을 수 있으므로 실패했을 때도 공고 상태를 다시 확인한다.
    onSettled: () => {
      setChoice(null);
      refreshProjects(queryClient);
    },
  });
  return (
    <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
      <InquiryButton target={{ applicationId: application.id }} className="mr-auto" />
      <Button variant="outline" onClick={() => setChoice('reject')}>
        거절
      </Button>
      <Button onClick={() => setChoice('accept')}>수락</Button>
      <ConfirmDialog
        open={Boolean(choice)}
        title={accepting ? '이 지원자를 선정할까요?' : '지원을 거절할까요?'}
        description={
          accepting
            ? `${targetName} 님과 계약 협의를 시작해요. 다른 지원서는 모두 자동 거절되며 모집이 끝납니다.`
            : `${targetName} 님에게 결과를 알려드려요. 결정한 뒤에는 되돌릴 수 없습니다.`
        }
        confirmLabel={accepting ? '수락하고 계약하기' : '거절하기'}
        pending={isPending}
        destructive={!accepting}
        onConfirm={() => {
          if (choice) mutate(choice);
        }}
        onCancel={() => setChoice(null)}
      >
        {!accepting && (
          <div className="mt-4">
            <FormField label="거절 사유 (선택)">
              <textarea
                className="field min-h-24"
                rows={3}
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder="지원자에게 전달할 사유를 적어 주세요."
              />
            </FormField>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
