/*
 * frontend/src/lib는 여러 화면에서 함께 쓰는 통신과 인증, 스타일 관련 도구를 설정한다.
 * 조건에 맞는 CSS 클래스 선택과 Tailwind 스타일 충돌 처리를 한 곳에서 수행한다.
 */

import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * clsx가 조건에 맞는 클래스만 골라 붙이고 twMerge가 충돌을 정리한다.
 * 예를 들어 cn('px-2', false, 'px-4')의 결과는 'px-4'다. 뒤에서 전달한 가로 여백이 적용된다.
 */
export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}
