'use client';

/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 처음 방문한 회원의 기본 활동을 저장하고 다음에 열 화면을 결정한다.
 */

import { useMutation } from '@tanstack/react-query';
import { BriefcaseBusiness, ChevronRight, LaptopMinimal } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { api } from '@/lib/api';

import { homeFor, safeNext } from './redirect';
import type { Me } from './useMe';

const roles = [
  {
    value: 'CLIENT',
    title: '의뢰인으로 프로젝트 등록하기',
    hint: '프로젝트를 등록하고 전문가를 찾고 싶어요.',
    Icon: BriefcaseBusiness,
  },
  {
    value: 'FREELANCER',
    title: '프리랜서로 프로젝트 찾기',
    hint: '내 기술에 맞는 프로젝트에 지원하고 싶어요.',
    Icon: LaptopMinimal,
  },
] as const;

/** 이미 활동을 선택한 회원은 바로 이동한다. 새 회원은 선택을 저장한 뒤 원래 요청한 화면이나 활동별 시작 화면으로 보낸다. */
function ChooseFirstStep({ me }: { me: Me }) {
  const next = safeNext(useSearchParams().get('next'));
  const current = me.profile?.role;
  // 기존 회원이라면 화면을 그린 뒤 바로 이동한다. 이동이 끝날 때까지는 선택지 대신 아래 로딩 화면만 보인다.
  useEffect(() => {
    if (current) location.replace(next || homeFor(current));
  }, [current, next]);
  // 선택 화면이 브라우저 방문 기록에 다시 남지 않도록 저장 성공 후에도 replace로 이동한다.
  const save = useMutation({
    // 처음 활동할 분야만 먼저 등록하고 상세 프로필은 게시하거나 지원할 때 채울 수 있다.
    mutationFn: (role: (typeof roles)[number]['value']) =>
      api('/me/profile', { method: 'POST', body: JSON.stringify({ role }) }),
    // 가입 전에 열던 주소를 우선하고 돌아갈 곳이 없으면 선택한 활동의 시작 화면을 연다.
    onSuccess: (_, role) => location.replace(next || homeFor(role)),
  });
  if (current) return <LoadingSkeleton />;
  return (
    <section className="panel p-6 sm:p-10">
      <h1 className="text-2xl font-bold">{me.name}님, 무엇부터 시작할까요?</h1>
      <p className="mt-3 mb-7 text-sm text-slate-600">
        어느 쪽을 선택해도 한 계정으로 프로젝트를 의뢰하고 다른 프로젝트에 지원할 수 있어요. 선택한
        활동의 프로필에는 이름과 사진이 공개됩니다.
      </p>
      <div className="grid gap-3">
        {roles.map(({ value, title, hint, Icon }) => (
          <button
            key={value}
            disabled={save.isPending}
            onClick={() => save.mutate(value)}
            className="flex items-center gap-4 rounded-2xl border p-5 text-left hover:border-primary hover:bg-blue-50"
          >
            <Icon className="shrink-0 text-primary" />
            <span>
              <strong className="text-lg">{title}</strong>
              <span className="mt-1 block text-sm text-slate-600">{hint}</span>
            </span>
            <ChevronRight className="ml-auto shrink-0 text-slate-400" />
          </button>
        ))}
      </div>
      {save.error && (
        <p className="form-error mt-4" role="alert">
          {save.error.message}
        </p>
      )}
    </section>
  );
}

/** 인증을 마친 회원 정보를 받아 첫 활동 선택 화면에 넘긴다. */
export function Onboarding() {
  return (
    <main className="mx-auto max-w-xl px-5 pt-16">
      <AccessGate>{(me) => <ChooseFirstStep me={me} />}</AccessGate>
    </main>
  );
}
