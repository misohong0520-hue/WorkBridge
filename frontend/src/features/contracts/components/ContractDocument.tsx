'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 현재 버전의 계약 문안과 양측 서명을 표시하고 전자서명, 인쇄, PDF 다운로드를 제공한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import SignaturePad from 'signature_pad';

import { Button } from '@/components/ui/button';
import { API_ORIGIN } from '@/lib/api';

import { minContractAmount, type SignFields, signSchema } from '../contract.schema';
import { type Contract, formatDate } from '../contract.types';
import { useContractAction } from '../hooks/useContracts';

/** 이름과 동의를 기본으로 받고 자필 서명을 선택하면 그림을 입력할 캔버스를 추가한다. */
function SignatureForm({ contract }: { contract: Contract }) {
  const mutation = useContractAction('서명을 완료했어요.');
  const [draw, setDraw] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SignFields>({ resolver: zodResolver(signSchema) });
  // 그림을 그릴 때만 캔버스 크기를 화면에 맞춘다. 입력 방식을 바꾸거나 화면을 닫으면 서명 패드의 이벤트를 해제한다.
  useEffect(() => {
    if (!draw || !canvas.current) return;
    const element = canvas.current;
    element.width = element.clientWidth;
    element.height = element.clientHeight;
    pad.current = new SignaturePad(element);
    return () => {
      pad.current?.off();
      pad.current = null;
    };
  }, [draw]);

  /** 자필 방식을 선택한 상태에서 서명란이 비면 제출을 막는다. 확인한 계약 버전과 함께 이름, 동의 여부, 선택한 서명 이미지를 보낸다. */
  function sign(fields: SignFields) {
    if (draw && (!pad.current || pad.current.isEmpty()))
      return setError('root', { message: '서명란에 직접 서명하거나 이름으로 서명해 주세요.' });
    // 자필 그림은 PNG 이미지를 담은 문자열로 바꾼다. 이름만 쓰면 서명 패드가 없어 drawing은 전송할 JSON에서 빠진다.
    const drawing = pad.current?.toDataURL('image/png');
    mutation.mutate({
      path: '/contracts/' + contract.id + '/signatures',
      // 서명할 때 읽은 문안의 버전을 붙여야 도중에 조건이 바뀐 계약을 서버가 구별할 수 있다.
      body: { ...fields, version: contract.version, drawing },
    });
  }

  return (
    <form
      className="space-y-3 text-sm print:hidden"
      onSubmit={(event) => handleSubmit(sign)(event)}
      noValidate
    >
      <label className="block font-medium">
        서명자 이름
        <input
          autoComplete="name"
          placeholder="이름을 입력하세요"
          className="field mt-2"
          maxLength={60}
          {...register('name')}
        />
      </label>
      {errors.name && (
        <p role="alert" className="text-red-700">
          서명자 이름이 필요합니다.
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setDraw(!draw)}>
          {draw ? '이름만 사용' : '자필 서명 추가'}
        </Button>
        {draw && (
          <Button type="button" variant="ghost" size="sm" onClick={() => pad.current?.clear()}>
            지우기
          </Button>
        )}
      </div>
      {draw && (
        <canvas
          ref={canvas}
          aria-label="자필 서명란"
          className="h-32 w-full max-w-sm touch-none rounded-xl border border-slate-300"
        />
      )}
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" {...register('consent')} />위 계약 조건을 읽고 전자서명에
        동의합니다.
      </label>
      {errors.consent && (
        <p role="alert" className="text-red-700">
          서명하려면 계약에 동의해 주세요.
        </p>
      )}
      {errors.root && (
        <p role="alert" className="text-red-700">
          {errors.root.message}
        </p>
      )}
      <Button disabled={mutation.isPending}>계약서 서명</Button>
    </form>
  );
}

/** 양측 서명자 ID를 대조해 진행 상황을 그린다. 서명 단계에서 최소 금액을 충족하고 아직 서명하지 않은 사람에게 입력창을 연다. */
export function ContractDocument({ contract, userId }: { contract: Contract; userId: string }) {
  const signing = contract.status === 'SIGNING' && (contract.amount ?? 0) >= minContractAmount;
  // 양측 서명 중 현재 확인할 사람의 서명이 있는지 서명자 ID로 구분한다.
  const signed = contract.signatures.some((signature) => signature.signerId === userId);
  // 현재 문안은 바로 인쇄할 수 있다. PDF 다운로드는 양측 서명이 있고 서명 입력 단계가 끝난 경우에만 표시한다.
  return (
    <section className="panel space-y-5 p-6 print:border-none print:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          업무 위탁 계약서 <small className="text-xs text-slate-500">제{contract.version}안</small>
        </h2>
        {contract.signatures.length === 2 && !signing && (
          <Button size="sm" asChild className="print:hidden">
            <a href={API_ORIGIN + '/api/v1/contracts/' + encodeURIComponent(contract.id) + '/pdf'}>
              계약서 PDF 다운로드
            </a>
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => window.print()} className="print:hidden">
          <Printer aria-hidden />
          인쇄
        </Button>
      </div>
      <p className="hidden font-bold print:block">{contract.project.title}</p>
      <p className="text-sm leading-7 break-words whitespace-pre-wrap text-slate-700">
        {contract.terms}
      </p>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {[contract.client, contract.freelancer].map((person) => {
          // 서명 순서와 관계없이 각 당사자 칸에 본인이 남긴 이름과 시각을 표시한다.
          const signature = contract.signatures.find((s) => s.signerId === person.id);
          return (
            <div className="rounded-xl border border-slate-200 p-4" key={person.id}>
              <p className="font-bold">
                {person.id === contract.client.id ? '의뢰인' : '프리랜서'} ·{' '}
                {signature?.name ?? person.name}
              </p>
              {signature ? (
                <p className="mt-1 text-slate-600">
                  {signature.name} 서명 완료
                  <br />
                  {formatDate(signature.signedAt)}
                </p>
              ) : (
                <p className="mt-1 text-blue-700">서명 대기</p>
              )}
            </div>
          );
        })}
      </div>
      {signing && !signed && <SignatureForm contract={contract} />}
      {signing && signed && (
        <p className="text-sm text-slate-600 print:hidden">상대방의 서명을 기다리고 있어요.</p>
      )}
    </section>
  );
}
