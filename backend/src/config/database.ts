/*
 * config는 서버와 실행 도구가 사용할 설정을 확인한다.
 * API와 Prisma가 접속할 PostgreSQL의 위치와 계정만 추려서 비밀번호 없이 비교할 수 있게 한다.
 */

/** 직접 연결할 DB 주소에서 대상과 역할을 읽는다. 위치가 불분명하거나 잘못된 주소는 원문을 오류에 담지 않고 거부한다. */
export function databaseTarget(value: string) {
  const url = URL.parse(value);
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol)) return;
  if (!url.hostname || url.port === '0' || !/^\/[^/]+$/.test(url.pathname) || url.hash) return;

  // 드라이버는 주소 뒤의 옵션으로 호스트·포트·계정을 바꿀 수 있다. 비교한 위치와 실제 접속 위치가 달라지지 않게 한다.
  for (const key of ['host', 'hostaddr', 'port', 'user', 'dbname', 'database']) {
    if (url.searchParams.has(key)) return;
  }
  try {
    return {
      host: url.hostname.toLowerCase(),
      port: url.port || '5432',
      database: decodeURIComponent(url.pathname.slice(1)),
      user: decodeURIComponent(url.username),
    };
  } catch {
    // 잘못된 퍼센트 인코딩은 설정 항목 이름만 안내할 수 있도록 호출자에게 검증 실패로 넘긴다.
    return;
  }
}
