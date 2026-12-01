// 비밀번호 해싱 유틸 (로컬 모드 전용 — 서버 연결 시 비밀번호는 Supabase Auth 가 관리합니다)
// 옛 회원 비밀번호 확인은 서버 함수 legacy_login 이 같은 방식(고정 솔트 + SHA-256)으로 합니다.

const SALT = 'skarte_rental_v1::';

// 문자열 → SHA-256 hex. 해시를 못 만드는 환경이면 평문을 저장하지 않고 실패합니다.
export async function hashPassword(plain) {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('이 브라우저에서는 비밀번호를 안전하게 저장할 수 없습니다.');
  }
  const data = new TextEncoder().encode(SALT + plain);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return 'sha256$' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// 입력 비밀번호가 저장된 해시와 일치하는지 (평문 저장분은 더 이상 받지 않음)
export async function verifyPassword(plain, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('sha256$')) return false;
  try {
    return (await hashPassword(plain)) === stored;
  } catch (e) {
    return false;
  }
}
