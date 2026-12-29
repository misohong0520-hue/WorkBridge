/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 요청 실패와 복구 방법을 페이지마다 일관된 형태로 알린다.
 */

import { CircleAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';

type ErrorMessageProps = { message: string; onRetry?: () => void };

/** 전달받은 메시지를 보조 기술에도 알리고 다시 시도할 함수가 있을 때만 재시도 버튼을 표시한다. */
export function ErrorMessage({ message, onRetry }: ErrorMessageProps) {
  return (
    <div className="panel flex flex-col items-center gap-4 px-5 py-10 text-center" role="alert">
      <CircleAlert size={26} className="text-red-500" aria-hidden />
      <p className="text-sm font-medium text-slate-700">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </div>
  );
}
