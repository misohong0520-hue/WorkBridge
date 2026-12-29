/*
 * components/ui는 개별 업무 규칙에 의존하지 않는 기본 UI 요소를 제공한다.
 * 버튼의 크기와 시각적 변형, 키보드 포커스 스타일을 공통으로 정의한다.
 */

import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-primary text-white hover:bg-blue-700',
        secondary: 'bg-blue-50 text-primary hover:bg-blue-100',
        outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
        ghost: 'text-slate-700 hover:bg-slate-100',
        destructive: 'bg-red-600 text-white hover:bg-red-700',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-5',
        sm: 'h-9 rounded-lg px-3',
        lg: 'h-13 px-6 text-base',
        icon: 'size-10',
      },
    },
    defaultVariants: { size: 'default', variant: 'default' },
  },
);
type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };
/** 일반 버튼으로 렌더링하거나 asChild로 자식 링크에 버튼 스타일을 입혀 클릭 요소가 중첩되지 않게 한다. */
export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  // asChild인 경우 Slot이 className과 이벤트를 자식 요소에 전달한다. 예를 들어 링크는 주소 이동 기능을 유지하면서 버튼처럼 보인다.
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
