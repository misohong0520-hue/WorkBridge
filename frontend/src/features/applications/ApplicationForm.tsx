/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 공고 상세에서 기존 지원 여부를 확인한 뒤 제안서 입력과 제출을 진행한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import { refreshProjects } from '@/features/projects/manage/useProject';
import type { Project } from '@/features/projects/project.types';

import { type ApplicationInput, createApplication } from './application.api';
import { applicationSchema } from './application.schema';
import { useMyApplications } from './useApplications';

/** 내 지원 내역에서 이 공고를 찾으면 결과 링크를 보여 준다. 확인이 끝날 때까지 새 양식은 열지 않는다. */
export function ApplicationForm({ project, userId }: { project: Project; userId: string }) {
  const [expanded, setExpanded] = useState(false);
  const { data: applications, error, refetch } = useMyApplications(userId);

  if (error)
    return (
      <Button variant="outline" onClick={() => refetch()}>
        지원 상태 다시 확인
      </Button>
    );
  if (!applications) return <Button disabled>지원 상태 확인 중…</Button>;
  if (applications.some((application) => application.projectId === project.id)) {
    return (
      <Button asChild className="w-full" variant="outline">
        <Link href="/me/applications">내 지원 내역 확인</Link>
      </Button>
    );
  }
  if (!expanded)
    return (
      <Button size="lg" className="w-full" onClick={() => setExpanded(true)}>
        지원하기
      </Button>
    );

  return <Proposal project={project} onClose={() => setExpanded(false)} />;
}

/** 공고의 예산과 기간을 제안 초깃값으로 채우고 프리랜서 프로필에서 보완할 항목을 함께 안내한다. */
function Proposal({ project, onClose }: { project: Project; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ApplicationInput>({
    // 제출 버튼을 누르면 먼저 이 규칙으로 입력을 검사한다. 통과한 값만 아래 handleApply의 input으로 전달된다.
    resolver: zodResolver(applicationSchema),
    defaultValues: { amount: project.budget, duration: project.duration, message: '' },
  });
  /** 검증된 제안을 저장하면 공고 정보를 갱신하고 내 지원 내역으로 이동한다. 실패하면 입력을 유지한 채 오류를 표시한다. */
  const handleApply = handleSubmit(async (input) => {
    try {
      await createApplication(project.id, input);
      refreshProjects(queryClient);
      toast.success('지원서를 제출했어요. 지원 결과는 알림에서 확인하세요.');
      onClose();
      router.push('/me/applications');
    } catch (error) {
      // 금액이나 기간 한 칸의 문제가 아니므로 폼 전체 오류인 root에 메시지를 넣는다.
      setError('root', {
        message: error instanceof Error ? error.message : '지원서를 제출할 수 없습니다.',
      });
    }
  });
  return (
    <form className="space-y-4 border-t border-slate-200 pt-5" onSubmit={handleApply} noValidate>
      <h3 className="text-lg font-bold">지원서 작성</h3>
      <ProfileReminder role="FREELANCER" />
      <FormField label="제안 금액 (원)" error={errors.amount?.message}>
        <input className="field" type="number" {...register('amount', { valueAsNumber: true })} />
      </FormField>
      <FormField label="작업 기간 (일)" error={errors.duration?.message}>
        <input className="field" type="number" {...register('duration', { valueAsNumber: true })} />
      </FormField>
      <FormField label="제안 내용" error={errors.message?.message}>
        <textarea
          className="field min-h-36"
          rows={6}
          placeholder="관련 경험과 작업 계획을 작성해 주세요."
          {...register('message')}
        />
      </FormField>
      {errors.root?.message && (
        <p role="alert" className="text-sm text-red-600">
          {errors.root.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
          취소
        </Button>
        <Button type="submit" className="grow" disabled={isSubmitting}>
          <Send size={16} aria-hidden />
          {isSubmitting ? '제출 중…' : '지원서 제출'}
        </Button>
      </div>
    </form>
  );
}
