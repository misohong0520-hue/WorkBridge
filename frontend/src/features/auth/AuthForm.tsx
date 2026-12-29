'use client';

/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 이메일과 Google 인증을 한 화면에서 시작하고 인증 후 돌아갈 경로를 전달한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { useHealth } from '@/lib/useHealth';

import { safeNext, withNext } from './redirect';

const credentials = z.object({
  name: z.string().trim().max(40, '이름은 40자 이내로 입력해 주세요.').default(''),
  email: z.string().trim().pipe(z.email('이메일 주소를 확인해 주세요.')),
  password: z
    .string()
    .min(8, '비밀번호는 8자 이상 입력해 주세요.')
    .max(128, '128자 이하로 입력해 주세요.'),
});

/** Google 인증 오류 코드에 따라 취소, 기존 계정의 로그인 방법, 일반적인 재시도 안내를 구분한다. */
function oauthMessage(code: string) {
  if (code === 'access_denied')
    return 'Google 로그인이 취소되었습니다. 다시 시도하거나 이메일로 계속하세요.';
  if (code === 'account_not_linked')
    return '이미 가입한 주소예요. 처음 가입한 방법으로 로그인해 주세요.';
  return 'Google 로그인을 완료하지 못했습니다. 다시 시도해 주세요.';
}

/** 가입 여부에 맞춰 입력 항목과 버튼을 바꾼다. 두 인증 방법 모두 검사를 통과한 복귀 경로를 온보딩에 넘긴다. */
export function AuthForm({ signup = false }: { signup?: boolean }) {
  const params = useSearchParams();
  // 로그인 전에 열려던 주소를 next로 받는다. 가입 뒤 첫 활동을 고르는 화면을 거쳐도 그 주소를 잃지 않게 한다.
  const next = safeNext(params.get('next'));
  const oauthError = params.get('error');
  const callback = withNext('/onboarding', next);
  const [visible, setVisible] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const { data: health, isPending: checkingGoogle, refetch } = useHealth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(credentials),
    defaultValues: { name: '', email: '', password: '' },
  });
  const title = signup ? '회원가입' : '로그인';
  const googleTitle = signup ? 'Google로 가입하기' : 'Google로 계속하기';
  /** 가입할 때만 이름을 요구한다. 이메일 인증 요청이 성공하면 새 세션으로 온보딩 화면을 열고, 실패하면 폼에 오류를 남긴다. */
  const onSubmit = handleSubmit(async ({ email, password, name }) => {
    if (signup && !name) {
      setError('name', { message: '이름을 입력해 주세요.' });
      return;
    }
    try {
      const result = signup
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password });
      if (result.error) {
        const message = signup
          ? '가입할 수 없습니다. 이미 가입한 이메일인지 확인해 주세요.'
          : '이메일 또는 비밀번호를 확인해 주세요.';
        // 429는 요청이 너무 잦다는 뜻이다. 비밀번호 오류와 구별해 잠시 기다리도록 안내한다.
        setError('root', {
          message: result.error.status === 429 ? '잠시 후 다시 시도해 주세요.' : message,
        });
        return;
      }
      // 인증 전에 조회한 회원 정보가 남지 않도록 새 문서를 열어 로그인 세션을 다시 읽는다.
      window.location.assign(callback);
    } catch {
      setError('root', { message: '서버에 연결되지 않았습니다. 잠시 후 다시 시도해 주세요.' });
    }
  });
  /**
   * Google 사용 가능 여부가 불분명하면 서버에 다시 확인한다.
   * 성공하면 온보딩으로, 오류가 나면 현재 가입 또는 로그인 화면으로 돌아오도록 주소를 지정한다.
   */
  async function startGoogle() {
    setConnecting(true);
    try {
      if (!health?.googleEnabled && !(await refetch()).data?.googleEnabled) {
        setError('root', {
          message: 'Google에 연결할 수 없어요. 잠시 후 다시 시도하거나 이메일로 계속해 주세요.',
        });
        return;
      }
      // Google 인증을 마치면 브라우저가 아래 주소 중 하나로 돌아온다. 현재 사이트 주소를 붙여 전체 URL을 만든다.
      const response = await authClient.signIn.social({
        provider: 'google',
        callbackURL: location.origin + callback,
        errorCallbackURL: location.origin + withNext(signup ? '/sign-up' : '/sign-in', next),
      });
      if (response.error) setError('root', { message: 'Google 로그인을 시작하지 못했습니다.' });
    } catch {
      setError('root', { message: '네트워크 연결을 확인해 주세요.' });
    } finally {
      setConnecting(false);
    }
  }
  return (
    <main className="mx-auto max-w-[480px] px-5 pt-10 sm:pt-20">
      <div className="panel px-6 py-9 sm:p-10">
        <h1 className="text-[28px] font-bold tracking-tight">{title}</h1>
        <p className="mt-2 mb-8 text-[15px] text-slate-600">
          {signup ? '워크브릿지에서 새로운 협업을 시작하세요.' : '워크브릿지에 오신 것을 환영합니다.'}
        </p>
        {oauthError && !errors.root && (
          <p className="form-error mb-4" role="alert">
            {oauthMessage(oauthError)}
          </p>
        )}
        <Button
          type="button"
          onClick={startGoogle}
          disabled={checkingGoogle || isSubmitting || connecting}
          variant="outline"
          size="lg"
          className="w-full"
        >
          {connecting ? 'Google에 연결 중…' : googleTitle}
        </Button>
        <div className="my-5 flex items-center gap-3 text-sm text-slate-500">
          <span className="h-px flex-1 bg-slate-200" />
          {signup ? '또는 이메일로 가입' : '또는 이메일로 로그인'}
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          {signup && (
            <FormField label="이름" error={errors.name?.message}>
              <input
                className="field"
                autoComplete="name"
                placeholder="활동할 이름"
                required
                {...register('name')}
              />
            </FormField>
          )}
          <FormField label="이메일" error={errors.email?.message}>
            <input
              className="field"
              type="email"
              autoComplete="email"
              required
              placeholder="example@email.com"
              {...register('email')}
            />
          </FormField>
          <div className="relative">
            <FormField label="비밀번호" error={errors.password?.message}>
              <input
                className="field pr-12"
                required
                type={visible ? 'text' : 'password'}
                autoComplete={signup ? 'new-password' : 'current-password'}
                placeholder={signup ? '8자 이상 입력' : '비밀번호 입력'}
                {...register('password')}
              />
            </FormField>
            <button
              className="absolute top-[34px] right-2 grid size-9 place-items-center text-slate-500"
              type="button"
              aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          {errors.root && (
            <p className="form-error" role="alert">
              {errors.root.message}
            </p>
          )}
          <Button size="lg" disabled={isSubmitting || connecting} className="mt-1" type="submit">
            {isSubmitting ? '처리 중…' : title}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-600">
          {signup ? '이미 계정이 있으신가요?' : '처음 방문하셨나요?'}{' '}
          <Link
            className="ml-1 font-semibold text-primary"
            href={withNext(signup ? '/sign-in' : '/sign-up', next)}
          >
            {signup ? '로그인' : '회원가입'}
          </Link>
        </p>
      </div>
    </main>
  );
}
