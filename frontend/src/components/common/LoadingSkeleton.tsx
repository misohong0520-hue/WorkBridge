/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 데이터를 기다리는 동안 비어 있는 화면 대신 보여줄 공통 로딩 표시다.
 */

/** 화면 읽기 프로그램에 대기 상태를 알리고 움직임을 허용한 환경에서만 자리 표시를 애니메이션으로 보여준다. */
export function LoadingSkeleton() {
  return (
    <div role="status" className="panel space-y-5 p-7 motion-safe:animate-pulse">
      <span className="sr-only">불러오는 중</span>
      <div className="h-5 w-24 rounded bg-slate-100" />
      <div className="h-8 w-3/4 rounded bg-slate-100" />
      <div className="h-4 w-1/2 rounded bg-slate-100" />
    </div>
  );
}
