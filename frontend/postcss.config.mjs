/*
 * frontend는 Next.js로 사용자 화면을 구성하고 API 서버와 연결한다.
 * PostCSS에서 Tailwind CSS를 실행해 화면에 사용한 유틸리티 클래스의 스타일을 생성한다.
 */

export default { plugins: { '@tailwindcss/postcss': {} } };
