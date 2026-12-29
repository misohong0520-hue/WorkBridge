'use client';

/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 중요한 동작을 진행하거나 취소하기 전에 같은 방식으로 확인받는 대화상자다.
 */

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

import { Button } from '@/components/ui/button';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  pending?: boolean;
  children?: ReactNode;
};

/** 열림 상태를 브라우저 대화상자와 맞추고 제목과 설명을 연결한다. 처리 중에는 중복 확인과 취소를 막는다. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive,
  pending,
  children,
}: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // 대화상자가 여러 개 있어도 각 제목과 설명을 구별할 수 있도록 고유 ID를 만든다. 아래 aria 속성이 이 ID를 가리킨다.
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    // React의 열림 값과 브라우저가 직접 관리하는 모달 상태를 맞춘다. 화면이 사라질 때도 모달을 닫는다.
    const element = dialog.current;
    if (open) element?.showModal();
    else element?.close();
    return () => element?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        // Esc 키로 브라우저가 먼저 창을 닫지 않도록 막는다. 요청이 끝나야 부모 화면에 닫아도 된다고 알린다.
        event.preventDefault();
        if (!pending) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-slate-950 shadow-xl backdrop:bg-slate-950/40"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={titleId} className="text-xl font-bold break-words">
          {title}
        </h2>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          aria-label="닫기"
          className="-mr-1 rounded-md p-1 text-slate-500 hover:bg-slate-100"
        >
          <X size={18} />
        </button>
      </div>
      <p id={descriptionId} className="mt-3 text-sm leading-6 break-keep text-slate-600">
        {description}
      </p>
      {children}
      <div className="mt-7 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          취소
        </Button>
        <Button
          type="button"
          variant={destructive ? 'destructive' : 'default'}
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? '처리 중…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
