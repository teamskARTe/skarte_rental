import { useState, useEffect } from 'react';
import { sb, store } from '../../lib/supabase';
import { copyText } from '../../lib/format';

// 정산용 캘린더 링크 (관리자 대시보드)
// 캘린더 공유 링크와 같은 전체 일정에 장비 번호(호기)·정상금액·할인률·최종금액을 더해 보여주는 링크입니다. (위탁자 장부 작성용)
// 키는 캘린더 공유 링크와 따로이고, 서버의 app_secrets(관리자 전용)에 settle_key 로 저장합니다. 로컬 모드에서는 이 브라우저에 저장합니다.
const LOCAL_KEY = 'skeart_settle_key';

const genKey = () => {
  try {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '');
  }
};

export function SettleLinkPanel() {
  const [key, setKey] = useState('');
  const [state, setState] = useState('loading'); // loading | ok | error
  const [err, setErr] = useState('');
  const [needSql, setNeedSql] = useState(false);
  const [copied, setCopied] = useState(false);

  const save = async (k) => {
    if (!sb) { store.write(LOCAL_KEY, k); setKey(k); setState('ok'); return true; }
    const { error } = await sb.from('app_secrets').upsert({ name: 'settle_key', value: k, updated_at: new Date().toISOString() });
    if (error) { setErr(`링크 키를 저장하지 못했습니다: ${error.message}`); setState('error'); return false; }
    setKey(k); setState('ok'); return true;
  };

  useEffect(() => {
    let on = true;
    (async () => {
      if (!sb) { const k = store.read(LOCAL_KEY, '') || genKey(); store.write(LOCAL_KEY, k); setKey(k); setState('ok'); return; }
      const { data, error } = await sb.from('app_secrets').select('value').eq('name', 'settle_key').maybeSingle();
      if (!on) return;
      if (error) { setErr(`링크 키를 불러오지 못했습니다: ${error.message}`); setState('error'); return; }
      const k = data && data.value ? data.value : genKey();
      if (!(data && data.value) && !(await save(k))) return;
      if (!on) return;
      setKey(k); setState('ok');
      // 서버 함수(0013)가 최신인지 확인 — 예전 것이거나 없으면 안내
      const chk = await sb.rpc('get_settlement', { p_key: k });
      if (on && (chk.error || !chk.data || chk.data.status !== 'ok')) setNeedSql(true);
    })();
    return () => { on = false; };
  }, []);

  const url = key ? `${window.location.origin}/settle?key=${key}` : '';

  return (
    <div className="border border-line p-4 md:p-5 mb-5">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="font-mono text-[12px] uppercase tracking-wider text-muted">정산용 캘린더 링크</span>
        {url && (
          <button onClick={() => { if (confirm('링크를 재발급하면 기존 정산용 링크는 더 이상 열리지 않습니다. 계속할까요?')) save(genKey()); }}
            className="text-[12px] text-muted hover:text-ink underline-grow">키 재발급</button>
        )}
      </div>
      {state === 'error' && <div className="text-[12px] text-red-600 border border-red-300 bg-red-50 px-3 py-2">{err}</div>}
      {state === 'loading' && <p className="text-[13px] text-muted">링크를 준비 중입니다…</p>}
      {state === 'ok' && url && (
        <>
          {needSql && (
            <div className="text-[12px] text-red-600 border border-red-300 bg-red-50 px-3 py-2 mb-2">
              서버에 정산용 링크 기능이 아직 없습니다. SQL Editor에서 0013_settlement_link.sql 을 실행해 주세요. (실행 전에는 링크가 열리지 않습니다)
            </div>
          )}
          <div className="flex gap-2">
            <input readOnly value={url} onClick={e => e.target.select()}
              className="flex-1 min-w-0 border border-line px-3 py-2.5 text-[13px] font-mono bg-[#FAFAFA] outline-none"/>
            <button onClick={() => copyText(url).then(ok => { setCopied(ok); setTimeout(() => setCopied(false), 2000); })}
              className="shrink-0 bg-ink text-bg px-4 py-2.5 text-[13px] hover-lift">{copied ? '복사됨 ✓' : '복사'}</button>
            <a href={url} target="_blank" rel="noopener noreferrer"
              className="shrink-0 border border-line hover:border-ink px-4 py-2.5 text-[13px] inline-flex items-center">미리보기</a>
          </div>
          <p className="text-[12px] text-muted mt-2 leading-relaxed">
            캘린더 공유 링크와 같은 대여 일정에 <span className="text-ink">장비 번호(호기)·정상금액·할인률·최종금액</span>을 더해 보여줍니다(위탁자 장부 작성용).
            금액이 보이는 링크이니 캘린더 공유 링크와 따로 관리하고, 유출되면 <span className="text-ink">키 재발급</span>으로 차단하세요.
          </p>
        </>
      )}
    </div>
  );
}
