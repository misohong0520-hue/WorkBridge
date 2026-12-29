/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 작성 단계 이동과 오류 위치 안내, 초안 저장과 게시, 견적 반영 뒤의 버전 관리를 담당한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import type { Project } from '@/features/projects/project.types';

import { createProject, type ProjectInput, publishProject, updateProject } from './project.api';
import {
  getFormValues,
  getPublishingError,
  type ProjectFields,
  projectSchema,
  toProjectInput,
} from './project.schema';
import { refreshProjects } from './useProject';

// 입력란과 단계를 연결해 둔다. 다음 단계로 넘어갈 때와 제출 오류가 난 입력란으로 되돌아갈 때 같은 표를 사용한다.
export const projectSteps: { name: string; fields: (keyof ProjectFields)[] }[] = [
  { name: '기본 정보', fields: ['title', 'category', 'description'] },
  { name: '예산과 일정', fields: ['budget', 'duration', 'startsAt', 'deadline', 'estimatedHours'] },
  { name: '필요 기술', fields: ['skills', 'minExperienceYears'] },
];

/** 저장한 공고와 현재 작성 중인 값을 나눠 관리한다. 기존 초안을 다시 열면 견적과 게시를 확인할 수 있는 마지막 단계부터 보여 준다. */
export function useProjectForm(project?: Project) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // 다른 탭의 수정과 충돌하면 현재 입력과 처음 읽은 버전을 유지한다.
  const [saved, setSaved] = useState(project);
  const [step, setStep] = useState(project?.status === 'DRAFT' ? projectSteps.length - 1 : 0);
  const form = useForm<ProjectFields>({
    resolver: zodResolver(projectSchema),
    defaultValues: getFormValues(saved),
  });
  const {
    handleSubmit,
    formState: { isSubmitting },
    setError,
    reset,
  } = form;
  const isDraft = !saved || saved.status === 'DRAFT';
  /** 앞으로 이동할 때만 현재 단계의 입력을 검사한다. 이동 후에는 새 단계가 표시된 목록으로 키보드 초점을 옮긴다. */
  const moveTo = async (target: number) => {
    if (target > step && !(await form.trigger(projectSteps[step].fields, { shouldFocus: true }))) return;
    setStep(target);
    requestAnimationFrame(() => document.getElementById('project-step')?.focus());
  };

  /** 서버가 저장한 공고와 버전을 새 편집 기준으로 삼고 다른 화면의 공고 정보도 갱신한다. */
  const updateForm = (next: Project) => {
    setSaved(next);
    reset(getFormValues(next));
    refreshProjects(queryClient);
  };

  const saveProject = useMutation({
    // 새 공고는 먼저 초안을 만들고 이미 저장한 공고는 해당 버전을 수정한 뒤 필요할 때만 게시를 요청한다.
    mutationFn: async ({ input, publish }: { input: ProjectInput; publish: boolean }) => {
      const draft = saved
        ? await updateProject(saved.id, saved.version, input)
        : await createProject(input);
      // 게시에 실패해도 저장한 초안의 ID를 재사용해 중복 생성을 막는다.
      updateForm(draft);
      return publish ? publishProject(draft.id) : draft;
    },
    // 초안 저장 직후에는 updateForm에서 한 번 갱신했다. 게시 요청까지 성공하면 모집 상태가 또 바뀌므로 한 번 더 갱신한다.
    onSuccess: ({ id, status }, { publish }) => {
      if (publish) refreshProjects(queryClient);
      const posted =
        status === 'SCHEDULED' ? '프로젝트 모집을 예약했어요.' : '새 프로젝트를 게시했어요.';
      toast.success(publish ? posted : '프로젝트를 저장했어요.');
      // 게시 또는 기존 공고 수정은 상세로 돌아가고, 첫 초안 저장은 새 ID가 포함된 편집 주소에서 이어 쓴다.
      if (publish || !isDraft) router.replace(`/projects/${id}`);
      else if (!project) router.replace(`/projects/${id}/edit`);
    },
    // 저장 실패는 특정 입력칸의 오류와 구분해 폼 전체에 표시하고 작성 내용은 유지한다.
    onError: (error) => setError('root', { message: error.message }),
  });

  const busy = isSubmitting || saveProject.isPending;
  /** 저장 방식에 맞춰 추가 게시 조건을 검사하는 제출 함수를 만든다. 오류가 있으면 해당 항목을 포함한 단계로 이동한다. */
  const save = (mode: 'save' | 'publish') =>
    handleSubmit(
      // 첫 번째 함수는 입력 형식 검사를 통과하면 실행된다. 초안으로는 가능해도 게시할 때 허용되지 않는 값이 있는지 더 확인한다.
      (values) => {
        if (busy) return;
        const input = toProjectInput(values, saved);
        const publish = mode === 'publish';
        const error = publish || !isDraft ? getPublishingError(input) : null;
        if (error) {
          setStep(projectSteps.findIndex(({ fields }) => fields.includes(error.field)));
          return setError(error.field, { message: error.message }, { shouldFocus: true });
        }
        saveProject.mutate({ input, publish });
      },
      // 두 번째 함수는 입력 형식 검사를 통과하지 못했을 때 실행되며 서버에는 요청을 보내지 않는다.
      (invalid) => {
        // 여러 단계에서 오류가 나도 작성 순서상 가장 앞선 단계부터 수정할 수 있게 한다.
        const first = projectSteps.findIndex(({ fields }) => fields.some((field) => invalid[field]));
        if (first !== -1) setStep(first);
      },
    );

  /** 견적을 적용한 버전을 기록한다. 사용자가 예산을 직접 변경한 경우에는 입력란에 있는 값을 유지한다. */
  const handleEstimate = (budget: number, version: number) => {
    if (!saved) return;
    // 견적 반영 중에 새로 작성한 내용을 유지하고 서버에서 바뀐 예산만 동기화한다.
    setSaved({ ...saved, budget, version });
    if (!form.getFieldState('budget').isDirty) form.resetField('budget', { defaultValue: budget });
    refreshProjects(queryClient);
  };

  return { form, saved, isDraft, step, moveTo, busy, save, handleEstimate };
}
