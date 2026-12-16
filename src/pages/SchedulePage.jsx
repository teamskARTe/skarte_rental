import { useState, useEffect, useMemo } from 'react';
import { sb, store } from '../lib/supabase';
import { RentalCalendar } from '../features/rentals/RentalCalendar';
import { won } from '../lib/format';
import { rentalEndStr } from '../data/defaults';

// 로그인 없이 열리는 읽기 전용 대여 일정 페이지.
// URL의 ?key= 값이 비밀 키와 일치할 때만 보여줍니다. (노션 등 임베드용)
// 키 비교는 서버 함수가 합니다 — 키와 예약 내역은 브라우저로 미리 내려오지 않습니다.
//   mode 'schedule' (/schedule) : get_schedule   — 전체 대여 일정
//   mode 'settle'   (/settle)   : get_settlement — 위탁자별 정산. 키의 주인(위탁자)이 맡긴 장비가 들어간 예약만,
//                                 그 장비 줄과 위탁 몫 금액(정상금액·할인률·최종금액)만 서버가 계산해 내려줍니다.

// 바깥에 두어야 다시 그릴 때 캘린더가 새로 만들어지지 않습니다 (보던 달 유지)
function Frame({ children }) {
  return (
    <div className="min-h-screen bg-bg text-ink px-4 md:px-8 py-6 md:py-8">
      <div className="max-w-[1100px] mx-auto">{children}</div>
    </div>
  );
}

export function SchedulePage({ mode = 'schedule' }) {
  const settle = mode === 'settle';
  const [status, setStatus] = useState('loading'); // loading | ok | denied | empty | error
  const [msg, setMsg] = useState('');
  const [rentals, setRentals] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [sets, setSets] = useState([]);
  const [orders, setOrders] = useState([]);
  const [who, setWho] = useState('');
  const [month, setMonth] = useState(() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; });

  useEffect(() => {
    const urlKey = new URLSearchParams(window.location.search).get('key') || '';
    if (!sb) {
      // 로컬 모드(서버 없이 개발용): 전체 일정 링크만 이 브라우저 데이터로 보여줍니다.
      if (settle) { setStatus('error'); setMsg('위탁 정산 링크는 서버 연결이 있어야 열립니다.'); return; }
      const k = store.read('skeart_schedule_key', '');
      if (!k) { setStatus('empty'); return; }
      if (urlKey !== k) { setStatus('denied'); return; }
      setRentals(store.read('skeart_rentals_v2', []));
      setEquipment(store.read('skeart_equipment_v2', []));
      setStatus('ok');
      return;
    }
    (async () => {
      const [{ data, error }, eq, st] = await Promise.all([
        sb.rpc(settle ? 'get_settlement' : 'get_schedule', { p_key: urlKey }),
        store.cloudReadKey('skeart_equipment_v2'),
        settle ? store.cloudReadKey('skeart_sets') : Promise.resolve([]),
      ]);
      if (error) throw error;
      if (!data || data.status === 'empty') { setStatus('empty'); return; }
      if (data.status !== 'ok') { setStatus('denied'); return; }
      setRentals(Array.isArray(data.rentals) ? data.rentals : []);
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setWho(data.consignor?.name || '');
      setEquipment(Array.isArray(eq) ? eq : []);
      setSets(Array.isArray(st) ? st : []);
      setStatus('ok');
    })().catch(e => { setStatus('error'); setMsg(e.message || '불러오지 못했습니다.'); });
  }, [settle]);

  const nameOf = (id, fallback) => {
    const e = equipment.find(x => x.id === id); if (e) return e.name;
    const s = sets.find(x => x.id === id); if (s) return `[세트] ${s.name}`;
    return fallback || id;
  };
  const orderOfRental = (r) => r.fromOrderId ? orders.find(o => o.id === r.fromOrderId)
    : r.fromOrder != null ? orders.find(o => o.refNo === r.fromOrder) : null;
  // 캘린더 날짜 상세: 예약 묶음 → 연결된 예약의 위탁 몫 금액
  const moneyOf = (g) => g.items.map(orderOfRental).find(Boolean) || null;
  // 장비 번호 표시 (#1, #2 / 세트 구성품 번호)
  const unitsText = (l) => {
    const out = [];
    if (Array.isArray(l.units) && l.units.length) out.push(l.units.map(n => `#${n}`).join(', '));
    Object.entries(l.partUnits || {}).forEach(([gid, us]) => { if (Array.isArray(us) && us.length) out.push(`${nameOf(gid)} ${us.map(n => `#${n}`).join(', ')}`); });
    return out.join(' · ');
  };

  // 월별 정산표: 이 달에 렌탈이 시작된 예약
  const ym = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
  const rows = useMemo(() => orders
    .filter(o => String(o.startDate || '').slice(0, 7) === ym)
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || String(a.startTime || '').localeCompare(String(b.startTime || ''))),
  [orders, ym]);
  // 문의와 연결되지 않은 직접 등록 예약 (금액 정보 없음)
  const manualRows = settle ? rentals.filter(r => String(r.start || '').slice(0, 7) === ym && !r.fromOrderId && r.fromOrder == null) : [];
  const sum = rows.reduce((a, o) => ({ list: a.list + (o.listSum || 0), rental: a.rental + (o.rental || 0), total: a.total + (o.total || 0) }), { list: 0, rental: 0, total: 0 });

  if (status === 'loading') return <Frame><div className="py-24 text-center text-muted text-[14px]">불러오는 중…</div></Frame>;
  if (status === 'denied') return <Frame><div className="py-24 text-center"><div className="font-display text-2xl mb-2">접근할 수 없는 링크입니다</div><p className="text-[14px] text-muted">올바른 공유 링크로 다시 시도해 주세요.</p></div></Frame>;
  if (status === 'empty')  return <Frame><div className="py-24 text-center"><div className="font-display text-2xl mb-2">아직 공유 링크가 준비되지 않았습니다</div><p className="text-[14px] text-muted">관리자에게 문의해 주세요.</p></div></Frame>;
  if (status === 'error')  return <Frame><div className="py-24 text-center"><div className="font-display text-2xl mb-2">일정을 불러오지 못했습니다</div><p className="text-[13px] text-muted font-mono">{msg}</p></div></Frame>;

  return (
    <Frame>
      <div className="flex items-baseline justify-between gap-3 mb-5">
        <h1 className="font-display font-bold text-2xl md:text-3xl leading-none">
          스케아트 렌탈 · {settle ? `${who ? `${who}님 ` : ''}위탁 정산` : '대여 일정'}
        </h1>
        <span className="font-mono text-[11px] text-muted">읽기 전용</span>
      </div>
      <RentalCalendar rentals={rentals} equipment={equipment} sets={sets} readOnly
        moneyOf={settle ? moneyOf : undefined}
        onMonthChange={settle ? setMonth : undefined}/>

      {settle && (
        <div className="mt-8">
          <h2 className="font-display text-xl md:text-2xl leading-none mb-3">{month.y}년 {month.m + 1}월 정산표</h2>
          <p className="text-[12px] text-muted mb-3 leading-relaxed">
            맡기신 장비가 들어간 예약 중 이 달에 렌탈이 시작된 수락·완료 건입니다. 한 예약에 다른 장비가 함께 나갔어도 맡기신 장비 몫만 표시합니다.
            쿠폰·추가 할인은 예약 전체에 걸려 있어 장비 금액 비율대로 나눠 적용했고, 할인률은 정상금액(할인 전) 대비 할인 비율입니다.
          </p>
          <div className="overflow-x-auto border border-line">
            <table className="w-full text-[12.5px] border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-[#F4F4F4] text-muted text-left">
                  <th className="px-3 py-2 font-normal whitespace-nowrap">렌탈일</th>
                  <th className="px-3 py-2 font-normal whitespace-nowrap">접수번호 · 대여자</th>
                  <th className="px-3 py-2 font-normal">장비</th>
                  <th className="px-3 py-2 font-normal text-right whitespace-nowrap">정상금액</th>
                  <th className="px-3 py-2 font-normal text-right whitespace-nowrap">할인률</th>
                  <th className="px-3 py-2 font-normal text-right whitespace-nowrap">최종금액<span className="block text-[10px]">VAT 포함</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(o => (
                  <tr key={o.id} className="border-t border-line align-top">
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{o.startDate}{o.startTime ? ` ${o.startTime}` : ''}
                      {o.returnDate && <span className="block text-muted">~ {o.returnDate}{o.returnTime ? ` ${o.returnTime}` : ''}</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><span className="font-mono font-bold">#{o.refNo}</span> {o.name}
                      {o.status === 'completed' && <span className="ml-1 text-[10px] font-mono px-1.5 py-0.5 bg-green-600 text-white">반납 완료</span>}</td>
                    <td className="px-3 py-2">
                      {(o.lines || []).map((l, i) => (
                        <div key={i}>
                          {nameOf(l.id, l.name)} <span className="font-mono text-muted">×{l.qty} · {l.days}일</span>
                          {unitsText(l) && <span className="font-mono text-muted ml-1.5">({unitsText(l)})</span>}
                        </div>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{won(o.listSum || 0)}</td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{Number(o.rate) > 0 ? `${Number(o.rate)}%` : '—'}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap">{won(o.total || 0)}</td>
                  </tr>
                ))}
                {manualRows.map(r => (
                  <tr key={r.id} className="border-t border-line align-top text-muted">
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{r.start}{r.startTime ? ` ${r.startTime}` : ''}
                      <span className="block">~ {rentalEndStr(r)}{r.endTime ? ` ${r.endTime}` : ''}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.renter || '—'} <span className="text-[10px]">(직접 등록)</span></td>
                    <td className="px-3 py-2">{nameOf(r.gearId)} <span className="font-mono">×{r.qty}</span></td>
                    <td className="px-3 py-2 text-right" colSpan={3}>금액 정보 없음</td>
                  </tr>
                ))}
                {rows.length === 0 && manualRows.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-10 text-center text-muted">이 달에 시작된 예약이 없습니다.</td></tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-ink bg-[#FAFAFA] font-bold">
                    <td className="px-3 py-2" colSpan={2}>합계 · {rows.length}건</td>
                    <td className="px-3 py-2 font-mono font-normal">렌탈료(VAT 별도) {won(sum.rental)}</td>
                    <td className="px-3 py-2 text-right font-mono">{won(sum.list)}</td>
                    <td className="px-3 py-2 text-right font-mono">{sum.list > 0 ? `${Math.round((1 - sum.rental / sum.list) * 1000) / 10}%` : '—'}</td>
                    <td className="px-3 py-2 text-right font-mono">{won(sum.total)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </Frame>
  );
}
