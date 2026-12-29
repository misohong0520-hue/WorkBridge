/*
 * integrations/s3는 서비스에서 파일을 저장하고 읽는 방법을 한 곳에서 관리한다.
 * S3 객체와 개발용 로컬 파일에 같은 업로드와 다운로드 인터페이스를 제공한다.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error.middleware.js';

const s3 = new S3Client({ region: env.AWS_REGION });
// 격리 검사에서 생성하는 첨부 파일도 해당 실행의 임시 DB와 함께 정리한다.
const testRun = env.NODE_ENV === 'test' && process.env.WORKBRIDGE_TRADE_DIR;
const storage = path.resolve(testRun || '.local', 'uploads');
type Folder = 'portfolio' | 'chat';
// 기존 IAM 역할의 허용 범위에서 용도를 구분한다. 경로 뒤에는 UUID 하나만 허용한다.
const objectPrefixes: Record<Folder, string> = { portfolio: 'portfolio/', chat: 'portfolio/chat/' };
const fileId = z.uuidv4();

/** 저장소 요청마다 독립적인 시간 제한을 만들어 이전 요청의 취소 상태가 전달되지 않게 한다. */
const requestOptions = () => ({ abortSignal: AbortSignal.timeout(15_000) });
type Attachment = { body: Buffer; contentType: string; extension: string };

/** 저장소 연결이나 파일 처리에 실패하면 내부 경로를 제외한 공통 오류를 만든다. */
function unavailable() {
  return new AppError(
    503,
    '파일 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    'STORAGE_UNAVAILABLE',
  );
}

/** 용도별 접두사와 새 UUID로 S3에 저장하고 객체 키와 저장을 취소할 함수를 함께 돌려준다. */
async function uploadToS3(bucket: string, file: Attachment, folder: Folder) {
  const objectKey = objectPrefixes[folder] + randomUUID();
  const target = { Bucket: bucket, Key: objectKey };
  const command = new PutObjectCommand({
    ...target,
    // 우연히 같은 키가 만들어지더라도 기존 파일을 덮어쓰지 않도록 새 객체만 허용한다.
    IfNoneMatch: '*',
    Body: file.body,
    ContentType: file.contentType,
    ContentDisposition: `attachment; filename="${folder}.${file.extension}"`,
    CacheControl: 'private, no-store',
  });
  await s3.send(command, requestOptions());
  // 파일 저장과 DB 기록은 별개다. 호출자는 fields를 DB에 기록하고, 기록에 실패했다면 discard로 남은 파일을 정리할 수 있다.
  return {
    fields: { objectKey, contentType: file.contentType },
    /** 후속 DB 저장이 실패한 경우 방금 올린 S3 객체 한 개를 삭제한다. */
    discard: () => s3.send(new DeleteObjectCommand(target), requestOptions()),
  };
}

/** 버킷 설정이 있으면 S3를 사용한다. 운영 환경에서 설정이 누락되면 디스크에 대신 기록하지 않고 중단한다. */
export async function upload(file: Attachment, folder: Folder = 'portfolio') {
  try {
    if (env.S3_BUCKET) return await uploadToS3(env.S3_BUCKET, file, folder);
    if (env.NODE_ENV === 'production') throw unavailable();
    const objectKey = (folder === 'chat' ? 'local-chat/' : '') + randomUUID();
    const filePath = path.join(storage, objectKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    // 로컬 파일에도 S3와 같은 원칙을 적용한다. wx는 같은 경로에 파일이 이미 있으면 쓰기를 거부한다.
    await writeFile(filePath, file.body, { flag: 'wx' });
    return {
      fields: { objectKey, contentType: file.contentType },
      /** 후속 처리 실패 시 이번에 생성한 로컬 파일만 지운다. */
      discard: () => unlink(filePath),
    };
  } catch {
    throw unavailable();
  }
}

/** 객체를 읽을 수 있는지 확인한 뒤 표시 방식에 맞춰 90초 동안 유효한 다운로드 주소를 발급한다. */
async function signedDownload(bucket: string, key: string, inline: boolean) {
  const target = { Bucket: bucket, Key: key };
  try {
    // 서명만으로는 객체 존재 여부와 읽기 권한을 확인할 수 없다.
    await s3.send(new HeadObjectCommand(target), requestOptions());
    // 미리보기일 때만 브라우저가 직접 표시하도록 요청한다. 일반 다운로드는 업로드할 때 지정한 첨부 파일 설정을 따른다.
    const command = new GetObjectCommand(
      inline ? { ...target, ResponseContentDisposition: 'inline' } : target,
    );
    return await getSignedUrl(s3, command, { expiresIn: 90 });
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFound') {
      throw new AppError(404, '파일을 찾을 수 없습니다.');
    }
    throw unavailable();
  }
}

/** 용도별 접두사와 UUID를 검증한 뒤 S3 서명 주소 또는 개발용 파일 내용을 반환한다. */
export async function download(key: string, folder: Folder = 'portfolio', inline = false) {
  const prefix = objectPrefixes[folder];
  // 예를 들어 채팅 첨부 키를 포트폴리오 경로에서 재사용할 수 없도록 용도와 나머지 파일 번호를 모두 확인한다.
  if (key.startsWith(prefix) && fileId.safeParse(key.slice(prefix.length)).success) {
    if (!env.S3_BUCKET) throw unavailable();
    return signedDownload(env.S3_BUCKET, key, inline);
  }
  // 기존 개발용 파일의 UUID에는 S3 접두사가 없다.
  const localPrefix = folder === 'chat' ? 'local-chat/' : '';
  if (
    env.NODE_ENV === 'production' ||
    !key.startsWith(localPrefix) ||
    !fileId.safeParse(key.slice(localPrefix.length)).success
  )
    throw new AppError(404, '파일을 찾지 못했습니다.');
  return readFile(path.join(storage, key)).catch(() => {
    throw new AppError(404, '파일을 찾지 못했습니다.');
  });
}
