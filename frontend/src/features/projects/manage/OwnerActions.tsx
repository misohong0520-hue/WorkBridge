/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고 작성자가 게시, 예약, 마감과 삭제를 선택할 때 영향을 설명하고 확인을 받는다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PencilLine } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { EndNegotiation } from '@/features/contracts/components/EndNegotiation';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import type { Project } from '@/features/projects/project.types';

import { closeProject, deleteProject, publishProject } from './project.api';
import { isRecruiting } from './project.format';
import { refreshProjects } from './useProject';

const actions = {
  publish: {
    title: '모집을 시작할까요?',
    description: '공고가 목록에 공개되고 프리랜서가 지원할 수 있어요.',
    label: '모집 시작',
    success: '모집을 시작했어요.',
    submit: publishProject,
  },
  close: {
    title: '모집을 마감할까요?',
    description:
      '검토 중인 지원서는 모두 거절 처리되고 지원자에게 알림이 발송돼요. 다시 모집할 수 없습니다.',
    label: '모집 마감',
    success: '모집을 마감했어요.',
    submit: closeProject,
  },
  delete: {
    title: '프로젝트를 삭제할까요?',
    description: '공고가 목록에서 사라지고 지원을 받지 않습니다. 기존 기록은 보관됩니다.',
    label: '삭제하기',
    success: '프로젝트를 삭제했어요.',
    submit: deleteProject,
  },
};

type Action = keyof typeof actions;

/** 공고 상태와 지원 이력에 맞는 조작만 표시한다. 선택한 처리가 끝나면 확인 창을 닫고 최신 공고 정보를 요청한다. */
export function OwnerActions({ project }: { project: Project }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const { mutate, isPending } = useMutation({
    // 확인 창에서 확정한 동작에 맞는 API를 찾아 현재 공고에 적용한다.
    mutationFn: async (selected: Action) => {
      return actions[selected].submit(project.id);
    },
    // 게시 중 시작 시각이 지날 수 있으므로 즉시 모집과 예약을 구별할 때 서버가 돌려준 상태를 우선한다.
    onSuccess: (result, selected) => {
      toast.success(
        'status' in result && result.status === 'SCHEDULED'
          ? '모집을 예약했어요.'
          : actions[selected].success,
      );
      if (selected === 'delete') router.replace('/me/projects');
    },
    // 작업이 실패한 경우 이동하지 않고 서버가 처리를 거부한 이유를 보여준다.
    onError: (error) => toast.error(error.message),
    // 처리 도중 지원자가 생기거나 모집이 끝날 수 있어 실패한 경우에도 목록과 상세 정보를 다시 확인한다.
    onSettled: () => {
      setAction(null);
      refreshProjects(queryClient);
    },
  });
  const draft = project.status === 'DRAFT';
  const open = isRecruiting(project);
  const scheduled = project.status === 'SCHEDULED';
  // 화면을 연 시각을 기준으로 안내 문구를 미리 정해 같은 화면에서 다시 렌더링할 때도 일관되게 보여 준다.
  const [openedAt] = useState(() => Date.now());
  const willSchedule = Boolean(project.startsAt && Date.parse(project.startsAt) > openedAt);
  // 이미 지원한 사람의 기록을 보존하기 위해 지원 이력이 있는 공고에는 삭제 버튼을 제공하지 않는다.
  const canDelete =
    !project.applicationCount && ['OPEN', 'DRAFT', 'SCHEDULED', 'CLOSED'].includes(project.status);
  const confirm =
    action === 'publish' && willSchedule
      ? {
          title: '모집을 예약할까요?',
          description: '공고가 모집 예정으로 공개되고, 선택한 시작일부터 지원을 받습니다.',
          label: '모집 예약',
        }
      : action && actions[action];
  return (
    <div className="grid gap-2">
      {project.contractId && (
        <Button asChild>
          <Link href={`/contracts/${project.contractId}`}>계약 확인</Link>
        </Button>
      )}
      {!draft && (
        <Button asChild variant={open ? 'default' : 'outline'}>
          <Link href={`/projects/${project.id}/applicants`}>
            지원자 관리 ({project.applicationCount})
          </Link>
        </Button>
      )}
      {draft && <ProfileReminder role="CLIENT" />}
      {draft && (
        <Button onClick={() => setAction('publish')}>{willSchedule ? '모집 예약' : '모집 시작'}</Button>
      )}
      {(draft || open || scheduled) && (
        <Button asChild variant="outline">
          <Link href={`/projects/${project.id}/edit`}>
            <PencilLine size={16} aria-hidden />
            프로젝트 수정
          </Link>
        </Button>
      )}
      <div className="flex justify-center gap-2">
        {(open || scheduled) && (
          <Button variant="ghost" onClick={() => setAction('close')}>
            모집 마감
          </Button>
        )}
        {canDelete && (
          <Button variant="ghost" className="text-red-600" onClick={() => setAction('delete')}>
            삭제
          </Button>
        )}
      </div>
      {(open || scheduled || project.status === 'CLOSED') && (
        <EndNegotiation projectId={project.id} version={project.version} isClient />
      )}
      {action && confirm && (
        <ConfirmDialog
          open
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.label}
          onConfirm={() => mutate(action)}
          onCancel={() => setAction(null)}
          pending={isPending}
          destructive={action !== 'publish'}
        />
      )}
    </div>
  );
}
