export const won = (n) => '₩' + n.toLocaleString('ko-KR');

// 전화번호 자동 하이픈 (입력 중·표시 모두 사용).
// 숫자만 입력해도 010-0000-0000 / 02-000-0000 형태로 맞춥니다.
// 글자가 섞였거나 +로 시작하는 값(해외번호·메모 등)은 손대지 않고 그대로 둡니다.
export const formatPhone = (v) => {
  const s = String(v ?? '');
  if (/[^\d\s\-().]/.test(s)) return s;
  const d = s.replace(/\D/g, '').slice(0, 11);
  if (d.startsWith('02')) {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}`;
  }
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
};

export const priceLabel = (n) => n > 0 ? won(n) : '문의 필요';

// ─── 저장 헬퍼 (Supabase 클라우드 + localStorage 폴백) ───
/* ═══════════════ Supabase 연동 설정 ═══════════════
   1) supabase.com 에서 프로젝트 생성
   2) 함께 제공된 supabase-setup.sql 을 SQL Editor에서 실행
   3) Settings → API 에서 Project URL과 anon public key를 복사해 아래에 붙여넣기
   비워두면 기존처럼 localStorage(이 브라우저)에만 저장됩니다. */

export const calcPrice = (price, days) => {
  if (days >= 7) return Math.round(price * days * 0.8);
  if (days >= 3) return Math.round(price * days * 0.9);
  return price * days;
};

// 문의별 "기간할인 미적용" 옵션(noPeriodDisc)을 반영한 항목 금액.
// 관리자가 문의 수정에서 켜면 3일/7일 자동 할인 없이 정가 × 일수로 계산됩니다.
export const calcPriceFor = (price, days, noPeriodDisc) =>
  noPeriodDisc ? price * (parseInt(days) || 0) : calcPrice(price, days);

export const KAKAO_URL = 'https://pf.kakao.com/_VGJxnX/chat';

// 텍스트를 클립보드로 복사. 성공 여부를 Promise<boolean>로 돌려줍니다.
// 카카오톡 채널 채팅은 URL로 메시지를 미리 채울 수 없어, 복사 후 붙여넣는 방식으로 처리합니다.
export const copyText = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* 아래 폴백으로 진행 */ }
  // 구형 브라우저 · 비보안 컨텍스트 폴백
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
};

export const openKakao = (msg='') => {
  // 메시지가 있으면 클립보드에 복사해 두고 채널 채팅창을 엽니다.
  // 복사(비동기)를 기다리지 않고 창을 먼저 열어야 팝업 차단에 걸리지 않습니다.
  const copying = msg ? copyText(msg) : Promise.resolve(false);
  window.open(KAKAO_URL, '_blank', 'noopener');
  return copying;
};
