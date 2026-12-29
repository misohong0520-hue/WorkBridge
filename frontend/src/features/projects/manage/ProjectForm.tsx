/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 단계별 공고 작성 화면에서 초안 저장과 견적 확인, 즉시 모집과 예약을 선택할 수 있게 한다.
 */

import { useIsMutating } from '@tanstack/react-query';
import { Save, Send, Sparkles } from 'lucide-react';
import type { SubmitEvent } from 'react';
import { useWatch } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { EstimatePanel } from '@/features/estimates/components/EstimatePanel';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import type { Project } from '@/features/projects/project.types';
import { useHealth } from '@/lib/useHealth';
import { formatCurrency } from '@/utils/currency';

import { formatDeadlineInput } from './project.format';
import { ProjectInputs } from './ProjectInputs';
import { projectSteps, useProjectForm } from './useProjectForm';

/** 마지막 단계에서 주요 조건을 요약한다. 모집 시작일이 한국 기준 오늘보다 늦을 때는 게시 버튼에 예약으로 표시한다. */
export function ProjectForm({ project }: { project?: Project }) {
  const { data: health } = useHealth();
  const {
    form,
    saved,
    isDraft,
    step,
    moveTo,
    busy: saving,
    save,
    handleEstimate,
  } = useProjectForm(project);
  // 견적 요청 중에는 패널을 유지하되 버전이 바뀔 수 있는 저장과 게시, 단계 이동을 잠시 막는다.
  const estimating = useIsMutating({ mutationKey: ['estimate', saved?.id] }) > 0;
  const busy = saving || estimating;
  const { isDirty, errors } = form.formState;
  // 네 입력값이 바뀌면 제출 전에도 일정 안내와 마지막 단계의 요약에 바로 반영한다.
  const [startsAt, deadline, budget, title] = useWatch({
    control: form.control,
    name: ['startsAt', 'deadline', 'budget', 'title'],
  });
  const scheduled = Boolean(startsAt && startsAt > formatDeadlineInput(new Date()));
  const finalStep = step === projectSteps.length - 1;
  // 견적은 서버에 저장된 버전을 분석하므로 새 초안이나 변경된 입력이 있으면 먼저 저장을 안내한다.
  const needsEstimateSave = finalStep && isDraft && (!saved || isDirty);

  /** Enter로 제출해도 견적이나 저장 요청이 끝날 때까지 기다린다. 마지막 단계에서만 저장한다. */
  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (finalStep) void save('save')(event);
    else void moveTo(step + 1);
  }

  return (
    <div className="space-y-5">
      {isDraft && <ProfileReminder role="CLIENT" />}
      <ol
        id="project-step"
        tabIndex={-1}
        aria-label="프로젝트 작성 단계"
        className="flex gap-2 text-sm font-semibold outline-none"
      >
        {projectSteps.map(({ name }, index) => (
          <li key={name} className="min-w-0 flex-1">
            <button
              type="button"
              aria-current={step === index ? 'step' : undefined}
              disabled={busy || index > step}
              onClick={() => void moveTo(index)}
              className="w-full border-b-2 border-slate-200 py-3 text-slate-500 aria-[current=step]:border-blue-600 aria-[current=step]:text-blue-700"
            >
              {index + 1}. {name}
            </button>
          </li>
        ))}
      </ol>
      <form id="project-form" onSubmit={handleSubmit} noValidate>
        <fieldset disabled={busy} className="min-w-0">
          <ProjectInputs
            step={step}
            alreadyOpen={saved?.status === 'OPEN'}
            form={form}
            isDraft={isDraft}
            termsLocked={Boolean(saved?.applicationCount || project?.applicationCount)}
          />
        </fieldset>
      </form>
      {finalStep && (
        <section className="rounded-xl bg-slate-100 px-5 py-4 text-sm leading-6 break-keep text-slate-700">
          <h2 className="font-semibold wrap-anywhere">{title}</h2>
          <p>
            {budget ? formatCurrency(budget) : '예산 미정'} · {startsAt || '즉시'} 모집 시작 · {deadline}{' '}
            마감
          </p>
        </section>
      )}
      {finalStep && isDraft && saved && !isDirty && !saving && (
        <EstimatePanel
          key={saved.id + '-' + saved.version}
          budget={saved.budget}
          projectId={saved.id}
          version={saved.version}
          onApplied={handleEstimate}
        />
      )}
      {needsEstimateSave && health?.estimateEnabled && (
        <aside className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-5">
          <Sparkles className="mt-0.5 shrink-0 text-blue-600" size={20} aria-hidden />
          <div>
            <h2 className="font-semibold text-blue-950">AI로 예산을 알아보세요</h2>
            <p className="mt-1 text-sm leading-6 break-keep text-blue-900">
              초안을 저장하면 프로젝트 내용을 바탕으로 기능별 단가와 총 견적을 확인하고 예산에 반영할 수
              있어요.
            </p>
          </div>
        </aside>
      )}
      {needsEstimateSave && health?.estimateEnabled === false && (
        <p className="text-sm text-slate-600">AI 견적이 꺼져 있습니다. 예산을 직접 입력해 주세요.</p>
      )}
      {errors.root?.message && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errors.root.message}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {step > 0 && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void moveTo(step - 1)}>
            이전
          </Button>
        )}
        {!finalStep && (
          <Button type="submit" form="project-form" disabled={busy}>
            다음
          </Button>
        )}
        {finalStep && (
          <Button
            form="project-form"
            type="submit"
            variant={isDraft ? 'outline' : 'default'}
            disabled={busy}
          >
            <Save size={17} aria-hidden />
            {isDraft ? '초안 저장' : '수정 완료'}
          </Button>
        )}
        {finalStep && isDraft && (
          <Button type="button" disabled={busy} onClick={save('publish')}>
            <Send size={17} aria-hidden />
            {scheduled ? '모집 예약' : '모집 시작'}
          </Button>
        )}
      </div>
    </div>
  );
}
