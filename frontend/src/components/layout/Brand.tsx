/*
 * components/layout은 화면을 이동해도 공통으로 사용하는 탐색 영역을 구성한다.
 * 상단에 표시하는 WorkBridge 이름과 벡터 로고를 하나의 홈 링크로 구성한다.
 */

import Link from 'next/link';

/** 로고 그림이 별도 링크로 읽히지 않게 숨기고 전체 링크에 접근 가능한 이름을 지정한다. */
export function Brand() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-2 text-[22px] font-[820] tracking-[-.05em] text-[#132343] max-[380px]:gap-1 max-[380px]:text-lg sm:text-[25px]"
      aria-label="WorkBridge 홈"
    >
      <svg
        aria-hidden="true"
        width="37"
        height="34"
        viewBox="0 0 40 36"
        fill="none"
        className="w-8 sm:w-[38px]"
      >
        <path
          d="M4 8L11.1 28.4Q11.8 30.3 12.8 28.5L22.3 11"
          stroke="#2559ee"
          strokeWidth="7.4"
          strokeLinecap="round"
        />
        <path
          d="M17.8 11L27.3 28.5Q28.1 30.1 28.8 28.4L36 8"
          stroke="#4486ff"
          strokeWidth="7.4"
          strokeLinecap="round"
        />
        <path d="M15 22.9 20 13.9" stroke="#2559ee" strokeWidth="7.4" strokeLinecap="round" />
      </svg>
      WorkBridge
    </Link>
  );
}
