/*
 * backend/scripts는 개발 환경 준비와 반복 작업을 명령줄에서 실행할 수 있게 한다.
 * 등록된 서버 인터페이스를 OpenAPI JSON으로 저장한다. 프런트엔드의 API 타입 생성이 이 파일을 읽는다.
 */

import { mkdir, writeFile } from 'node:fs/promises';

import { openapiDocument } from '../src/openapi/index.js';

// 현재 터미널 위치가 달라도 이 스크립트가 있는 곳을 기준으로 backend/docs를 찾는다.
const directory = new URL('../docs/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('openapi.json', directory), JSON.stringify(openapiDocument, null, 2) + '\n');
console.log('backend/docs/openapi.json을 생성했습니다.');
