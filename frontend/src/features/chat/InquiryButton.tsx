'use client';

/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 공고·프리랜서·지원자 화면의 문의 버튼을 하나로 모아 서버가 확인한 대화로 이동한다.
 */

import { useMutation } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { withNext } from '@/features/auth/redirect';
import { useMe } from '@/features/auth/useMe';

import { type InquiryTarget, openInquiry } from './chat.api';

/** 로그인과 프로필 등록이 필요한 방문자는 먼저 해당 화면으로 안내하고, 내 프로필에는 문의 버튼을 숨긴다. */
export function InquiryButton({ target, className }: { target: InquiryTarget; className?: string }) {
  const path = usePathname();
  const router = useRouter();
  const { data: me, isPending, error, refetch } = useMe();
  const inquiry = useMutation({
    // 기존 대화가 있으면 그 대화를 다시 연다. 요청 중에는 버튼을 잠그고 실패하면 화면에 이유를 알린다.
    mutationFn: () => openInquiry(target),
    onSuccess: ({ id }) => router.push('/messages/' + encodeURIComponent(id)),
    onError: (error) => toast.error(error.message),
  });
  if (isPending) return null;
  if (error)
    return (
      <Button variant="outline" onClick={() => refetch()}>
        회원 정보 다시 확인
      </Button>
    );
  if ('freelancerId' in target && me?.id === target.freelancerId) return null;
  if (!me?.profile) {
    return (
      <Button variant="outline" className={className} asChild>
        <Link href={withNext(me ? '/onboarding' : '/sign-in', path)}>
          {me ? '프로필 등록하고 채팅하기' : '로그인하고 채팅하기'}
        </Link>
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      className={className}
      disabled={inquiry.isPending}
      onClick={() => inquiry.mutate()}
    >
      <MessageCircle aria-hidden /> 채팅하기
    </Button>
  );
}
