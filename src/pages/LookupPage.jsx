import { useState } from 'react';
import { Ico } from '../components/Ico';
import { won, formatPhone } from '../lib/format';
import { sb } from '../lib/supabase';
import { orderWhen } from '../lib/stock';

// 연락처 정규화 (숫자만)
const normPhone = (s) => String(s || '').replace(/[^0-9]/g, '');
const normName = (s) => String(s || '').replace(/\s/g, '').toLowerCase();

// 내 문의 조회: 접수 때 입력한 성함 + 연락처(전체)가 모두 맞는 문의만 보여줍니다.
// 클라우드 연결 시엔 서버 함수(lookup_order)가 일치하는 문의의 필요한 항목만 돌려줍니다.
export function LookupPage({ setPage, orders }) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const canSearch = normPhone(contact).length >= 9 && normName(name).length > 0 && !loading;

  const search = async () => {
    if (!canSearch) return;
    setErr('');
    if (sb) {
      setLoading(true);
      try {
        const { data, error } = await sb.rpc('lookup_order', { p_contact: contact, p_name: name });
        if (error) { setErr(`조회하지 못했습니다. (${error.message})`); setResults([]); }
        else setResults(Array.isArray(data) ? data : []);
      } catch (e) {
        setErr('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'); setResults([]);
      } finally {
        setLoading(false);
      }
    } else {
      // 로컬 모드(서버 미설정)
      const q = normPhone(contact), n = normName(name);
      setResults((orders || [])
        .filter(o => normPhone(o.contact) === q && normName(o.name) === n)
        .sort((a, b) => (b.refNo || 0) - (a.refNo || 0)));
    }
    setSearched(true);
  };

  const stLabel = (st) => st === 'accepted' ? '수락됨' : st === 'rejected' ? '거절됨' : st === 'completed' ? '완료됨' : st === 'modified' ? '수정됨' : '대기 중';
  const stClass = (st) => st === 'accepted' || st === 'completed' ? 'bg-ink text-bg' : st === 'rejected' ? 'bg-line text-muted' : 'border border-ink text-ink';

  return (
    <section className="pt-28 md:pt-36 px-6 md:px-10 max-w-[680px] mx-auto pb-24">
      <button onClick={() => setPage('home')} className="text-[13px] text-muted hover:text-ink inline-flex items-center gap-1.5 mb-8">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M15 18l-6-6 6-6"/></svg> 홈으로
      </button>

      <div className="font-mono text-[12px] uppercase tracking-[0.2em] text-muted mb-2">LOOKUP</div>
      <h1 className="font-display font-bold text-4xl md:text-5xl leading-none mb-4">내 문의 조회</h1>
      <p className="text-[14px] text-muted leading-relaxed mb-8">
        문의하실 때 입력한 성함과 연락처로 접수번호와 처리 상태를 확인할 수 있어요.
      </p>

      <div className="flex flex-col sm:flex-row gap-2 mb-8">
        <input value={name} onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && search()}
          placeholder="성함"
          className="sm:w-36 border border-line focus:border-ink outline-none px-4 py-3 text-[14px] bg-transparent"/>
        <input value={contact} onChange={e => setContact(formatPhone(e.target.value))}
          onKeyDown={e => e.key === 'Enter' && search()}
          placeholder="연락처 (예: 010-0000-0000)" inputMode="tel"
          className="flex-1 border border-line focus:border-ink outline-none px-4 py-3 text-[14px] bg-transparent"/>
        <button onClick={search} disabled={!canSearch}
          className="bg-ink text-bg px-6 py-3 text-[14px] hover-lift disabled:opacity-40 shrink-0">{loading ? '조회 중…' : '조회'}</button>
      </div>

      {err && <div className="border border-red-500 text-red-600 text-[13px] px-4 py-3 mb-6">{err}</div>}

      {searched && !err && results.length === 0 && (
        <div className="border border-line py-16 text-center">
          <p className="text-[14px] text-muted">입력하신 성함·연락처로 접수된 문의가 없어요.</p>
          <p className="text-[13px] text-muted mt-2">접수 때와 같은 성함·연락처인지 확인하시거나, 카카오톡 채널로 문의해 주세요.</p>
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-3">
          <div className="text-[13px] text-muted mb-1">{results.length}건의 문의를 찾았어요.</div>
          {results.map(o => {
            const st = o.status || 'pending';
            return (
              <div key={o.id} className="border border-line p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-display text-xl font-bold">#{o.refNo || o.id}</span>
                    <span className={`text-[11px] font-mono px-2 py-0.5 ${stClass(st)}`}>{stLabel(st)}</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 border border-line text-muted">{o.type === 'extra' ? '추가장비' : '대여'}</span>
                  </div>
                  <div className="font-mono text-[12px] text-muted">{orderWhen(o)}</div>
                </div>
                {o.type === 'extra' ? (
                  <div className="text-[13px]"><span className="text-muted">요청 장비:</span> {o.gear}</div>
                ) : (
                  <div className="space-y-1">
                    {(o.items || []).map((it, i) => (
                      <div key={i} className="text-[13px]">{it.name || it.id} <span className="font-mono text-[12px] text-muted">· {it.days}일 × {it.qty}대</span></div>
                    ))}
                    {o.startDate && <div className="font-mono text-[12px] text-muted mt-1">대여 시작 {o.startDate}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
