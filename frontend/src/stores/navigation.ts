/*
 * stores는 페이지와 컴포넌트 사이에서 공유할 화면 상태를 관리한다.
 * 상단 메뉴를 여는 버튼과 메뉴 안의 이동 링크가 모바일 메뉴 상태를 공유한다.
 */

import { create } from 'zustand';
type Navigation = { open: boolean; setOpen: (open: boolean) => void };

/** 메뉴는 처음에 닫힌 상태다. 구독한 컴포넌트는 필요한 값이나 변경 함수만 선택해 쓴다. */
export const useNavigation = create<Navigation>((set) => ({
  open: false,
  /** 지정한 열림 여부를 그대로 저장해 이미 닫힌 메뉴에 닫기 요청이 반복돼도 다시 열리지 않게 한다. */
  setOpen: (open) => set({ open }),
}));
