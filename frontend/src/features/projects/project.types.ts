/*
 * features/projects 폴더는 공고 탐색과 등록·관리 화면이 공유하는 프로젝트 정보를 다룬다.
 * 이 파일은 생성된 OpenAPI 명세에서 공고와 지원서 타입을 가져와 관련 화면에서 같은 응답 구조를 참조하게 한다.
 */

import type { components } from '@/generated/api';
// 아래 타입은 개발 중에 응답을 올바르게 사용하는지 검사하는 데 쓴다. 실제 요청은 API 함수에서 보낸다.
export type Project = components['schemas']['Project'];
export type Application = components['schemas']['Application'];
