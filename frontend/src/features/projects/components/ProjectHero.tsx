/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 공고 탐색 화면 상단에 제목과 검색창을 배치해 키워드 검색을 시작한다.
 */

import { Search } from 'lucide-react';
import Image from 'next/image';

import { Button } from '@/components/ui/button';

/** 검색어가 바뀌면 입력란의 초기값도 새로 맞춘다. 사용자가 제출할 때만 앞뒤 공백을 제거해 검색을 요청한다. */
export function ProjectHero({ search, onSearch }: { search: string; onSearch: (term: string) => void }) {
  return (
    <section className="hero relative isolate flex min-h-[230px] items-center overflow-hidden rounded-[24px] px-5 py-8 sm:px-10 md:min-h-[265px] lg:min-h-[286px] lg:px-[52px]">
      <div className="w-full md:w-[57%]">
        <h1 className="text-[clamp(20px,6.65vw,30px)] leading-[1.25] font-extrabold tracking-[-.045em] text-[#112754] max-md:text-center md:text-[30px] lg:text-[39px]">
          나에게 딱 맞는 <span className="text-primary">프로젝트</span> 찾기
        </h1>
        <p className="mt-3 hidden text-[15px] leading-6 font-medium tracking-[-.022em] text-[#475d7e] md:block lg:text-[17px]">
          프로젝트 탐색부터 계약과 결제까지, 한곳에서 시작하세요.
        </p>
        <Image
          src="/bridge.png"
          loading="eager"
          width={460}
          height={259}
          sizes="240px"
          alt=""
          className="mx-auto mt-3 -mb-3 w-[235px] md:hidden"
        />
        <form
          key={search}
          role="search"
          className="focus-within:ring-primary mt-7 flex h-[58px] max-w-[498px] items-center gap-3 rounded-[14px] bg-white p-1.5 pl-4 shadow-[0_5px_18px_#2763b419] ring-1 ring-[#d1dffc] focus-within:ring-2 sm:h-16 sm:p-2 sm:pl-5"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(String(new FormData(event.currentTarget).get('search')).trim());
          }}
        >
          <Search className="size-[22px] shrink-0 text-slate-500" strokeWidth={2} />
          <input
            aria-label="프로젝트 검색"
            type="search"
            className="min-w-0 flex-1 text-[15px] font-medium outline-none placeholder:text-slate-400 sm:text-base"
            maxLength={200}
            name="search"
            defaultValue={search}
            placeholder="프로젝트명, 기술 스택 검색"
          />
          <Button className="h-full rounded-[10px] px-4 text-base sm:px-7">검색</Button>
        </form>
      </div>
      <Image
        src="/bridge.png"
        loading="eager"
        width={920}
        height={518}
        sizes="(min-width: 1224px) 500px, 43vw"
        alt=""
        className="absolute top-[48.5%] right-[3%] -z-10 hidden w-[43%] -translate-y-1/2 md:block"
      />
    </section>
  );
}
