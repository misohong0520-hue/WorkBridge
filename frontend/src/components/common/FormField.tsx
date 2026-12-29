/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 입력란마다 반복하는 항목명과 안내, 오류 메시지의 배치를 통일한다.
 */

import type { ReactNode } from 'react';

type FormFieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
};

/** children 자리에 입력칸을 넣는다. 입력 오류가 있으면 평소 힌트를 숨기고 role="alert"로 오류 문구를 화면 읽기 프로그램에도 알린다. */
export function FormField({ label, hint, error, children }: FormFieldProps) {
  return (
    <label className="block min-w-0 space-y-2 text-sm">
      <span className="block font-semibold text-slate-800">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs leading-5 text-slate-500">{hint}</span>}
      {error && (
        <span role="alert" className="block text-sm text-red-600">
          {error}
        </span>
      )}
    </label>
  );
}
