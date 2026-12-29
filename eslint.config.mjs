/*
 * 프로젝트 루트에서 프런트엔드와 백엔드가 함께 쓰는 개발 도구를 설정한다.
 * TypeScript 권장 규칙과 가져오기 순서를 검사한다. Next.js 규칙은 화면 코드에만 적용한다.
 */

import next from 'eslint-config-next/core-web-vitals';
import sort from 'eslint-plugin-simple-import-sort';
import tseslint from 'typescript-eslint';
export default [
  {
    ignores: [
      '**/.next*/**',
      '**/dist/**',
      '**/generated/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      '**/.local/**',
      '**/playwright-report/**',
    ],
  },
  // 두 앱 모두 TypeScript 검사를 받지만 Next.js 규칙은 프런트엔드 소스에만 적용한다.
  ...tseslint.configs.recommended,
  ...next.map((rule) => ({ ...rule, files: ['frontend/src/**/*.{ts,tsx}'] })),
  {
    plugins: { 'simple-import-sort': sort },
    rules: {
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'no-nested-ternary': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-namespace': 'off',
    },
  },
  {
    files: ['frontend/src/**/*.{tsx,ts}'],
    settings: { next: { rootDir: 'frontend/' } },
    rules: { 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/purity': 'warn' },
  },
];
