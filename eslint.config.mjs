/*
 * 프로젝트 루트에서 프런트엔드와 백엔드가 함께 쓰는 개발 도구를 설정한다.
 * TypeScript 권장 규칙과 가져오기 순서를 검사한다. Next.js 규칙은 화면 코드에만 적용한다.
 */

import next from 'eslint-config-next/core-web-vitals';
import sort from 'eslint-plugin-simple-import-sort';
import tseslint from 'typescript-eslint';

const webSources = ['frontend/src/**/*.{ts,tsx}'];

export default [
  {
    ignores: [
      '**/.next/**',
      '**/.next-e2e/**',
      '**/out/**',
      '**/dist/**',
      '**/generated/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      '**/.local/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  // 두 앱 모두 TypeScript 검사를 받지만 Next.js 규칙은 프런트엔드 소스에만 적용한다.
  ...tseslint.configs.recommended,
  // Next.js가 제공한 출력 폴더 제외 항목은 위에서 이미 처리했다. 나머지 규칙만 웹 소스에 적용한다.
  ...next.filter((rule) => !rule.ignores).map((rule) => ({ ...rule, files: webSources })),
  {
    plugins: { 'simple-import-sort': sort },
    rules: {
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'no-nested-ternary': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // 인증 미들웨어는 Express 요청 타입에 로그인한 회원 정보를 추가하기 위해 선언을 확장한다.
    files: ['backend/src/middleware/auth.middleware.ts'],
    rules: { '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }] },
  },
  {
    files: webSources,
    settings: { next: { rootDir: 'frontend/' } },
    rules: { 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/purity': 'warn' },
  },
];
