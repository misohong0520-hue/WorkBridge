'use client';

/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 현재 대화의 메시지를 작성하고 같은 내용으로 다시 보낼 때 요청 ID를 유지한다.
 */

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { Button } from '@/components/ui/button';

import { sendMessage } from './chat.api';

/** 글과 파일이 모두 비면 전송하지 않는다. 성공하면 양식을 비우고 부모 컴포넌트가 대화 목록을 다시 읽도록 알린다. */
export function MessageForm({ path, onSent }: { path: string; onSent: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const token = useRef<string | null>(null);
  const send = useMutation({
    // 화면에서 보고 있는 대화에만 입력한 메시지와 재시도용 식별자를 전송한다.
    mutationFn: (input: Parameters<typeof sendMessage>[1]) => sendMessage(path, input),
    // 실패한 메시지를 다시 보낼 수 있게 성공한 경우에만 작성 내용과 요청 ID를 비운다.
    onSuccess: () => {
      form.current?.reset();
      token.current = null;
      onSent();
    },
  });
  return (
    <form
      ref={form}
      className="space-y-3"
      onChange={() => {
        token.current = null;
        send.reset();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const text = String(values.get('text') ?? '').trim();
        // 파일을 고르지 않아도 크기가 0인 File이 들어올 수 있어 실제 내용이 있는 경우만 첨부로 처리한다.
        const selected = values.get('file');
        const file = selected instanceof File && selected.size > 0 ? selected : undefined;
        if (!file && !text) return;
        // 응답이 끊겨도 같은 내용의 재시도에는 같은 ID를 보낸다. 입력이 바뀌거나 전송에 성공할 때만 ID를 지운다.
        token.current ??= crypto.randomUUID();
        send.mutate({ requestId: token.current, text, file });
      }}
    >
      <fieldset className="flex min-w-0 flex-col gap-3" disabled={send.isPending}>
        <label className="block font-medium">
          메시지
          <textarea
            name="text"
            placeholder="작업에 대해 이야기해 보세요."
            className="field mt-1 min-h-20"
            maxLength={2000}
          />
        </label>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label className="min-w-0 text-xs text-slate-600">
            이미지 또는 PDF 첨부 · 최대 5MB
            <input
              name="file"
              className="mt-1 block w-full text-sm file:mr-2 file:rounded-lg file:bg-blue-50 file:p-2 file:font-medium file:text-blue-800"
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
            />
          </label>
          <Button size="sm">{send.isPending ? '보내는 중…' : '메시지 보내기'}</Button>
        </div>
      </fieldset>
      {send.error && (
        <p role="alert" className="text-red-700">
          {send.error.message}
        </p>
      )}
    </form>
  );
}
