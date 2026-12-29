/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * Codex 명령을 임시 작업 폴더에서 실행하고 결과를 서버의 견적 형식으로 검증한다.
 */

import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { AppError } from '../../middleware/error.middleware.js';
import { estimateInstruction } from './estimate.prompt.js';
import { estimateOutput } from './estimate.schema.js';

const cliArgs = [
  'exec',
  '--ephemeral',
  '--ignore-user-config',
  '--skip-git-repo-check',
  '--sandbox',
  'read-only',
  '--color',
  'never',
  '--disable',
  'shell_tool',
  '--disable',
  'apps',
  '--disable',
  'plugins',
  '--disable',
  'hooks',
  '--disable',
  'multi_agent',
  '--disable',
  'computer_use',
  '-c',
  'web_search="disabled"',
  '-c',
  'project_doc_max_bytes=0',
  '-c',
  'model_reasoning_effort="low"',
  '--output-schema',
  'estimate.json',
  '-',
];
const schema = JSON.stringify(z.toJSONSchema(estimateOutput, { target: 'draft-7' }));
const instruction = [
  estimateInstruction,
  '도구와 파일을 사용하지 마세요. 아래 JSON만 분석하고 한국어 견적 JSON만 반환하세요.',
  '수량과 원화 단가는 양의 정수입니다. 합계는 서버에서 계산합니다.',
].join('\n');
let running = false;

/** CLI 실행과 로그인에 필요한 경로만 골라 자식 프로세스에 전달한다. 서버의 DB와 결제 자격 정보는 제외한다. */
function cliEnvironment() {
  const allowed = [
    'PATH',
    'HOME',
    'USERPROFILE',
    'CODEX_HOME',
    'APPDATA',
    'LOCALAPPDATA',
    'SYSTEMROOT',
    'WINDIR',
    'TEMP',
    'TMP',
    'TMPDIR',
    'LANG',
    'USERNAME',
    'USER',
  ];
  return Object.fromEntries(allowed.map((key) => [key, process.env[key]]));
}

/** 로컬 로그인 확인에 성공한 뒤에도 인증이 취소될 수 있어 실행 중 받은 오류에서 재로그인이 필요한 경우를 구분한다. */
function isRevokedLogin(stderr: string) {
  const details = stderr.toLowerCase().replaceAll('_', ' ');
  if (/\brefresh token (?:has been |was |is )?revoked\b/.test(details)) return true;
  return (
    /\b401\b/.test(details) &&
    /\b(?:invalidated oauth token|token (?:has been |was |is )?invalidated)\b/.test(details)
  );
}

/** 입력이 없으면 로그인 상태를 점검하고, 입력이 있으면 표준 입력에 분석할 내용을 보내 결과 문자열을 받는다. */
function runCodex(bin: string, cwd: string, input?: string, timeout = 90_000) {
  const checkingLogin = input === undefined;
  const args = checkingLogin ? ['login', 'status'] : cliArgs;
  const options = {
    env: cliEnvironment(),
    cwd,
    windowsHide: true,
    shell: false,
    timeout: checkingLogin ? 5_000 : timeout,
    killSignal: 'SIGKILL' as const,
    maxBuffer: 256 * 1024,
  };
  // execFile은 명령이 끝났을 때 콜백을 호출한다. 그 결과를 Promise로 감싸서 호출한 쪽이 await로 기다릴 수 있게 한다.
  return new Promise<string>((resolve, reject) => {
    // CLI의 실패 원인을 구분해 서버 오류로 바꾸되 원본 오류 출력은 사용자에게 보내지 않는다.
    const child = execFile(bin, args, options, (error, stdout, stderr) => {
      if (error?.code === 'ENOENT' || error?.code === 'EACCES')
        return reject(
          new AppError(503, 'Codex CLI 설치와 CODEX_BIN 경로를 확인해 주세요.', 'CODEX_BINARY'),
        );
      if (error?.killed)
        return reject(new AppError(504, 'Codex 분석 시간이 초과되었습니다.', 'CODEX_TIMEOUT'));
      const loginFailed = checkingLogin && (error || !/Logged in using ChatGPT/i.test(stdout + stderr));
      if (loginFailed || (error && isRevokedLogin(stderr)))
        return reject(
          new AppError(503, 'codex login으로 ChatGPT 계정에 로그인해 주세요.', 'CODEX_LOGIN'),
        );
      if (error && /out of credits|usage limit|quota exceeded/i.test(stderr))
        return reject(new AppError(503, 'Codex 사용 한도를 확인해 주세요.', 'CODEX_QUOTA'));
      if (error) return reject(new AppError(502, 'Codex CLI 실행에 실패했습니다.', 'CODEX_FAILED'));
      resolve(stdout);
    });
    // CLI가 먼저 종료되면 입력 통로(stdin)도 닫힐 수 있다. 이때 생긴 쓰기 오류는 무시하고 위의 종료 결과로 성공 여부를 판단한다.
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input, 'utf8');
  });
}

/** 동시에 한 건만 처리한다. 로그인 확인 후 지정한 스키마로 견적을 받고 성공 여부와 관계없이 임시 폴더를 정리한다. */
export async function getCodexQuote(prompt: string, binary?: string, timeout?: number) {
  if (running)
    throw new AppError(429, '다른 견적을 분석하고 있습니다. 잠시 후 다시 시도해 주세요.', 'CODEX_BUSY');
  // 첫 await 전에 표시해야 이 프로세스에서 다음 요청이 동시에 CLI를 시작하지 못한다.
  running = true;
  let directory: string | undefined;
  try {
    const bin = binary ?? (process.platform === 'win32' ? 'codex.exe' : 'codex');
    directory = await mkdtemp(join(tmpdir(), 'workbridge-quote-'));
    await runCodex(bin, directory);
    await writeFile(join(directory, 'estimate.json'), schema, { mode: 0o600 });
    const output = await runCodex(bin, directory, instruction + '\n' + prompt, timeout);
    // JSON.parse는 문자열을 객체로 바꾼다. 작업 수량이나 단가가 허용 범위에 드는지는 그 뒤에 별도로 검사한다.
    const { items } = estimateOutput.parse(JSON.parse(output));
    return { source: 'CODEX' as const, items };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      'Codex 견적 결과를 확인할 수 없습니다. 다시 시도해 주세요.',
      'CODEX_INVALID',
    );
  } finally {
    // 성공해서 return했거나 중간에 오류가 나도 finally는 실행된다. 다음 요청을 받을 수 있게 하고 이 요청의 임시 파일만 지운다.
    running = false;
    if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 2 });
  }
}
