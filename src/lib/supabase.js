import { createClient } from '@supabase/supabase-js';

/* ═══════════════════════════════════════════════════════════
   Supabase 연동 설정

   [방법 1 — 권장] 환경변수(.env) 사용
     프로젝트 루트에 .env 파일을 만들고 아래 두 줄을 넣으세요:
       VITE_SUPABASE_URL=https://xxxx.supabase.co
       VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
     Vercel 배포 시에는 Settings → Environment Variables 에 동일하게 등록.

   [방법 2 — 간단] 아래 따옴표 안에 직접 붙여넣기 (env가 우선합니다)
   ═══════════════════════════════════════════════════════════ */
const FALLBACK_URL = '';      // 환경변수(.env / Vercel) 사용 시 비워둠
const FALLBACK_ANON_KEY = ''; // 환경변수(.env / Vercel) 사용 시 비워둠

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || FALLBACK_URL;
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || FALLBACK_ANON_KEY;

export const sb = (SUPABASE_URL && SUPABASE_ANON_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

// 연동 상태 로깅 (브라우저 콘솔에서 확인용)
if (typeof window !== 'undefined') {
  if (sb) console.info('%c[SKARTE] Supabase 클라우드 연동 ON', 'color:#16a34a;font-weight:bold', SUPABASE_URL);
  else console.warn('[SKARTE] Supabase 미설정 → localStorage(이 브라우저)로만 동작합니다. key를 설정하세요.');
}

// 클라우드(공유)로 동기화할 공개 콘텐츠 키 — 그 외(장바구니·위시리스트·세션)는 이 브라우저에만 저장
// 문의·예약·회원·공유 키는 site_data 가 아니라 전용 테이블(orders, rentals, legacy_users, app_secrets)에
// 한 건씩 저장합니다. (누구나 읽을 수 있는 site_data 에 개인정보를 두지 않기 위해)
export const CLOUD_KEYS = [
  'skeart_equipment_v2',
  'skeart_homebanner_v2', 'skeart_eventbanners_v2', 'skeart_sets',
  'skeart_bestids', 'skeart_notices', 'skeart_brands', 'skeart_discounts',
  'skeart_works', 'skeart_categories',
];

// 예전 버전이 이 브라우저(localStorage)에 남겨 둔 개인정보 키. 클라우드 연결 시 시작할 때 지웁니다.
export const PRIVATE_LOCAL_KEYS = ['skeart_orders', 'skeart_rentals_v2', 'skeart_users', 'skeart_schedule_key'];
export const clearPrivateLocal = () => {
  PRIVATE_LOCAL_KEYS.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
};



// 저장 실패를 화면에 알리기 위한 핸들러 (App에서 등록).
// 예전에는 console.warn만 해서, 저장이 실패해도 관리자에게는 "저장됨"으로 보였습니다.
let writeErrorHandler = null;
export const onWriteError = (fn) => { writeErrorHandler = fn; };

// 마지막 로드 실패 원인 (화면 배너에 코드까지 표시하기 위해 보관)
let lastLoadError = null;
export const getLastLoadError = () => lastLoadError;

// 실패 원인을 코드까지 남깁니다. 화면에 그대로 띄워 문의 시 전달할 수 있게 합니다.
const reportWriteError = (key, err) => {
  const info = {
    key,
    message: (err && err.message) || String(err || '알 수 없는 오류'),
    code:    (err && (err.code || err.statusCode)) || '',
    status:  (err && (err.status || err.statusCode)) || '',
    hint:    (err && err.hint) || '',
    details: (err && err.details) || '',
    at: new Date().toISOString(),
  };
  console.warn('[SKARTE] 저장 실패:', info);
  if (writeErrorHandler) writeErrorHandler(info);
  return info;
};

export const store = {
  read(key, fallback) { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } },
  write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); }
    catch (e) {
      reportWriteError(key, { message: '이 브라우저의 저장 공간이 가득 찼습니다.', code: 'LOCAL_QUOTA' });
    }
    if (sb && CLOUD_KEYS.includes(key)) {
      return sb.from('site_data').upsert({ key, value: val, updated_at: new Date().toISOString() })
        .then(({ error }) => {
          if (error) { reportWriteError(key, error); return false; }
          console.info('[SKARTE] Supabase 저장됨:', key);
          return true;
        })
        // 네트워크 자체가 끊기면 위 then이 아니라 여기로 옵니다 (fetch 실패).
        .catch(e => { reportWriteError(key, { message: e.message || '서버에 연결하지 못했습니다.', code: 'NETWORK' }); return false; });
    }
    return Promise.resolve(true);
  },
  // 단일 키를 클라우드에서 최신값으로 조회 (회원 중복확인·로그인용)
  async cloudReadKey(key) {
    if (!sb) return null;
    try {
      const { data, error } = await sb.from('site_data').select('value').eq('key', key).maybeSingle();
      if (error) { console.warn('Supabase 단일조회 실패:', key, error.message); return null; }
      return data ? data.value : [];
    } catch (e) {
      console.warn('Supabase 단일조회 실패(네트워크):', key, e.message);
      return null;
    }
  },
  // 앱 시작 시 클라우드 데이터 일괄 로드
  async cloudLoad() {
    if (!sb) return null;
    let data, error;
    try {
      ({ data, error } = await sb.from('site_data').select('key,value'));
    } catch (e) {
      // 네트워크가 끊기면 예외로 떨어집니다. null을 돌려줘야 호출부가 실패를 인지합니다.
      console.warn('Supabase 로드 실패(네트워크):', e.message);
      lastLoadError = { message: e.message || '서버에 연결하지 못했습니다.', code: 'NETWORK' };
      return null;
    }
    if (error) {
      console.warn('Supabase 로드 실패:', error.message);
      lastLoadError = { message: error.message, code: error.code || '', status: error.status || '' };
      return null;
    }
    lastLoadError = null;
    const map = {};
    // 공개 콘텐츠 키만 받습니다 (서버 정책이 바뀌기 전 과도기에 옛 키가 내려와도 무시)
    (data || []).forEach(r => { if (CLOUD_KEYS.includes(r.key)) map[r.key] = r.value; });
    Object.entries(map).forEach(([k, v]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} });
   
    console.info(`[SKARTE] Supabase에서 ${Object.keys(map).length}개 데이터 로드 완료`);
    return map;
  },
};

// ─── 한 건 = 한 행 테이블 (orders, rentals) ───
// 사이트는 지금처럼 문의·예약을 객체 배열로 다루고, 저장할 때 바뀐 행만 보냅니다.
// 행 구조: { id: text, data: jsonb(사이트가 쓰는 객체 그대로) }
const PAGE = 1000; // Supabase 기본 최대 행 수
export const rowsApi = {
  // 전체 행 읽기 (1000건 넘으면 나눠서). 실패하면 예외.
  async list(table, columns = 'id,data') {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from(table).select(columns).order('id').range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    return out;
  },
  async upsert(table, list) {
    if (!list.length) return true;
    const { error } = await sb.from(table).upsert(list.map(x => ({ id: String(x.id), data: x })));
    if (error) { reportWriteError(table, error); return false; }
    return true;
  },
  async remove(table, ids) {
    if (!ids.length) return true;
    const { error } = await sb.from(table).delete().in('id', ids);
    if (error) { reportWriteError(table, error); return false; }
    return true;
  },
};

// ─── 이미지 업로드 (Supabase Storage) ───
// 버킷 이름: 'equipment-images' (Supabase에서 public 버킷으로 생성 필요)
const BUCKET = 'equipment-images';

// File을 Storage에 업로드하고 public URL 반환. 실패 시 null.
export async function uploadImage(file) {
  if (!sb) throw new Error('Supabase가 연결되지 않았습니다.');
  // 파일명: 타임스탬프 + 랜덤 + 확장자 (한글/공백 제거)
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',   // 1년 캐싱 → egress 절약
    upsert: false,
    contentType: file.type || 'image/jpeg',
  });
  if (error) throw new Error(error.message);
  const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// Blob(canvas 압축 결과)을 업로드. ImageInput에서 압축 후 사용.
export async function uploadBlob(blob, ext = 'jpg') {
  if (!sb) throw new Error('Supabase가 연결되지 않았습니다.');
  const path = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, {
    cacheControl: '31536000',
    upsert: false,
    contentType: blob.type || 'image/jpeg',
  });
  if (error) { const e = new Error(error.message); e.statusCode = error.statusCode || error.status; throw e; }
  const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
