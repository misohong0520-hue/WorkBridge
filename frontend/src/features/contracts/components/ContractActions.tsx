'use client';

/*
 * features/contracts/components는 계약 확인과 서명, 납품에 필요한 화면을 제공한다.
 * 회원 간 계약과 개인 거래에서 같은 버튼으로 문안을 찾고 서명한 문서를 저장하도록 한다.
 */

import { Download, FileText, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

import { type ContractSource, getContractPdf } from '../contract.api';

type DocumentProps = { source: ContractSource; id: string; signed: boolean };
const anchor = 'contract-document';

/** 파일마다 거래 번호를 붙인다. 브라우저가 저장을 시작할 시간을 준 뒤 임시 주소를 해제한다. */
function savePdf(file: Blob, source: ContractSource, id: string) {
  const link = document.createElement('a');
  const prefix = source === 'practice' ? 'WorkBridge-practice-contract-' : 'WorkBridge-contract-';
  link.download = prefix + id.replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf';
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

/** 클릭할 때만 서버에서 권한과 서명을 확인한다. 요청이 실패해도 사용자는 원래 보던 화면에서 다시 시도할 수 있다. */
function ContractPdfButton({
  source,
  id,
  titleId,
}: Omit<DocumentProps, 'signed'> & { titleId?: string }) {
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  // 계약을 바꾸거나 로그아웃하면 이전 화면에서 요청한 파일을 뒤늦게 저장하지 않는다.
  useEffect(() => () => request.current?.abort(), [source, id]);

  /** 연속 클릭으로 같은 계약서를 여러 번 받지 않도록 한 번에 한 건만 요청한다. */
  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const file = await getContractPdf(source, id, controller.signal);
      if (!controller.signal.aborted) savePdf(file, source, id);
    } catch (error) {
      if (!controller.signal.aborted)
        toast.error(
          error instanceof ApiError
            ? error.message
            : '계약서를 내려받지 못했습니다. 다시 시도해 주세요.',
        );
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={download}
      disabled={busy}
      aria-busy={busy}
      aria-describedby={titleId}
      className="h-10 print:hidden"
    >
      {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      {busy ? 'PDF 준비 중…' : '계약서 PDF 다운로드'}
    </Button>
  );
}

/** 같은 이름의 버튼도 화면 읽기 프로그램에서 구별할 수 있게 각 거래의 제목을 설명으로 연결한다. */
export function ContractActions({
  href,
  source,
  id,
  signed,
  titleId,
}: DocumentProps & { href: string; titleId: string }) {
  return (
    <div className="flex flex-wrap gap-2 border-t px-5 py-3 max-[389px]:flex-col sm:justify-end">
      <Button asChild size="sm" className="h-10">
        <Link href={href + '#' + anchor} aria-describedby={titleId}>
          <FileText aria-hidden />
          계약서 확인
        </Link>
      </Button>
      {signed && <ContractPdfButton source={source} id={id} titleId={titleId} />}
    </div>
  );
}

/** 비동기로 계약을 읽은 후 제목에 초점을 둔다. 대화 링크나 일반 상세 조회로 들어온 사용자의 스크롤은 유지한다. */
export function ContractHeading({
  source,
  id,
  signed,
  children,
  version,
}: DocumentProps & {
  children?: ReactNode;
  version?: number;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.location.hash !== '#' + anchor) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [source, id]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id={anchor} ref={heading} tabIndex={-1} className="scroll-mt-12 rounded text-lg font-bold">
        업무 위탁 계약서{' '}
        {version !== undefined && <small className="text-xs text-slate-500">제{version}안</small>}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {signed && <ContractPdfButton source={source} id={id} />}
      </div>
    </div>
  );
}
