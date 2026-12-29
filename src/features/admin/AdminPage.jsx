import { useState, useEffect, useMemo } from 'react';
import { Ico } from '../../components/Ico';
import { ImageInput } from '../../components/ImageInput';
import { DEFAULT_EQUIPMENT, isAdminUser, roleLabel, ACTIVE_BRANCHES, branchName, addDaysStr, rentalLinkedTo } from '../../data/defaults';
import { EquipDetailModal } from './EquipDetailModal';
import { QuoteModal } from './QuoteModal';
import { ContractModal } from './ContractModal';
import { SettleLinkPanel } from './SettleLinkPanel';
import { EquipForm } from './EquipForm';
import { RentalCalendar } from '../rentals/RentalCalendar';
import { calcPrice, calcPriceFor, priceLabel, won, copyText, formatPhone } from '../../lib/format';
import { youtubeId } from '../content/WorksSection';
import { orderRange, rangesOverlap, unitsInOrder, orderWhen, orderClashes } from '../../lib/stock';

// 장비이슈 종류 (문의 관리 → 장비이슈 메뉴)
const ISSUE_TYPES = [
  { id: 'broken', label: '장비 고장' },
  { id: 'lost',   label: '분실' },
  { id: 'repair', label: '수리중' },
];
const issueLabel = (t) => (ISSUE_TYPES.find(x => x.id === t) || ISSUE_TYPES[2]).label;
function IssueIcon({ type, className = 'w-4 h-4' }) {
  if (type === 'repair') return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>
    </svg>
  );
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/>
    </svg>
  );
}

export function AdminPage({ equipment, setEquipment, orders, setOrders, updateOrderStatus, rentals, setRentals,
  homeBanner, setHomeBanner, eventBanners, setEventBanners, sets, setSets, bestIds, setBestIds,
  notices, setNotices, brands, setBrands, discounts, setDiscounts, works, setWorks, users: usersProp, onUpdateUser, onDeleteUser, categories, setCategories,
  shareKey, onRegenerateShareKey, onExit }) {
  const CATEGORIES = categories;
  const scheduleUrl = shareKey ? `${window.location.origin}/schedule?key=${shareKey}` : '';
  const [shareCopied, setShareCopied] = useState(false);
  const [tab, setTab] = useState('dash');
  const [editing, setEditing] = useState(null); // null | 'new' | item
  const [viewing, setViewing] = useState(null); // 상세/캘린더 보기 장비
  const [quoteOrder, setQuoteOrder] = useState(null); // 견적서 대상 접수
  const [contractOrder, setContractOrder] = useState(null); // 계약서 대상 접수
  const [gearCat, setGearCat] = useState('all');
  const [gearQuery, setGearQuery] = useState('');
  const [orderQuery, setOrderQuery] = useState('');
  const [historyOpen, setHistoryOpen] = useState(null);
  // 장비이슈: 필터 메뉴 열림 / 이슈 표시 메뉴를 연 문의 id
  const [issueMenu, setIssueMenu] = useState(false);
  const [issuePickFor, setIssuePickFor] = useState(null); // 문의 관리: 이름을 눌러 이전 계약내역을 펼친 문의 id
  // 문의 관리 기간 필터 (렌탈 기간이 이 범위와 겹치는 문의만)
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [orderFilter, setOrderFilter] = useState('all');
  // 문의 정렬: 'recent'(최신 문의순, 기본) | 'rental'(렌탈일 빠른순) | 'rentalDesc'(렌탈일 늦은순). 화면을 열 때마다 최신순으로 시작합니다.
  const [orderSort, setOrderSort] = useState('recent');
  const changeOrderSort = (v) => setOrderSort(v);
  // 장비 관리: 마우스로 끌어서 순서 바꾸기
  const [dragGearId, setDragGearId] = useState(null);
  const [overGearId, setOverGearId] = useState(null);
  // 세트 관리: 구성 장비 추가 검색
  const [setPickQ, setSetPickQ] = useState({});   // { 세트id: 검색어 }
  // 세트 순서·구성품 순서 끌어서 이동: { type:'set'|'part', sid, i } / 놓을 위치 표시용 키
  const [setDrag, setSetDrag] = useState(null);
  const [setOver, setSetOver] = useState(null);
  const [userQuery, setUserQuery] = useState('');

  // ── 문의 편집 (장비 목록 · 예약 날짜/시간 · 픽업/반납 지점) ──
  const [editOrderId, setEditOrderId] = useState(null);
  const [oDraft, setODraft] = useState(null);
  const [addGearId, setAddGearId] = useState('');
  const [pickQuery, setPickQuery] = useState(''); // 문의 수정 → 장비 추가 검색어

  const startEditOrder = (o) => {
    setEditOrderId(o.id);
    // couponId: 'keep' = 접수 당시 쿠폰 금액 그대로 / 'none' = 미적용 / 할인 id = 다시 계산
    // 추가 할인: %가 없는데 할인 금액만 저장된 문의는 금액 할인으로 불러옵니다.
    const extraAmt = o.extraAmt != null ? o.extraAmt
      : (!(parseInt(o.extraRate) > 0) && o.extraSaved > 0 ? o.extraSaved : '');
    setODraft({ ...o, items: (o.items || []).map(it => ({ ...it })), couponId: 'keep', extraAmt });
    setAddGearId('');
  };
  const cancelEditOrder = () => { setEditOrderId(null); setODraft(null); };

  const patchDraft = (patch) => setODraft(d => ({ ...d, ...patch }));
  const patchDraftItem = (idx, patch) =>
    setODraft(d => ({ ...d, items: d.items.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it, ...patch };
      // 수량을 줄이면 고른 장비 번호도 수량에 맞춰 줄입니다
      const q = parseInt(next.qty) || 0;
      if (patch.qty !== undefined && q > 0) {
        if (Array.isArray(next.units) && next.units.length > q) next.units = next.units.slice(0, q);
        const s = (sets || []).find(x => x.id === next.id);
        if (s && next.partUnits) {
          const pu = { ...next.partUnits };
          (s.parts || []).forEach(p => { const cap = (parseInt(p.qty) || 1) * q; if (Array.isArray(pu[p.id]) && pu[p.id].length > cap) pu[p.id] = pu[p.id].slice(0, cap); });
          next.partUnits = pu;
        }
      }
      return next;
    }) }));

  // ── 장비 번호 (같은 장비가 여러 대일 때 몇 번 장비를 내보낼지) ──
  // 번호는 장비 수량(1~N)만큼 자동으로 나옵니다. 기간이 겹치는 '수락' 문의가 쓰는 번호는 보이되 고를 수 없고,
  // 그 문의를 '완료'(반납) 처리하면 다시 고를 수 있습니다. 세트 구성 장비도 함께 집계합니다.
  const gearById = (id) => equipment.find(e => e.id === id);
  const setById = (id) => (sets || []).find(s => s.id === id);
  // 충돌·위험 판정 (대기·수락 문의의 색깔 단추와 원인 날짜 색)
  const clashes = useMemo(() => orderClashes({ orders, rentals, equipment, sets }), [orders, rentals, equipment, sets]);
  const lockedUnits = (gearId, draft) => {
    const mine = orderRange(draft);
    const m = {};
    orders.forEach(o => {
      if (o.id === draft.id || (o.status || 'pending') !== 'accepted') return;
      if (!rangesOverlap(orderRange(o), mine)) return;
      unitsInOrder(o, gearId).forEach(u => { m[u] = o.refNo || o.id; });
    });
    return m;
  };
  // 같은 문의의 다른 줄에서 이미 고른 번호
  const draftUnitsOtherRows = (draft, rowIdx, gearId) =>
    unitsInOrder({ items: (draft.items || []).filter((_, i) => i !== rowIdx) }, gearId);
  const toggleUnit = (rowIdx, gearId, n, cap, isPart) => setODraft(d => ({ ...d, items: d.items.map((it, i) => {
    if (i !== rowIdx) return it;
    const cur = isPart ? ((it.partUnits || {})[gearId] || []) : (it.units || []);
    const next = cur.includes(n) ? cur.filter(x => x !== n) : (cur.length >= cap ? cur : [...cur, n].sort((a, b) => a - b));
    return isPart ? { ...it, partUnits: { ...(it.partUnits || {}), [gearId]: next } } : { ...it, units: next };
  }) }));
  const unitChips = (rowIdx, gearId, label, cap, isPart, selected) => {
    const g = gearById(gearId);
    const stock = parseInt(g?.stock) || 0;
    if (stock < 2 || !oDraft) return null;   // 1대뿐인 장비는 번호 선택 없음
    const locked = lockedUnits(gearId, oDraft);
    const dup = draftUnitsOtherRows(oDraft, rowIdx, gearId);
    return (
      <div key={gearId} className="flex flex-wrap items-center gap-1 pt-1.5">
        <span className="text-[11px] text-muted mr-0.5">{label ? <>{label} · </> : null}번호</span>
        {Array.from({ length: stock }, (_, k) => k + 1).map(n => {
          const on = selected.includes(n);
          const by = locked[n];
          const taken = by != null || dup.includes(n);
          const conflict = on && taken;
          return (
            <button key={n} type="button" disabled={!on && taken}
              onClick={() => toggleUnit(rowIdx, gearId, n, cap, isPart)}
              title={by != null ? `#${by} 수락 문의에서 사용 중` : dup.includes(n) ? '이 문의의 다른 줄에서 선택됨' : `${n}번 장비`}
              className={`min-w-[28px] h-7 px-1.5 text-[12px] font-mono border ${conflict ? 'bg-red-600 text-white border-red-600'
                : on ? 'bg-ink text-bg border-ink'
                : taken ? 'border-dashed border-[#BDBDBD] text-[#9A9A9A] cursor-not-allowed bg-[#EDEDED]'
                : 'border-line hover:border-ink bg-bg'}`}>
              {n}
            </button>
          );
        })}
        <span className={`text-[11px] ml-1 ${selected.length === cap ? 'text-muted' : 'text-amber-600'}`}>{selected.length}/{cap}대 선택</span>
        {Array.from({ length: stock }, (_, k) => k + 1).some(n => !selected.includes(n) && (locked[n] != null || dup.includes(n))) && (
          <span className="text-[11px] text-muted ml-1">· 회색 번호는 같은 기간 다른 예약이 사용 중</span>
        )}
        {selected.some(n => locked[n] != null) && <span className="text-[11px] text-red-600 ml-1">빨간 번호는 다른 수락 문의와 겹칩니다</span>}
      </div>
    );
  };
  // 문의 카드(보기 모드)에 표시할 번호 요약
  const unitsLabel = (it) => {
    const parts = [];
    if (Array.isArray(it.units) && it.units.length) parts.push(`${it.units.join(', ')}번`);
    if (it.partUnits) Object.entries(it.partUnits).forEach(([gid, us]) => {
      if (Array.isArray(us) && us.length) parts.push(`${gearById(gid)?.name || gid} ${us.join(', ')}번`);
    });
    return parts.join(' · ');
  };

  // ── 세트 구성 장비 ──
  const normQ = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
  const partsSummary = (parts) => parts.map(p => {
    const g = gearById(p.id); const q = parseInt(p.qty) || 1;
    return `${g?.name || p.id}${q > 1 ? ` ×${q}` : ''}`;
  }).join(', ');
  const partsListPrice = (parts) => parts.reduce((a, p) => a + (parseInt(gearById(p.id)?.price) || 0) * (parseInt(p.qty) || 1), 0);
  // 구성 장비가 바뀌면 구성품 문구·정가를 자동으로 다시 만듭니다
  const withParts = (s, parts) => parts.length
    ? { ...s, parts, items: partsSummary(parts), listPrice: partsListPrice(parts) }
    : { ...s, parts: [] };
  // 배열 안에서 from번째를 to번째 자리로 옮기기 (세트·구성품 순서 변경)
  const moveIdx = (arr, from, to) => {
    if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
    const a = [...arr]; const [m] = a.splice(from, 1); a.splice(to, 0, m); return a;
  };
  const removeDraftItem = (idx) =>
    setODraft(d => ({ ...d, items: d.items.filter((_, i) => i !== idx) }));
  // 장비 + 세트를 한 목록으로 (문의 편집의 추가·이름·단가 공용)
  const orderPick = [
    ...equipment.map(e => ({ id: e.id, name: e.name, price: e.price })),
    ...((sets || []).map(s => ({ id: s.id, name: `[세트] ${s.name}`, price: s.price }))),
  ];
  const pickInfo = (id) => orderPick.find(o => o.id === id);
  const itemPrice = (it) => (it.price != null ? it.price : (pickInfo(it.id)?.price || 0));

  const addDraftItem = () => {
    const g = pickInfo(addGearId);
    if (!g) return;
    setODraft(d => ({ ...d, items: [...(d.items || []), { id: g.id, name: g.name, qty: 1, days: 1, price: g.price }] }));
    setAddGearId(''); setPickQuery('');
  };

  // 관리자가 문의에 적용할 수 있는 쿠폰 목록 (활성 할인만)
  const activeDiscounts = (discounts || []).filter(d => d.active !== false);

  // 편집 중인 문의의 금액을 장비 목록 기준으로 다시 계산
  // (렌탈료 → 쿠폰 → 추가 할인 → VAT)
  const draftTotals = (() => {
    if (!oDraft) return null;
    const rentSum = (oDraft.items || []).reduce((s, it) => {
      return s + calcPriceFor(itemPrice(it), parseInt(it.days) || 0, oDraft.noPeriodDisc) * (parseInt(it.qty) || 0);
    }, 0);
    // 쿠폰: 기존 유지 / 미적용 / 선택한 할인으로 재계산
    let couponSaved = 0, couponLabel = '';
    if (oDraft.couponId == null || oDraft.couponId === 'keep') {
      couponLabel = oDraft.couponLabel || '';
      // "기존 유지"라도 장비 목록이 바뀌면 금액이 달라져야 하므로,
      // 같은 이름의 할인이 아직 있으면 그 규칙(%·정액)으로 현재 금액 기준 재계산합니다.
      // (할인이 삭제돼 규칙을 알 수 없으면 접수 당시 금액을 그대로 둡니다)
      const orig = couponLabel ? activeDiscounts.find(d => d.label === couponLabel) : null;
      couponSaved = orig
        ? (orig.type === 'percent' ? Math.round(rentSum * orig.value / 100) : (orig.value || 0))
        : (oDraft.couponSaved || 0);
    } else if (oDraft.couponId !== 'none') {
      const c = activeDiscounts.find(d => d.id === oDraft.couponId);
      if (c) {
        couponSaved = c.type === 'percent' ? Math.round(rentSum * c.value / 100) : (c.value || 0);
        couponLabel = c.label;
      }
    }
    couponSaved = Math.min(couponSaved, rentSum);
    const afterCoupon = Math.max(0, rentSum - couponSaved);
    // 추가 할인: 쿠폰까지 적용된 할인가에서 관리자 재량으로 −% (10/20/30 등)
    // 추가 할인: 금액(원)이 입력돼 있으면 금액으로, 아니면 %로 계산 (둘 중 하나만 적용)
    const extraAmt = Math.max(0, parseInt(oDraft.extraAmt) || 0);
    const extraRate = extraAmt > 0 ? 0 : Math.min(100, Math.max(0, parseInt(oDraft.extraRate) || 0));
    const extraSaved = extraAmt > 0 ? Math.min(extraAmt, afterCoupon) : Math.round(afterCoupon * extraRate / 100);
    const rental = afterCoupon - extraSaved;
    const vat = Math.round(rental * 0.10);
    return { rentSum, couponSaved, couponLabel, extraRate, extraAmt, extraSaved, rental, vat, total: rental + vat };
  })();

  // ── 캘린더 → 문의 연동 ──
  // 캘린더에서 예약(장비·일수·수량·일정·지점)을 바꾸면, 그 예약과 연결된 문의(fromOrder)도
  // 같은 내용으로 갱신합니다. 세트도 캘린더에 등록되지만, 예전에 세트 없이 등록된 문의를 위해
  // 캘린더에 없는 세트 항목은 문의에 그대로 보존합니다.
  const syncOrdersFromRentals = (rentalsArr) => {
    setOrders(prev => prev.map(o => {
      if (o.type !== 'cart' || o.refNo == null) return o;
      const rs = rentalsArr.filter(r => rentalLinkedTo(r, o));
      if (rs.length === 0) return o; // 연결된 캘린더 예약이 없으면 건드리지 않음
      const setItems = (o.items || []).filter(it => String(it.id).startsWith('set_')
        && !rs.some(r => r.gearId === it.id)); // 캘린더에 없는 세트만 보존 (중복 방지)
      const gearItems = rs.map(r => {
        const existing = (o.items || []).find(it => it.id === r.gearId);
        const info = pickInfo(r.gearId);
        return {
          id: r.gearId,
          name: existing?.name || info?.name || r.gearId,
          qty: parseInt(r.qty) || 1,
          days: parseInt(r.days) || 1,
          price: existing?.price != null ? existing.price : (info?.price ?? 0),
          // 문의에서 고른 장비 번호 유지
          ...(existing?.units ? { units: existing.units.slice(0, parseInt(r.qty) || 1) } : {}),
          ...(existing?.partUnits ? { partUnits: existing.partUnits } : {}),
        };
      });
      const items = [...gearItems, ...setItems];
      const f = rs[0];
      // 문의 반납일 = 예약들의 반납일 중 가장 늦은 날 (반납일이 없는 옛 예약은 24시간 기준으로 계산)
      let returnDate = o.returnDate;
      const ends = rs.filter(r => r.start).map(r => r.end || addDaysStr(r.start, parseInt(r.days) || 1));
      if (ends.length) returnDate = ends.reduce((m, e) => (e > m ? e : m));
      const rentSum = items.reduce((s, it) => s + calcPriceFor(itemPrice(it), parseInt(it.days) || 0, o.noPeriodDisc) * (parseInt(it.qty) || 0), 0);
      const couponSaved = Math.min(o.couponSaved || 0, rentSum);
      const afterCoupon = Math.max(0, rentSum - couponSaved);
      // 추가 할인은 %가 저장돼 있으면 새 금액 기준으로 다시 계산합니다.
      const extraRate = parseInt(o.extraRate) || 0;
      // 금액 할인은 입력한 금액(extraAmt)을 기준으로, 렌탈료를 넘지 않게 적용합니다.
      const extraSaved = extraRate > 0 ? Math.round(afterCoupon * extraRate / 100)
        : Math.min((parseInt(o.extraAmt) || 0) > 0 ? parseInt(o.extraAmt) : (o.extraSaved || 0), afterCoupon);
      const rental = afterCoupon - extraSaved;
      const vat = Math.round(rental * 0.10);
      return { ...o, items,
        startDate: f.start || o.startDate, startTime: f.startTime || o.startTime,
        returnDate, returnTime: f.endTime || o.returnTime,
        pickupBranch: f.pickupBranch || o.pickupBranch, returnBranch: f.returnBranch || o.returnBranch,
        extraSaved, vat, total: rental + vat };
    }));
  };
  // 캘린더 편집 핸들러 (rentals 갱신 + 연결된 문의 동기화)
  const addRentals    = (list)       => { const next = [...rentals, ...list]; setRentals(next); syncOrdersFromRentals(next); };
  // id 하나 또는 배열을 받습니다. 여러 건을 한 번에 지워야
  // (전체 삭제) 이전 상태를 덮어쓰는 문제 없이 모두 삭제됩니다.
  const removeRental  = (ids)        => {
    const list = Array.isArray(ids) ? ids : [ids];
    const next = rentals.filter(x => !list.includes(x.id));
    setRentals(next); syncOrdersFromRentals(next);
  };
  const updateRentals = (ids, patch) => { const next = rentals.map(r => ids.includes(r.id) ? { ...r, ...patch } : r); setRentals(next); syncOrdersFromRentals(next); };

  // 접수 한 건의 할인 적용 가격 내역 (카톡 메시지와 동일한 구성)
  const orderPrice = (o) => {
    const rentSum = (o.items || []).reduce((s, it) => s + calcPriceFor(itemPrice(it), parseInt(it.days) || 0, o.noPeriodDisc) * (parseInt(it.qty) || 0), 0);
    const couponSaved = o.couponSaved || 0;
    const extraSaved = o.extraSaved || 0;
    const rental = Math.max(0, rentSum - couponSaved - extraSaved);
    // 부가세·합계는 저장값 대신 항상 표시 항목들로 다시 계산합니다.
    // (예전에 저장된 합계가 할인 미반영이어도 화면의 렌탈료+부가세=합계가 항상 맞도록)
    const vat = Math.round(rental * 0.10);
    const total = rental + vat;
    return { rentSum, couponSaved, couponLabel: o.couponLabel || '', extraSaved, extraRate: parseInt(o.extraRate) || 0, rental, vat, total };
  };

  // 상태별 문의 합산 금액 (할인·VAT 반영된 최종 금액 기준)
  const orderAmount = (o) => o.type === 'extra' ? (o.total || 0) : orderPrice(o).total;
  const sumByStatus = (...sts) => orders
    .filter(o => sts.includes(o.status || 'pending'))
    .reduce((a, o) => a + orderAmount(o), 0);
  const sumConfirmed = sumByStatus('accepted', 'completed');            // 수락+완료
  const sumPending   = sumByStatus('pending');                          // 대기
  const sumActive    = sumByStatus('pending', 'accepted', 'completed'); // 대기+수락+완료
  // 당월 수입: 수락+완료 문의 중 렌탈 시작일이 이번 달인 것 (렌탈일이 없으면 접수일 기준)
  const nowD = new Date();
  const thisMonth = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}`;
  const thisMonthLabel = `${nowD.getMonth() + 1}월`;
  const sumMonth = orders
    .filter(o => ['accepted', 'completed'].includes(o.status || 'pending'))
    .filter(o => String(o.startDate || o.date || '').slice(0, 7) === thisMonth)
    .reduce((a, o) => a + orderAmount(o), 0);

  const saveEditOrder = () => {
    if (!oDraft) return;
    const { couponId, ...rest } = oDraft; // couponId는 편집용 임시 필드라 저장하지 않음
    const next = draftTotals
      ? { ...rest,
          couponSaved: draftTotals.couponSaved, couponLabel: draftTotals.couponLabel,
          extraRate: draftTotals.extraRate, extraAmt: draftTotals.extraAmt, extraSaved: draftTotals.extraSaved,
          vat: draftTotals.vat, total: draftTotals.total }
      : rest;
    setOrders(prev => prev.map(o => o.id === next.id ? next : o));

    // 캘린더에 올라가 있는 문의(수락·완료, 또는 이미 연결된 예약이 있는 경우)는
    // 예약 일정도 새 장비 목록·날짜로 다시 만듭니다.
    const st = next.status || 'pending';
    const hasLinked = rentals.some(r => rentalLinkedTo(r, next));
    if (next.type === 'cart' && (st === 'accepted' || st === 'completed' || hasLinked)) {
      setRentals(prev => {
        const linked = prev.filter(r => rentalLinkedTo(r, next));
        const memo = (linked.find(r => r.memo) || {}).memo || '';
        const others = prev.filter(r => !rentalLinkedTo(r, next));
        if (!next.startDate) return others;
        // 반납일: 가장 긴 항목은 문의의 반납일 그대로, 짧은 항목은 24시간 기준(시작일+일수)
        const maxDays = (next.items || []).reduce((m, it) => Math.max(m, parseInt(it.days) || 0), 0);
        const rebuilt = (next.items || [])
          .filter(it => it.id)
          .map((it, idx) => ({
            id: `ord${next.id}_${idx}`,
            gearId: it.id,
            qty: parseInt(it.qty) || 1,
            renter: next.name || `문의 #${next.refNo}`,
            start: next.startDate,
            days: parseInt(it.days) || 1,
            end: ((parseInt(it.days) || 1) === maxDays && next.returnDate)
              ? next.returnDate : addDaysStr(next.startDate, parseInt(it.days) || 1),
            startTime: next.startTime || '',
            endTime: next.returnTime || '',
            pickupBranch: next.pickupBranch || '',
            returnBranch: next.returnBranch || '',
            memo,
            fromOrder: next.refNo,
            fromOrderId: next.id,
            ...(Array.isArray(it.units) && it.units.length ? { units: it.units } : {}),
            ...(it.partUnits ? { partUnits: it.partUnits } : {}),
          }));
        return [...others, ...rebuilt];
      });
    }
    cancelEditOrder();
  };
  // 관리자 계정을 앞으로, 통계(가입 회원 수)는 일반 회원만 집계
  const allUsers = [...(usersProp || [])].sort((a, b) => isAdminUser(b) - isAdminUser(a));
  const users = allUsers.filter(u => !isAdminUser(u));

  // ── 회원 관리 (메모 · 블랙리스트) ──
  const blackCount = allUsers.filter(u => u.blacklisted).length;
  const blockedCount = allUsers.filter(u => u.loginBlocked).length;
  const [userFilter, setUserFilter] = useState('all'); // 'all' | 'black' | 'blocked'
  const [openUser, setOpenUser] = useState(null);      // 펼쳐진 회원 이메일
  const [uMemo, setUMemo] = useState('');
  const [uReason, setUReason] = useState('');
  const [uContact, setUContact] = useState('');
  const [uPhone, setUPhone] = useState('');
  const toggleUserRow = (u) => {
    if (openUser === u.email) { setOpenUser(null); return; }
    setOpenUser(u.email);
    setUMemo(u.memo || ''); setUReason(u.blackReason || '');
    setUPhone(u.phone || '');
    // 블랙리스트 연락처 칸: 저장된 값이 없으면 회원 전화번호를 미리 채움
    setUContact(u.blackContact || u.phone || '');
  };
  const saveUserMemo = (u) => onUpdateUser && onUpdateUser(u.email, { memo: uMemo.trim() });
  const saveUserPhone = (u) => onUpdateUser && onUpdateUser(u.email, { phone: uPhone.trim() });
  // 비회원 블랙리스트 직접 등록 (타 렌탈샵 공유 명단 등 — 회원 가입 여부와 무관)
  const isManualEntry = (u) => String(u.email || '').endsWith('@blacklist.local');
  const [manualOpen, setManualOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mReason, setMReason] = useState('');
  const addManualBlack = () => {
    if (!mName.trim() && normPhone(mPhone).length < 8) { alert('이름 또는 연락처를 입력해 주세요.'); return; }
    const em = `manual_${Date.now()}@blacklist.local`;
    onUpdateUser && onUpdateUser(em, {
      name: mName.trim(), phone: mPhone.trim(),
      blacklisted: true, blackReason: mReason.trim(), blackContact: mPhone.trim(),
      blackAt: new Date().toISOString().slice(0, 10),
    });
    setMName(''); setMPhone(''); setMReason(''); // 입력칸 비우고 폼 유지 → 연속 등록
  };
  const addBlacklist = (u) => {
    if (!confirm(`${u.name || u.email}님을 블랙리스트에 등록할까요?\n(경고 표시용 — 로그인까지 막으려면 "로그인 차단"을 따로 눌러주세요)`)) return;
    onUpdateUser && onUpdateUser(u.email, {
      blacklisted: true, blackReason: uReason.trim(), blackContact: uContact.trim(),
      blackAt: new Date().toISOString().slice(0, 10),
    });
  };
  const removeBlacklist = (u) => {
    if (!confirm(`${u.name || u.email}님을 블랙리스트에서 해제할까요?`)) return;
    onUpdateUser && onUpdateUser(u.email, { blacklisted: false });
  };
  // 로그인 차단 (블랙리스트와 별개로 동작)
  const toggleLoginBlock = (u) => {
    if (u.loginBlocked) {
      if (!confirm(`${u.name || u.email}님의 로그인 차단을 해제할까요?`)) return;
      onUpdateUser && onUpdateUser(u.email, { loginBlocked: false });
    } else {
      if (!confirm(`${u.name || u.email}님의 로그인을 차단할까요?\n차단하면 이 계정으로 로그인할 수 없습니다.`)) return;
      onUpdateUser && onUpdateUser(u.email, { loginBlocked: true, blockAt: new Date().toISOString().slice(0, 10) });
    }
  };
  // 문의의 성함 또는 연락처가 블랙리스트 회원과 일치하면 경고 표시용
  const normPhone = (s) => String(s || '').replace(/\D/g, '');
  // ── 고객 목록 (회원 고객 + 비회원 고객) ──
  // 회원: 문의의 회원 이메일 또는 같은 연락처로 문의를 연결합니다.
  // 비회원: 가입 없이 문의한 고객을 연락처(없으면 이름) 기준으로 묶어 목록에 함께 보여줍니다.
  const isGuest = (u) => !!u._guest || isManualEntry(u);
  const ordersOf = (u) => {
    const ph = normPhone(u.phone || u.blackContact);
    const em = String(u.email || '').toLowerCase();
    return orders.filter(o =>
      (!u._guest && em && String(o.userEmail || '').toLowerCase() === em)
      || (ph.length >= 8 && normPhone(o.contact) === ph)
      || (u._guestName && String(o.name || '').trim() === u._guestName && normPhone(o.contact).length < 8));
  };
  const guestCustomers = (() => {
    const known = new Set(allUsers.flatMap(u => [normPhone(u.phone), normPhone(u.blackContact)]).filter(p => p.length >= 8));
    const memberEmails = new Set(allUsers.filter(u => !isManualEntry(u)).map(u => String(u.email || '').toLowerCase()));
    const map = new Map();
    orders.forEach(o => {
      if (o.userEmail && memberEmails.has(String(o.userEmail).toLowerCase())) return;
      const ph = normPhone(o.contact);
      if (ph.length >= 8 && known.has(ph)) return;
      const name = String(o.name || '').trim();
      const key = ph.length >= 8 ? 'p' + ph : (name ? 'n' + name : '');
      if (!key) return;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { email: 'guest:' + key, name: name || '(이름 없음)', phone: ph.length >= 8 ? formatPhone(ph) : '',
          joinedAt: o.date || '', _guest: true, _guestName: ph.length >= 8 ? '' : name });
      } else {
        if (name) prev.name = name; // 가장 최근 문의의 이름을 대표로
        if (o.date && (!prev.joinedAt || o.date < prev.joinedAt)) prev.joinedAt = o.date; // 첫 문의일
      }
    });
    return [...map.values()];
  })();
  const customers = [...allUsers, ...guestCustomers];
  const guestCount = customers.filter(isGuest).length;
  // 문의 → 고객 연결 (회원 연결을 우선). 문의 관리에서 회원/비회원 표시와 이전 계약내역에 사용
  const customerByOrder = (() => {
    const m = new Map();
    customers.forEach(u => {
      const member = !isGuest(u);
      ordersOf(u).forEach(o => {
        const cur = m.get(o.id);
        if (!cur || (member && isGuest(cur))) m.set(o.id, u);
      });
    });
    return m;
  })();
  // 신규 문의: 같은 성함 + 같은 연락처로 '완료'된 문의가 하나도 없으면 신규 고객으로 봅니다.
  const doneKeys = useMemo(() => new Set(orders
    .filter(o => !o.deleted && o.status === 'completed')
    .map(o => String(o.name || '').trim() + '|' + normPhone(o.contact))), [orders]);
  const isNewOrder = (o) => o.type !== 'extra' && !doneKeys.has(String(o.name || '').trim() + '|' + normPhone(o.contact));
  const stLabelOf = (st) => st==='accepted' ? '수락' : st==='rejected' ? '거절' : st==='completed' ? '완료' : st==='modified' ? '수정' : '대기';
  // 이전 계약내역 (렌탈일 최근순). 누르면 문의 관리에서 해당 접수번호로 바로 검색합니다.
  const historyBlock = (u) => {
    const hs = ordersOf(u).slice().sort((a, b) => String(b.startDate || b.date || '').localeCompare(String(a.startDate || a.date || '')));
    const done = hs.filter(o => ['accepted', 'completed'].includes(o.status || 'pending'));
    return (
      <div>
        <div className="text-[12px] font-bold text-ink mb-1.5">
          이전 계약내역 <span className="font-normal text-muted">
            {hs.length ? `문의 ${hs.length}건 · 수락+완료 ${done.length}건 · 합계 ${won(done.reduce((a, o) => a + orderAmount(o), 0))}` : '(연결된 문의가 없습니다)'}
          </span>
        </div>
        {hs.length > 0 && (
          <div className="border border-line divide-y divide-line max-h-[260px] overflow-y-auto">
            {hs.map(o => (
              <button key={o.id} onClick={() => { setTab('order'); setOrderFilter('all'); setRangeFrom(''); setRangeTo(''); setOrderQuery('#' + (o.refNo || o.id)); }}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[12px] hover:bg-[#F7F7F7]">
                <span className="font-mono font-bold shrink-0">#{o.refNo || o.id}</span>
                <span className="font-mono text-muted shrink-0">{o.startDate ? `${o.startDate}${o.returnDate && o.returnDate !== o.startDate ? ' ~ ' + o.returnDate : ''}` : o.date}</span>
                <span className="flex-1 min-w-0 truncate">{o.type === 'extra' ? (o.gear || '추가장비') : (o.items || []).map(it => it.name).filter(Boolean).join(', ')}</span>
                <span className="shrink-0 text-muted">{stLabelOf(o.status || 'pending')}</span>
                <span className="font-mono shrink-0">{won(orderAmount(o))}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };
  const blackMatch = (o) => allUsers.some(u => {
    if (!u.blacklisted) return false;
    const phones = [u.blackContact, u.phone].map(normPhone).filter(p => p.length >= 8);
    return (u.name && o.name && u.name.trim() === String(o.name).trim())
      || phones.some(p => p === normPhone(o.contact));
  });

  // ── 콘텐츠 임시(draft) 상태: 저장 버튼을 눌러야 실제 반영 ──
  const [draft, setDraft] = useState({ homeBanner, eventBanners, brands, works, discounts, notices, sets, bestIds });
  // 외부 데이터가 바뀌면(클라우드 로드 등) draft 동기화
  useEffect(() => { setDraft({ homeBanner, eventBanners, brands, works, discounts, notices, sets, bestIds }); },
    [homeBanner, eventBanners, brands, works, discounts, notices, sets, bestIds]);

  // draft 변경 여부
  const dirty = JSON.stringify(draft) !== JSON.stringify({ homeBanner, eventBanners, brands, works, discounts, notices, sets, bestIds });
  const [savedFlash, setSavedFlash] = useState(false);

  const saveDraft = () => {
    setHomeBanner(draft.homeBanner);
    setEventBanners(draft.eventBanners);
    setBrands(draft.brands);
    setWorks(draft.works);
    setDiscounts(draft.discounts);
    setNotices(draft.notices);
    setSets(draft.sets);
    setBestIds(draft.bestIds);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2000);
  };
  const resetDraft = () => setDraft({ homeBanner, eventBanners, brands, works, discounts, notices, sets, bestIds });

  // 콘텐츠 탭에서 쓰는 draft 기반 값·setter (실제 setter 대신 사용)
  const dHomeBanner = draft.homeBanner, setDHomeBanner = (fn) => setDraft(d => ({ ...d, homeBanner: typeof fn==='function'?fn(d.homeBanner):fn }));
  const dEventBanners = draft.eventBanners, setDEventBanners = (fn) => setDraft(d => ({ ...d, eventBanners: typeof fn==='function'?fn(d.eventBanners):fn }));
  const dBrands = draft.brands, setDBrands = (fn) => setDraft(d => ({ ...d, brands: typeof fn==='function'?fn(d.brands):fn }));
  const dWorks = draft.works, setDWorks = (fn) => setDraft(d => ({ ...d, works: typeof fn==='function'?fn(d.works):fn }));
  const dDiscounts = draft.discounts, setDDiscounts = (fn) => setDraft(d => ({ ...d, discounts: typeof fn==='function'?fn(d.discounts):fn }));
  const dNotices = draft.notices, setDNotices = (fn) => setDraft(d => ({ ...d, notices: typeof fn==='function'?fn(d.notices):fn }));
  const dSets = draft.sets, setDSets = (fn) => setDraft(d => ({ ...d, sets: typeof fn==='function'?fn(d.sets):fn }));
  const dBestIds = draft.bestIds, setDBestIds = (fn) => setDraft(d => ({ ...d, bestIds: typeof fn==='function'?fn(d.bestIds):fn }));

  // 콘텐츠 탭인지 (저장 바 노출용)
  const CONTENT_TABS = ['home','event','brand','works','discount','notice','set','best'];

  const blank = { name:'', cat:'cam', sub:'', price:0, stock:1, imageUrl:'', specs:[''] };
  const startNew = () => setEditing({ ...blank, _new:true });
  const startEdit = (item) => setEditing({ ...item, specs:[...(item.specs || [])] });

  const saveItem = (form) => {
    const clean = {
      name: form.name.trim(), cat: form.cat, sub: form.sub.trim(),
      price: Math.max(0, parseInt(form.price)||0), stock: Math.max(0, parseInt(form.stock)||0),
      specs: form.specs.map(s=>s.trim()).filter(Boolean),
      imageUrl: form.imageUrl || '',
      bookable: form.bookable !== false,
    };
    if (!clean.name) return;
    if (form._new) {
      const id = 'x' + Date.now().toString().slice(-6);
      setEquipment(prev => [...prev, { id, ...clean }]);
    } else {
      setEquipment(prev => prev.map(e => e.id === form.id ? { ...e, ...clean } : e));
    }
    setEditing(null);
  };
  const delItem = (id) => { if (confirm('이 장비를 삭제할까요?')) setEquipment(prev => prev.filter(e => e.id !== id)); };

  // 현재 화면 필터에 맞는 장비인지
  const gearMatch = (e) => (gearCat==='all' || e.cat===gearCat)
    && (gearQuery==='' || e.name.toLowerCase().includes(gearQuery.toLowerCase()) || (e.sub||'').includes(gearQuery));
  const visibleGear = equipment.filter(gearMatch);
  // 장비 순서 이동: 화면에 보이는 이웃과 위치를 맞바꿔 전체 배열에 반영
  const moveGear = (id, dir) => setEquipment(prev => {
    const visible = prev.filter(gearMatch);
    const vIdx = visible.findIndex(e => e.id === id);
    const neighbor = visible[vIdx + dir];
    if (!neighbor) return prev;
    const a = prev.findIndex(e => e.id === id);
    const b = prev.findIndex(e => e.id === neighbor.id);
    const arr = [...prev];
    [arr[a], arr[b]] = [arr[b], arr[a]];
    return arr;
  });
  // 마우스로 끌어 놓기: 끌던 장비를 놓은 장비 자리로 옮깁니다 (아래로 끌면 그 뒤, 위로 끌면 그 앞)
  const moveGearTo = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    setEquipment(prev => {
      const a = prev.findIndex(e => e.id === fromId);
      const b = prev.findIndex(e => e.id === toId);
      if (a < 0 || b < 0) return prev;
      const arr = [...prev];
      const [moved] = arr.splice(a, 1);
      const t = arr.findIndex(e => e.id === toId);
      arr.splice(a < b ? t + 1 : t, 0, moved);
      return arr;
    });
  };
  // 지금 보이는 장비(카테고리·검색 기준)를 가격 높은순으로 다시 배치. 다른 장비 자리는 그대로
  const sortVisibleByPrice = () => {
    if (!confirm(`지금 보이는 장비 ${visibleGear.length}개를 가격 높은순으로 다시 배치할까요?\n홈페이지 장비 목록의 기본 순서도 이 순서로 바뀝니다.`)) return;
    setEquipment(prev => {
      const idx = [];
      prev.forEach((e, i) => { if (gearMatch(e)) idx.push(i); });
      const sorted = idx.map(i => prev[i]).sort((x, y) => (parseInt(y.price) || 0) - (parseInt(x.price) || 0));
      const arr = [...prev];
      idx.forEach((i, k) => { arr[i] = sorted[k]; });
      return arr;
    });
  };
  const resetAll = () => { if (confirm('장비 목록을 기본값으로 초기화할까요? (등록·수정 내역이 사라집니다)')) setEquipment(DEFAULT_EQUIPMENT); };

  const totalStock = equipment.reduce((a,e)=>a+e.stock,0);

  const tabs = [
    { id:'dash',  label:'대시보드' },
    { id:'gear',  label:`장비 관리 · ${equipment.length}` },
    { id:'category', label:`카테고리 · ${(categories||[]).length}` },
    { id:'order', label:(() => {
      const pend = orders.filter(o => !o.deleted && (o.status||'pending')==='pending');
      const fresh = pend.filter(isNewOrder).length;
      const extra = [pend.length && `대기 ${pend.length}`, fresh && `신규 ${fresh}`].filter(Boolean).join(' · ');
      return `문의 관리 · ${orders.length}${extra ? ` (${extra})` : ''}`;
    })() },
    { id:'user',  label:`회원 관리 · ${users.length}${blackCount ? ` (블랙 ${blackCount})` : ''}` },
    { id:'set',   label:`세트 상품 · ${dSets.length}` },
    { id:'best',  label:`베스트 · ${dBestIds.length}` },
    { id:'discount', label:`할인 이벤트 · ${dDiscounts.length}` },
    { id:'_sep',  label:'— 화면 콘텐츠' },
    { id:'home',  label:'홈 배너' },
    { id:'event', label:`이벤트 배너 · ${dEventBanners.length}` },
    { id:'brand', label:`제조사 · ${dBrands.length}` },
    { id:'works', label:`촬영 영상 · ${dWorks.length}` },
    { id:'notice', label:`팝업 공지 · ${dNotices.length}` },
  ];

  return (
    <section className="pt-28 md:pt-36 px-6 md:px-10 max-w-[1400px] mx-auto pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <div className="font-mono text-[12px] uppercase tracking-[0.2em] text-muted mb-2">— 관리자</div>
          <h1 className="font-display font-bold text-4xl md:text-6xl leading-none">관리자</h1>
        </div>
        <button onClick={onExit} className="text-[13px] tracking-tight border border-ink px-4 py-2 hover-lift">사이트로 나가기</button>
      </div>

      {/* 탭 */}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-6 mb-8">
        {tabs.map(t => (
          t.id === '_sep'
            ? <span key={t.id} className="w-full md:w-auto md:ml-2 font-mono text-[11px] uppercase tracking-wider text-muted/70 md:border-l md:border-line md:pl-3">{t.label}</span>
            : <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-[13px] tracking-tight border ${tab===t.id ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                {t.label}
              </button>
        ))}
      </div>

      {/* 대시보드 */}
      {tab==='dash' && (
        <div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-line">
          {[
            { k:'총 장비', v:`${equipment.length}종`, to:'gear', cat:'all' },
            { k:'총 수량', v:`${totalStock}대`, to:'gear', cat:'all' },
            { k:'문의 건수', v:`${orders.length}건`, to:'order' },
            { k:`당월 수입 (${thisMonthLabel})`, v:won(sumMonth), to:'order' },
            { k:'가입 회원', v:`${users.length}명`, to:'user' },
            { k:'세트 상품', v:`${sets.length}종`, to:'set' },
            ...CATEGORIES.map(c => ({ k:c.label, v:`${equipment.filter(e=>e.cat===c.id).length}종`, to:'gear', cat:c.id })),
          ].map((s,i) => (
            <button key={i}
              onClick={() => { setTab(s.to); if (s.to==='gear') setGearCat(s.cat || 'all'); }}
              className="group bg-bg p-5 md:p-6 text-left hover:bg-[#F7F7F7] transition-colors">
              <div className="flex items-center justify-between mb-2">
                <div className="text-[14px] md:text-[15px] tracking-tight text-muted">{s.k}</div>
                <Ico.arrow className="w-4 h-4 text-muted/30 group-hover:text-ink transition-all group-hover:translate-x-0.5"/>
              </div>
              <div className="font-display text-2xl md:text-3xl leading-none">{s.v}</div>
            </button>
          ))}
          </div>
          {/* 대여 일정 캘린더 */}
          <div className="mt-10">
            <div className="font-mono text-[12px] uppercase tracking-[0.2em] text-muted mb-3">— 대여 일정</div>
            <h2 className="font-display text-2xl md:text-3xl leading-none mb-5">대여 일정</h2>

            {/* 캘린더 공유 링크 (노션 임베드 등) */}
            <div className="border border-line p-4 md:p-5 mb-5">
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="font-mono text-[12px] uppercase tracking-wider text-muted">캘린더 공유 링크</span>
                <button onClick={() => { if (confirm('링크를 재발급하면 기존 링크는 더 이상 열리지 않습니다. 노션 등에 다시 붙여넣어야 해요. 계속할까요?')) onRegenerateShareKey(); }}
                  className="text-[12px] text-muted hover:text-ink underline-grow">키 재발급</button>
              </div>
              {scheduleUrl ? (
                <>
                  <div className="flex gap-2">
                    <input readOnly value={scheduleUrl} onClick={e => e.target.select()}
                      className="flex-1 min-w-0 border border-line px-3 py-2.5 text-[13px] font-mono bg-[#FAFAFA] outline-none"/>
                    <button onClick={() => copyText(scheduleUrl).then(ok => { setShareCopied(ok); setTimeout(() => setShareCopied(false), 2000); })}
                      className="shrink-0 bg-ink text-bg px-4 py-2.5 text-[13px] hover-lift">
                      {shareCopied ? '복사됨 ✓' : '복사'}
                    </button>
                    <a href={scheduleUrl} target="_blank" rel="noopener noreferrer"
                      className="shrink-0 border border-line hover:border-ink px-4 py-2.5 text-[13px] inline-flex items-center">미리보기</a>
                  </div>
                  <p className="text-[12px] text-muted mt-2 leading-relaxed">
                    이 링크는 <span className="text-ink">로그인 없이</span> 대여 일정만 읽기 전용으로 보여줍니다(대여자·메모 포함). 노션에 임베드해 활용하세요.
                    링크를 아는 사람은 누구나 볼 수 있으니, 외부에 유출되면 <span className="text-ink">키 재발급</span>으로 차단하세요.
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-muted">링크를 준비 중입니다. 잠시 후 새로고침하면 표시됩니다.</p>
              )}
            </div>

            {/* 정산용 캘린더 링크 (공유 캘린더 + 장비 번호·금액·할인률) */}
            <SettleLinkPanel/>

            <RentalCalendar
              rentals={rentals} equipment={equipment} sets={sets}
              onAdd={addRentals} onRemove={removeRental} onUpdate={updateRentals}
              onOpenOrder={(ref) => { setTab('order'); setOrderFilter('all'); setRangeFrom(''); setRangeTo(''); setOrderQuery('#' + ref); window.scrollTo({ top: 0 }); }}/>
          </div>
        </div>
      )}

      {/* 장비 관리 */}
      {tab==='gear' && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setGearCat('all')}
                className={`px-3 py-1.5 text-[12px] tracking-tight border ${gearCat==='all' ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                전체 · {equipment.length}
              </button>
              {CATEGORIES.map(c => {
                const n = equipment.filter(e => e.cat === c.id).length;
                return (
                  <button key={c.id} onClick={() => setGearCat(c.id)}
                    className={`px-3 py-1.5 text-[12px] tracking-tight border ${gearCat===c.id ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                    {c.label} · {n}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2 w-full md:w-auto">
              <input value={gearQuery} onChange={e => setGearQuery(e.target.value)} placeholder="장비명 검색"
                className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-transparent flex-1 md:flex-none md:w-40 min-w-0"/>
              <button onClick={sortVisibleByPrice} disabled={visibleGear.length < 2}
                className="text-[13px] tracking-tight border border-line hover:border-ink px-4 py-2 shrink-0 disabled:opacity-40">가격 높은순 정렬</button>
              <button onClick={resetAll} className="text-[13px] tracking-tight border border-line hover:border-ink px-4 py-2 shrink-0">초기화</button>
              <button onClick={startNew} className="text-[13px] tracking-tight bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 장비 등록</button>
            </div>
          </div>
          <div className="border border-line divide-y divide-line">
            {visibleGear.map((e, vi) => (
              <div key={e.id} onClick={() => setViewing(e)}
                draggable
                onDragStart={(ev) => { setDragGearId(e.id); ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', e.id); } catch (x) {} }}
                onDragOver={(ev) => { if (!dragGearId) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (overGearId !== e.id) setOverGearId(e.id); }}
                onDrop={(ev) => { ev.preventDefault(); moveGearTo(dragGearId, e.id); setDragGearId(null); setOverGearId(null); }}
                onDragEnd={() => { setDragGearId(null); setOverGearId(null); }}
                className={`flex items-center gap-2 md:gap-4 px-3 md:px-4 py-3 hover:bg-[#F7F7F7] cursor-pointer
                  ${dragGearId === e.id ? 'opacity-40' : ''}
                  ${overGearId === e.id && dragGearId && dragGearId !== e.id ? 'bg-[#F0F0F0] outline outline-2 outline-ink -outline-offset-2' : ''}`}>
                {/* 순서 이동: PC는 손잡이를 잡고 끌기, 휴대폰은 화살표 */}
                <span className="hidden md:flex shrink-0 text-muted cursor-grab active:cursor-grabbing" title="끌어서 순서 바꾸기" onClick={(ev) => ev.stopPropagation()}>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
                </span>
                <div className="flex flex-col shrink-0 md:hidden">
                  <button onClick={(ev) => { ev.stopPropagation(); moveGear(e.id, -1); }} disabled={vi===0}
                    className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed leading-none" aria-label="위로">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 15l6-6 6 6"/></svg>
                  </button>
                  <button onClick={(ev) => { ev.stopPropagation(); moveGear(e.id, 1); }} disabled={vi===visibleGear.length-1}
                    className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed leading-none" aria-label="아래로">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 9l6 6 6-6"/></svg>
                  </button>
                </div>
                <span className="hidden md:block font-mono text-[11px] text-muted w-16 shrink-0">#{e.id.toUpperCase()}</span>
                <span className="font-mono text-[11px] text-muted w-12 md:w-20 shrink-0 uppercase">{CATEGORIES.find(c=>c.id===e.cat)?.label}</span>
                <span className={`flex-1 min-w-0 ${e.hidden ? 'opacity-45' : ''}`}>
                  <span className="text-[14px] truncate block underline-grow inline">{e.name}</span>
                  {e.hidden && <span className="ml-1.5 align-middle text-[10px] font-mono border border-line text-muted px-1.5 py-0.5">숨김</span>}
                  <span className="text-[12px] md:text-[13px] text-muted truncate block">{e.sub}</span>
                  <span className="md:hidden font-mono text-[12px] text-muted mt-0.5 block">{priceLabel(e.price)} · 수량 {e.stock}대</span>
                </span>
                <span className="hidden md:block font-mono text-[13px] font-bold w-24 text-right shrink-0">{priceLabel(e.price)}</span>
                <span className="hidden md:block font-mono text-[12px] text-muted w-12 text-right shrink-0">{e.stock}대</span>
                <div className="flex gap-1 shrink-0">
                  <button onClick={(ev) => { ev.stopPropagation(); setEquipment(prev => prev.map(x => x.id === e.id ? { ...x, hidden: !x.hidden } : x)); }}
                    className={`text-[12px] font-mono uppercase border px-2 py-1 ${e.hidden ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}
                    title={e.hidden ? '홈페이지에 다시 표시' : '홈페이지에서 숨기기 (관리자 페이지에서는 계속 보임)'}>
                    {e.hidden ? '표시' : '숨김'}
                  </button>
                  <button onClick={(ev) => { ev.stopPropagation(); startEdit(e); }} className="text-[12px] font-mono uppercase border border-line hover:border-ink px-2 py-1">수정</button>
                  <button onClick={(ev) => { ev.stopPropagation(); delItem(e.id); }} className="text-muted hover:text-ink p-1"><Ico.trash className="w-4 h-4"/></button>
                </div>
              </div>
            ))}
            {visibleGear.length === 0 && (
              <div className="px-4 py-12 text-center text-muted text-[14px]">{gearQuery ? '검색 결과가 없습니다.' : '이 카테고리에 등록된 장비가 없습니다.'}</div>
            )}
          </div>
          {visibleGear.length > 1 && (
            <p className="text-[12px] text-muted mt-2">PC에서는 장비 줄을 마우스로 잡고 원하는 자리에 끌어 놓으면 순서가 바뀌어요. (휴대폰은 ↑↓ 화살표) 바뀐 순서는 위 "저장" 없이 바로 반영됩니다.</p>
          )}
        </div>
      )}

      {/* 카테고리 관리 */}
      {tab==='category' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <p className="text-[13px] text-muted">장비 분류 카테고리를 관리합니다. 순서 변경·이름 수정·추가·삭제가 가능해요.</p>
            <button onClick={() => {
              const newId = 'cat_' + Date.now().toString().slice(-6);
              const nextCode = String((categories || []).length + 1).padStart(2, '0');
              setCategories([...(categories || []), { id: newId, label: '새 카테고리', en: '', code: nextCode }]);
            }} className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift shrink-0 inline-flex items-center gap-1.5">
              <Ico.plus className="w-3.5 h-3.5"/> 카테고리 추가
            </button>
          </div>

          {(categories || []).length === 0 ? (
            <div className="border border-line py-16 text-center text-muted text-[14px]">카테고리가 없습니다. 추가해 주세요.</div>
          ) : (
            <div className="space-y-2">
              {(categories || []).map((c, idx) => {
                const count = equipment.filter(e => e.cat === c.id).length;
                return (
                  <div key={c.id} className="border border-line p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    {/* 순서 */}
                    <div className="flex sm:flex-col gap-1 shrink-0">
                      <button onClick={() => {
                        if (idx === 0) return;
                        const arr = [...categories]; [arr[idx-1], arr[idx]] = [arr[idx], arr[idx-1]]; setCategories(arr);
                      }} disabled={idx===0} className="w-7 h-7 border border-line hover:border-ink disabled:opacity-30 text-[11px]">▲</button>
                      <button onClick={() => {
                        if (idx === categories.length-1) return;
                        const arr = [...categories]; [arr[idx+1], arr[idx]] = [arr[idx], arr[idx+1]]; setCategories(arr);
                      }} disabled={idx===categories.length-1} className="w-7 h-7 border border-line hover:border-ink disabled:opacity-30 text-[11px]">▼</button>
                    </div>
                    {/* 코드 */}
                    <div className="shrink-0">
                      <label className="font-mono text-[10px] text-muted block mb-1">코드</label>
                      <input value={c.code || ''} onChange={e => {
                        const arr = [...categories]; arr[idx] = { ...c, code: e.target.value }; setCategories(arr);
                      }} className="w-14 border border-line focus:border-ink outline-none px-2 py-1.5 text-[13px] bg-transparent font-mono"/>
                    </div>
                    {/* 이름(한글) */}
                    <div className="flex-1 min-w-0">
                      <label className="font-mono text-[10px] text-muted block mb-1">이름 (한글)</label>
                      <input value={c.label || ''} onChange={e => {
                        const arr = [...categories]; arr[idx] = { ...c, label: e.target.value }; setCategories(arr);
                      }} className="w-full border border-line focus:border-ink outline-none px-2 py-1.5 text-[13px] bg-transparent"/>
                    </div>
                    {/* 영문 */}
                    <div className="flex-1 min-w-0">
                      <label className="font-mono text-[10px] text-muted block mb-1">영문 (선택)</label>
                      <input value={c.en || ''} onChange={e => {
                        const arr = [...categories]; arr[idx] = { ...c, en: e.target.value }; setCategories(arr);
                      }} placeholder="Cameras" className="w-full border border-line focus:border-ink outline-none px-2 py-1.5 text-[13px] bg-transparent"/>
                    </div>
                    {/* 장비 수 + 삭제 */}
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-[12px] text-muted whitespace-nowrap">{count}종</span>
                      <button onClick={() => {
                        if (count > 0) { alert(`이 카테고리에 장비 ${count}개가 있어요. 먼저 장비를 다른 카테고리로 옮기거나 삭제해 주세요.`); return; }
                        if (confirm(`'${c.label}' 카테고리를 삭제할까요?`)) setCategories(categories.filter(x => x.id !== c.id));
                      }} className="text-muted hover:text-red-500 p-1.5"><Ico.trash className="w-4 h-4"/></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[12px] text-muted mt-4">※ 장비가 들어있는 카테고리는 삭제할 수 없어요. 변경 즉시 저장되며 사이트 전체에 반영됩니다.</p>
        </div>
      )}

      {/* 문의 관리 */}
      {tab==='order' && (
        orders.length === 0 ? (
          <div className="border border-line py-20 text-center text-muted">접수된 문의가 없습니다.</div>
        ) : (
          <div>
            {/* 상태별 합산 금액 (할인·VAT 반영 최종 금액 기준) */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-line border border-line mb-4">
              <div className="bg-bg p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-muted mb-1">총 수입 (수락+완료)</div>
                <div className="font-display text-xl md:text-2xl font-bold leading-none">{won(sumConfirmed)}</div>
              </div>
              <div className="bg-bg p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-muted mb-1">당월 수입 ({thisMonthLabel} 렌탈)</div>
                <div className="font-display text-xl md:text-2xl font-bold leading-none">{won(sumMonth)}</div>
              </div>
              <div className="bg-bg p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-muted mb-1">대기 금액</div>
                <div className="font-display text-xl md:text-2xl leading-none">{won(sumPending)}</div>
              </div>
              <div className="bg-bg p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-muted mb-1">대기+수락+완료 합산</div>
                <div className="font-display text-xl md:text-2xl leading-none">{won(sumActive)}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 justify-between items-center mb-4">
              <div className="flex flex-wrap gap-1.5">
                {[['all','전체'],['pending','대기'],['accepted','수락'],['rejected','거절'],['modified','수정'],['completed','완료']].map(([k,label]) => (
                  <button key={k} onClick={() => setOrderFilter(k)}
                    className={`text-[12px] px-3 py-1.5 border ${orderFilter===k ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                    {label}{k!=='all' && ` · ${orders.filter(o => (o.status||'pending')===k).length}`}
                  </button>
                ))}
                {/* 장비이슈: 장비 고장 · 분실 · 수리중으로 표시한 문의만 따로 (상태와 상관없이) */}
                <div className="relative">
                  <button onClick={() => setIssueMenu(v => !v)}
                    className={`text-[12px] px-3 py-1.5 border inline-flex items-center gap-1.5 ${orderFilter.startsWith('issue') || issueMenu ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                    장비이슈{orderFilter.startsWith('issue:') ? ` · ${issueLabel(orderFilter.slice(6))}` : ` · ${orders.filter(o => o.issue).length}`}
                    <svg className={`w-3 h-3 transition-transform ${issueMenu ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6"/></svg>
                  </button>
                  {issueMenu && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setIssueMenu(false)}/>
                      <div className="absolute left-0 top-full mt-2 z-40 w-[230px] bg-bg border border-line rounded-xl shadow-lg">
                        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                          <span className="text-[14px] font-bold">장비이슈</span>
                          <button onClick={() => setIssueMenu(false)} aria-label="닫기" className="p-1 text-muted hover:text-ink"><Ico.close className="w-4 h-4"/></button>
                        </div>
                        <div className="p-2">
                          {[{ id: '', label: '전체 이슈' }, ...ISSUE_TYPES].map(t => {
                            const k = t.id ? `issue:${t.id}` : 'issue';
                            const n = orders.filter(o => o.issue && (!t.id || (o.issue.type || 'repair') === t.id)).length;
                            return (
                              <button key={k} onClick={() => { setOrderFilter(k); setIssueMenu(false); }}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13px] text-left ${orderFilter === k ? 'bg-[#F1F1F1] font-bold' : 'hover:bg-[#F6F6F6]'}`}>
                                {t.id ? <IssueIcon type={t.id}/> : <span className="w-4"/>}
                                <span className="flex-1">{t.label}</span>
                                <span className="font-mono text-[11px] text-muted">{n}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="inline-flex border border-line shrink-0">
                  {[['recent', '최신 문의순'], ['rental', '렌탈일 빠른순 ↑'], ['rentalDesc', '렌탈일 최신순 ↓']].map(([v, label]) => (
                    <button key={v} onClick={() => changeOrderSort(v)}
                      className={`text-[12px] px-3 py-2 ${orderSort === v ? 'bg-ink text-bg' : 'hover:bg-[#F4F4F4]'}`}>{label}</button>
                  ))}
                </div>
                <input value={orderQuery} onChange={e => setOrderQuery(e.target.value)} placeholder="접수번호·이름·연락처·장비명 검색"
                  className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-transparent flex-1 sm:flex-none sm:w-56"/>
              </div>
            </div>
            {/* 기간 필터: 렌탈 기간이 이 범위와 겹치는 문의만 (예: 12/2 ~ 12/6) */}
            <div className="flex flex-wrap items-center gap-2 mb-4 text-[12px]">
              <span className="font-bold text-ink">렌탈 기간</span>
              <input type="date" value={rangeFrom} onChange={e => setRangeFrom(e.target.value)}
                className="text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg font-mono"/>
              <span className="text-muted">~</span>
              <input type="date" value={rangeTo} min={rangeFrom || undefined} onChange={e => setRangeTo(e.target.value)}
                className="text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg font-mono"/>
              {(rangeFrom || rangeTo) && (
                <button onClick={() => { setRangeFrom(''); setRangeTo(''); }} className="border border-line hover:border-ink px-3 py-1.5">기간 초기화</button>
              )}
              <span className="text-muted">하루만 보려면 두 칸에 같은 날짜를 넣으세요.</span>
            </div>
            {(() => {
              const isRefQuery = orderQuery.trim().startsWith('#');
              const q = orderQuery.toLowerCase().trim().replace('#','');
              const qDigits = normPhone(q);
              const list = orders.slice().reverse().filter(o => {
                const st = o.status || 'pending';
                if (orderFilter === 'issue') { if (!o.issue) return false; }
                else if (orderFilter.startsWith('issue:')) { if (!o.issue || (o.issue.type || 'repair') !== orderFilter.slice(6)) return false; }
                else if (orderFilter !== 'all' && st !== orderFilter) return false;
                if (rangeFrom || rangeTo) {
                  if (!o.startDate) return false;
                  const s0 = o.startDate, e0 = o.returnDate || o.startDate;
                  if (rangeTo && s0 > rangeTo) return false;
                  if (rangeFrom && e0 < rangeFrom) return false;
                }
                if (q === '') return true;
                if (String(o.refNo||'').includes(q)) return true;
                if (isRefQuery) return false; // '#번호'로 찾을 땐 접수번호만
                if (String(o.id).toLowerCase().includes(q)) return true;
                if ((o.name || '').toLowerCase().includes(q)) return true;
                if (qDigits.length >= 4 && normPhone(o.contact).includes(qDigits)) return true;
                if (o.gear && o.gear.toLowerCase().includes(q)) return true;
                return (o.items||[]).some(it => (it.name||'').toLowerCase().includes(q));
              });
              // 렌탈일순: 전체를 렌탈 시작일 날짜순(이른 날짜가 위)으로 한 방향 정렬.
              // 같은 날은 이른 시간부터, 렌탈일 없는 문의는 맨 뒤.
              if (orderSort === 'recent') {
                // 최신 문의순: 접수 시각(없으면 접수일) 최근이 위, 같으면 접수번호 큰 것이 위
                const at = (o) => String(o.createdAt || o.date || '');
                list.sort((a, b) => at(b).localeCompare(at(a)) || ((b.refNo || 0) - (a.refNo || 0)));
              }
              // 렌탈일순: 빠른순(이른 날짜가 위) / 최신순(늦은 날짜가 위). 렌탈일 없는 문의는 어느 쪽이든 맨 뒤.
              const byRental = orderSort === 'rental' || orderSort === 'rentalDesc';
              if (byRental) {
                const dir = orderSort === 'rentalDesc' ? -1 : 1;
                list.sort((a, b) => {
                  if (!a.startDate || !b.startDate) return (a.startDate ? 0 : 1) - (b.startDate ? 0 : 1);
                  return dir * (a.startDate.localeCompare(b.startDate)
                    || String(a.startTime || '').localeCompare(String(b.startTime || '')));
                });
              }
              if (list.length === 0) return <div className="border border-line py-16 text-center text-muted text-[14px]">해당하는 문의가 없습니다.</div>;
              const filtered = q !== '' || rangeFrom || rangeTo;
              const listDone = list.filter(o => ['accepted', 'completed'].includes(o.status || 'pending'));
              const summary = filtered && (
                <div key="summary" className="border border-ink bg-[#F7F7F7] px-4 py-2.5 text-[13px] flex flex-wrap gap-x-4 gap-y-1">
                  <span><b>{list.length}건</b> 검색됨</span>
                  <span>수락+완료 <b>{listDone.length}건</b> · 합계 <b>{won(listDone.reduce((a, o) => a + orderAmount(o), 0))}</b></span>
                  {(rangeFrom || rangeTo) && <span className="text-muted font-mono">{rangeFrom || '처음'} ~ {rangeTo || '끝'}</span>}
                </div>
              );
              const stBadge = (st) => st==='accepted' ? 'bg-ink text-bg'
                : st==='rejected' ? 'bg-line text-muted line-through'
                : st==='completed' ? 'bg-green-600 text-white'
                : st==='modified' ? 'border border-amber-500 text-amber-600'
                : 'border border-ink text-ink';
              const stLabel = (st) => st==='accepted' ? '수락됨' : st==='rejected' ? '거절됨'
                : st==='completed' ? '완료됨' : st==='modified' ? '수정됨' : '대기 중';
              return (
                <div className="space-y-3">
                  {summary}
                  {list.flatMap((o, idx) => {
                    // 렌탈일순: 렌탈일 없는 문의가 시작되는 곳에만 구분 제목
                    let head = null;
                    if (byRental && !o.startDate && (idx === 0 || list[idx - 1].startDate)) {
                      head = (
                        <div key="sec-nodate" className={`font-mono text-[12px] font-bold text-ink border-b-2 border-ink pb-1 ${idx ? 'pt-4' : ''}`}>렌탈일 없음</div>
                      );
                    }
                    const st = o.status || 'pending';
                    const clash = clashes.get(o.id);
                    const sideCls = (lvl) => lvl === 'conflict' ? 'text-red-600 font-bold' : lvl === 'risk' ? 'text-orange-500 font-bold' : '';
                    // 헤더 금액도 할인 반영된 재계산 값으로 표시
                    const headTotal = o.type === 'extra' ? (o.total || 0) : orderPrice(o).total;
                    return [head, (
                    <div key={o.id} className={`border p-5 ${st==='pending' ? 'border-ink' : 'border-line'}`}>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {clash && (
                              <span title={clash.level === 'conflict' ? '충돌' : '위험'}
                                className={`inline-block w-3 h-3 rounded-full shrink-0 ${clash.level === 'conflict' ? 'bg-red-600' : 'bg-orange-500'}`}/>
                            )}
                            <span className="font-display text-lg font-bold">#{o.refNo || o.id}{o.name ? '-' : ''}</span>
                            {o.name && (
                              <button type="button" onClick={() => setHistoryOpen(h => h === o.id ? null : o.id)}
                                title="이전 계약내역 보기"
                                className="text-[15px] font-bold underline decoration-dotted underline-offset-4 hover:decoration-solid">
                                {o.name}
                              </button>
                            )}
                            {(() => {
                              const c = customerByOrder.get(o.id);
                              const member = c ? !isGuest(c) : false;
                              return (
                                <span className={`text-[11px] font-mono px-2 py-0.5 ${member ? 'bg-ink text-white' : 'border border-ink text-ink'}`}>
                                  {member ? '회원' : '비회원'}
                                </span>
                              );
                            })()}
                            {isNewOrder(o) && (
                              <span title="같은 성함·연락처로 완료된 문의가 없는 첫 고객"
                                className="text-[11px] font-bold px-2 py-0.5 bg-[#2563EB] text-white">신규</span>
                            )}
                            <span className={`text-[11px] font-mono px-2 py-0.5 ${stBadge(st)}`}>{stLabel(st)}</span>
                            <span className="text-[11px] font-mono px-2 py-0.5 border border-line text-muted">{o.type==='extra' ? '추가장비' : '대여'}</span>
                            {o.issue && (
                              <span className={`text-[11px] font-bold px-2 py-0.5 inline-flex items-center gap-1 text-white ${(o.issue.type || 'repair') === 'repair' ? 'bg-amber-500' : 'bg-red-700'}`}>
                                <IssueIcon type={o.issue.type || 'repair'} className="w-3 h-3"/>{issueLabel(o.issue.type || 'repair')}
                              </span>
                            )}
                            {blackMatch(o) && (
                              <span className="text-[11px] font-mono font-bold px-2 py-0.5 bg-red-600 text-white" title="성함 또는 연락처가 블랙리스트 회원과 일치합니다">⚠ 블랙리스트</span>
                            )}
                          </div>
                          <div className="font-mono text-[12px] text-muted mt-1">접수 {orderWhen(o)}</div>
                          {o.type !== 'extra' && (o.startDate || o.returnDate) && (
                            <div className="font-mono text-[12px] text-muted mt-0.5">
                              {o.startDate && <span>렌탈 <span className={sideCls(clash?.start)}>{o.startDate}{o.startTime ? ` ${o.startTime}` : ''}</span>{o.pickupBranch ? ` · ${branchName(o.pickupBranch)}` : ''}</span>}
                              {o.startDate && o.returnDate && <span className="mx-1.5">→</span>}
                              {o.returnDate && <span><span className={sideCls(clash?.end)}>반납 {o.returnDate}{o.returnTime ? ` ${o.returnTime}` : ''}</span>{o.returnBranch ? ` · ${branchName(o.returnBranch)}` : ''}</span>}
                            </div>
                          )}
                          {clash && (
                            <div className="text-[11.5px] mt-1 leading-snug">
                              {clash.reasons.map((r, k) => (
                                <div key={k} className={r.lvl === 'conflict' ? 'text-red-600' : 'text-orange-600'}>{r.lvl === 'conflict' ? '● 충돌' : '● 위험'} · {r.text}</div>
                              ))}
                            </div>
                          )}
                          {o.issue && (
                            <div className="text-[12px] mt-1 text-amber-700 bg-amber-50 border border-amber-300 px-2 py-1 inline-block">
                              {issueLabel(o.issue.type || 'repair')}{o.issue.note ? ` — ${o.issue.note}` : ''}
                            </div>
                          )}
                        </div>
                        {headTotal > 0 && <div className="font-mono text-[14px] font-bold shrink-0">{won(headTotal)}</div>}
                      </div>
                      {historyOpen === o.id && (
                        <div className="mb-4 p-3 bg-[#F7F7F7] border border-line">
                          {customerByOrder.get(o.id)
                            ? historyBlock(customerByOrder.get(o.id))
                            : <div className="text-[12px] text-muted">연락처가 없어 이전 계약내역을 찾을 수 없습니다.</div>}
                        </div>
                      )}

                      {/* 내용 */}
                      {o.type==='extra' ? (
                        <div className="text-[13px] space-y-1 mb-3">
                          <div><span className="text-muted">요청 장비:</span> {o.gear}</div>
                          {o.situation && <div><span className="text-muted">상황:</span> {o.situation}</div>}
                          {o.contact && <div><span className="text-muted">연락처:</span> {formatPhone(o.contact)}</div>}
                        </div>
                      ) : editOrderId === o.id && oDraft ? (
                        /* ── 편집 모드: 장비 목록 · 예약 날짜/시간 · 지점 ── */
                        <div className="border border-ink p-4 mb-3 bg-[#FAFAFA] space-y-4">
                          {/* 렌탈 / 반납 */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">렌탈 (픽업)</div>
                              <div className="flex gap-1.5 mb-1.5">
                                <input type="date" value={oDraft.startDate || ''} onChange={e => patchDraft({ startDate: e.target.value })}
                                  className="flex-1 min-w-0 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                                <input type="time" value={oDraft.startTime || ''} onChange={e => patchDraft({ startTime: e.target.value })}
                                  className="w-24 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                              </div>
                              <div className="flex gap-1.5">
                                {ACTIVE_BRANCHES.map(b => (
                                  <button key={b.id} onClick={() => patchDraft({ pickupBranch: b.id })}
                                    className={`flex-1 text-[12px] px-2 py-1.5 border ${oDraft.pickupBranch === b.id ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink bg-bg'}`}>
                                    {b.name}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">반납</div>
                              <div className="flex gap-1.5 mb-1.5">
                                <input type="date" value={oDraft.returnDate || ''} onChange={e => patchDraft({ returnDate: e.target.value })}
                                  className="flex-1 min-w-0 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                                <input type="time" value={oDraft.returnTime || ''} onChange={e => patchDraft({ returnTime: e.target.value })}
                                  className="w-24 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                              </div>
                              <div className="flex gap-1.5">
                                {ACTIVE_BRANCHES.map(b => (
                                  <button key={b.id} onClick={() => patchDraft({ returnBranch: b.id })}
                                    className={`flex-1 text-[12px] px-2 py-1.5 border ${oDraft.returnBranch === b.id ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink bg-bg'}`}>
                                    {b.name}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* 성함 · 연락처 */}
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">성함</div>
                              <input value={oDraft.name || ''} onChange={e => patchDraft({ name: e.target.value })}
                                className="w-full text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                            </div>
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">연락처</div>
                              <input value={oDraft.contact || ''} onChange={e => patchDraft({ contact: formatPhone(e.target.value) })}
                                className="w-full text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                            </div>
                          </div>

                          {/* 장비 목록 */}
                          <div>
                            <div className="text-[12px] font-bold text-ink mb-1.5">장비 목록</div>
                            {(oDraft.items || []).length === 0 && (
                              <div className="text-[12px] text-muted border border-line bg-bg px-3 py-3 mb-2">장비가 없습니다. 아래에서 추가하세요.</div>
                            )}
                            <div className="space-y-1.5 mb-2">
                              {(oDraft.items || []).map((it, i) => {
                                const info = pickInfo(it.id);
                                const rowQty = parseInt(it.qty) || 1;
                                const rowSet = setById(it.id);
                                return (
                                  <div key={i} className="border border-line bg-bg px-2 py-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="flex-1 min-w-0 text-[13px] truncate">
                                      {it.name || info?.name || it.id}
                                      <span className="font-mono text-[11px] text-muted ml-1.5">{won(itemPrice(it))}/일</span>
                                    </span>
                                    <label className="text-[11px] text-muted shrink-0">일수</label>
                                    <input type="number" min="1" max="90" value={it.days ?? ''}
                                      onChange={e => patchDraftItem(i, { days: e.target.value === '' ? '' : Math.max(1, Math.min(90, parseInt(e.target.value) || 1)) })}
                                      className="w-14 text-[13px] font-mono text-center border border-line focus:border-ink outline-none px-1 py-1 bg-bg"/>
                                    <label className="text-[11px] text-muted shrink-0">수량</label>
                                    <input type="number" min="1" max="99" value={it.qty ?? ''}
                                      onChange={e => patchDraftItem(i, { qty: e.target.value === '' ? '' : Math.max(1, Math.min(99, parseInt(e.target.value) || 1)) })}
                                      className="w-14 text-[13px] font-mono text-center border border-line focus:border-ink outline-none px-1 py-1 bg-bg"/>
                                    <button onClick={() => removeDraftItem(i)} className="text-muted hover:text-ink p-1 shrink-0" aria-label="삭제">
                                      <Ico.trash className="w-3.5 h-3.5"/>
                                    </button>
                                  </div>
                                  {/* 장비 번호 선택 (수량이 2대 이상인 장비 · 세트는 구성 장비별) */}
                                  {rowSet
                                    ? (rowSet.parts || []).map(p => unitChips(i, p.id, gearById(p.id)?.name || p.id,
                                        (parseInt(p.qty) || 1) * rowQty, true, (it.partUnits || {})[p.id] || []))
                                    : unitChips(i, it.id, '', rowQty, false, it.units || [])}
                                  </div>
                                );
                              })}
                            </div>
                            {(() => {
                              // 검색어로 장비 목록 좁히기 (대소문자·띄어쓰기 무시). 결과가 있으면 첫 항목을 자동 선택.
                              const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
                              const gq = norm(pickQuery);
                              const picks = gq ? orderPick.filter(g => norm(g.name).includes(gq)) : orderPick;
                              return (
                            <div className="flex flex-wrap gap-1.5">
                              <input value={pickQuery} placeholder="장비 검색 (예: FX3, 소니)"
                                onChange={e => {
                                  const v = e.target.value; setPickQuery(v);
                                  const q2 = norm(v);
                                  const first = q2 ? orderPick.find(g => norm(g.name).includes(q2)) : null;
                                  setAddGearId(first ? first.id : '');
                                }}
                                onKeyDown={e => { if (e.key === 'Enter' && addGearId) { e.preventDefault(); addDraftItem(); } }}
                                className="w-full sm:w-44 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg"/>
                              <select value={addGearId} onChange={e => setAddGearId(e.target.value)}
                                className="flex-1 min-w-0 text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg">
                                <option value="">{gq ? (picks.length ? `검색 결과 ${picks.length}개` : '검색 결과 없음') : '+ 장비·세트 추가…'}</option>
                                {picks.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                              </select>
                              <button onClick={addDraftItem} disabled={!addGearId}
                                className="text-[12px] border border-ink px-3 py-1.5 hover-lift disabled:opacity-40 disabled:cursor-not-allowed shrink-0">추가</button>
                            </div>
                              );
                            })()}
                          </div>

                          {/* 쿠폰 + 추가 할인 (관리자 재량) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-line">
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">쿠폰 할인</div>
                              <select value={oDraft.couponId ?? 'keep'} onChange={e => patchDraft({ couponId: e.target.value })}
                                className="w-full text-[13px] border border-line focus:border-ink outline-none px-2 py-1.5 bg-bg">
                                <option value="keep">
                                  기존 유지{(oDraft.couponSaved || 0) > 0 ? ` — ${oDraft.couponLabel || '쿠폰'} (-${won(oDraft.couponSaved)})` : ' (쿠폰 없음)'}
                                </option>
                                <option value="none">할인 미적용</option>
                                {activeDiscounts.map(d => (
                                  <option key={d.id} value={d.id}>
                                    {d.label} ({d.type === 'percent' ? `-${d.value}%` : `-${won(d.value)}`})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <div className="text-[12px] font-bold text-ink mb-1.5">추가 할인 <span className="font-normal text-muted">(할인가에서 −% 또는 −원)</span></div>
                              <div className="flex items-center gap-1">
                                {[0, 10, 20, 30].map(r => (
                                  <button key={r} onClick={() => patchDraft({ extraRate: r, extraAmt: '' })}
                                    className={`h-8 px-2.5 text-[12px] font-mono border ${!(parseInt(oDraft.extraAmt) > 0) && (parseInt(oDraft.extraRate) || 0) === r ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink bg-bg'}`}>
                                    {r === 0 ? '없음' : `-${r}%`}
                                  </button>
                                ))}
                                <input type="number" min="0" max="100" value={oDraft.extraRate ?? ''}
                                  onChange={e => {
                                    const v = e.target.value;
                                    if (v === '') { patchDraft({ extraRate: '' }); return; }
                                    const n = parseInt(v);
                                    patchDraft({ extraRate: isNaN(n) ? '' : Math.min(100, Math.max(0, n)), extraAmt: '' });
                                  }}
                                  placeholder="직접"
                                  className="w-14 h-8 text-[13px] font-mono text-center border border-line focus:border-ink outline-none px-1 bg-bg"/>
                                <span className="text-[12px] text-muted">%</span>
                              </div>
                              {/* 금액 할인: 입력하면 % 할인 대신 이 금액을 뺍니다 */}
                              <div className="flex items-center gap-1 mt-1.5">
                                <span className="text-[12px] text-muted">또는 금액</span>
                                <input type="number" min="0" step="1000" value={oDraft.extraAmt ?? ''}
                                  onChange={e => {
                                    const v = e.target.value;
                                    if (v === '') { patchDraft({ extraAmt: '' }); return; }
                                    const n = parseInt(v);
                                    patchDraft(isNaN(n) || n <= 0 ? { extraAmt: '' } : { extraAmt: n, extraRate: 0 });
                                  }}
                                  placeholder="예: 20000"
                                  className="w-28 h-8 text-[13px] font-mono text-right border border-line focus:border-ink outline-none px-2 bg-bg"/>
                                <span className="text-[12px] text-muted">원</span>
                              </div>
                            </div>
                          </div>

                          {/* 기간할인 옵션 + 금액 재계산 */}
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
                            <div className="flex flex-wrap items-center gap-4">
                              <button onClick={() => patchDraft({ noPeriodDisc: !oDraft.noPeriodDisc })} className="flex items-center gap-2">
                                <span className={`w-4 h-4 border flex items-center justify-center ${oDraft.noPeriodDisc ? 'bg-ink border-ink' : 'border-line bg-bg'}`}>
                                  {oDraft.noPeriodDisc && <Ico.check className="w-3 h-3 text-bg"/>}
                                </span>
                                <span className="text-[12px]">기간할인 미적용 <span className="text-muted">(3·7일 자동할인 제외)</span></span>
                              </button>
                            </div>
                            {draftTotals && (
                              <div className="font-mono text-[12px] text-muted">
                                렌탈료 {won(draftTotals.rentSum)}
                                {draftTotals.couponSaved > 0 && ` − 쿠폰 ${won(draftTotals.couponSaved)}`}
                                {draftTotals.extraSaved > 0 && ` − 추가 ${won(draftTotals.extraSaved)}`}
                                {` + VAT ${won(draftTotals.vat)}`}
                                <span className="text-ink font-bold ml-1.5">= {won(draftTotals.total)}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex gap-2 justify-end">
                            <button onClick={cancelEditOrder} className="text-[12px] border border-line hover:border-ink px-3 py-1.5">취소</button>
                            <button onClick={saveEditOrder} className="text-[12px] bg-ink text-bg px-4 py-1.5 hover-lift">저장</button>
                          </div>
                        </div>
                      ) : (
                        <div className="mb-3">
                          {/* 장비 목록 + 항목별 금액 */}
                          <div className="space-y-1">
                            {(o.items||[]).map((it,i) => {
                              const info = pickInfo(it.id);
                              const amt = calcPriceFor(itemPrice(it), parseInt(it.days)||0, o.noPeriodDisc) * (parseInt(it.qty)||0);
                              return (
                                <div key={i} className="flex items-baseline justify-between gap-2 text-[13px]">
                                  <span>{it.name || info?.name || it.id} <span className="font-mono text-[12px] text-muted">· {it.days}일 × {it.qty}대</span>
                                    {unitsLabel(it) && <span className="ml-1.5 text-[11px] font-mono border border-ink px-1.5 py-0.5 align-middle">{unitsLabel(it)}</span>}</span>
                                  <span className="font-mono text-[12px] text-muted shrink-0">{won(amt)}</span>
                                </div>
                              );
                            })}
                          </div>
                          {/* 할인 적용 가격 내역 (카톡 메시지와 동일) */}
                          {(() => {
                            const p = orderPrice(o);
                            return (
                              <div className="mt-2 pt-2 border-t border-line space-y-0.5 text-[12px] font-mono">
                                {p.couponSaved > 0 && (
                                  <div className="flex justify-between text-muted"><span>쿠폰{p.couponLabel ? ` (${p.couponLabel})` : ''}</span><span>- {won(p.couponSaved)}</span></div>
                                )}
                                {p.extraSaved > 0 && (
                                  <div className="flex justify-between text-muted"><span>추가 할인{p.extraRate > 0 ? ` (-${p.extraRate}%)` : ''}</span><span>- {won(p.extraSaved)}</span></div>
                                )}
                                <div className="flex justify-between"><span className="text-muted">렌탈료 합계</span><span>{won(p.rental)}</span></div>
                                <div className="flex justify-between text-muted"><span>부가세 (VAT 10%)</span><span>+ {won(p.vat)}</span></div>
                                <div className="flex justify-between font-bold pt-0.5"><span>합계 (VAT 포함)</span><span>{won(p.total)}</span></div>
                              </div>
                            );
                          })()}
                        </div>
                      )}

                      {/* 액션 */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
                        <span className="text-[12px] text-muted">
                          {st==='pending' ? '카톡으로 받은 성함·연락처를 확인 후 처리하세요' :
                           st==='accepted' && o.type==='cart' ? '예약 일정에 등록됨' : ''}
                        </span>
                        <div className="flex flex-wrap justify-end gap-2">
                          {o.type !== 'extra' && (
                            <button onClick={() => setQuoteOrder(o)}
                              className="text-[12px] border border-ink px-3 py-1.5 hover-lift">견적서</button>
                          )}
                          {o.type !== 'extra' && (
                            <button onClick={() => setContractOrder(o)}
                              className="text-[12px] border border-ink px-3 py-1.5 hover-lift">계약서</button>
                          )}
                          {o.type !== 'extra' && editOrderId !== o.id && (
                            <button onClick={() => startEditOrder(o)}
                              className="text-[12px] border border-line hover:border-ink px-3 py-1.5">수정</button>
                          )}
                          {st !== 'accepted' && (
                            <button onClick={() => updateOrderStatus(o.id, 'accepted')}
                              className="text-[12px] bg-ink text-bg px-3 py-1.5 hover-lift">수락</button>
                          )}
                          {st !== 'rejected' && st !== 'completed' && (
                            <button onClick={() => updateOrderStatus(o.id, 'rejected')}
                              className="text-[12px] border border-line hover:border-ink px-3 py-1.5">거절</button>
                          )}
                          {(st === 'accepted' || st === 'modified') && (
                            <button onClick={() => updateOrderStatus(o.id, 'completed')}
                              className="text-[12px] bg-green-600 text-white px-3 py-1.5 hover-lift">완료</button>
                          )}
                          {st !== 'pending' && (
                            <button onClick={() => updateOrderStatus(o.id, 'pending')}
                              className="text-[12px] border border-line hover:border-ink px-3 py-1.5 text-muted">대기로</button>
                          )}
                          {o.type !== 'extra' && (
                            <div className="relative">
                              <button onClick={() => setIssuePickFor(v => v === o.id ? null : o.id)}
                                title="장비 고장 · 분실 · 수리중으로 표시 (장비이슈 메뉴에 모아 보기)"
                                className={`text-[12px] px-3 py-1.5 border ${o.issue ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                                장비이슈
                              </button>
                              {issuePickFor === o.id && (
                                <>
                                  <div className="fixed inset-0 z-30" onClick={() => setIssuePickFor(null)}/>
                                  <div className="absolute right-0 bottom-full mb-2 z-40 w-[200px] bg-bg border border-line rounded-xl shadow-lg p-2">
                                    {ISSUE_TYPES.map(t => (
                                      <button key={t.id} onClick={() => {
                                          setIssuePickFor(null);
                                          const note = prompt(`${t.label} — 내용을 적어 주세요 (예: FX3 2번 렌즈 마운트)`, o.issue?.note || '');
                                          if (note === null) return;
                                          setOrders(prev => prev.map(x => x.id === o.id ? { ...x, issue: { type: t.id, note: note.trim(), at: new Date().toISOString() } } : x));
                                        }}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-left ${(o.issue?.type || (o.issue ? 'repair' : '')) === t.id ? 'bg-[#F1F1F1] font-bold' : 'hover:bg-[#F6F6F6]'}`}>
                                        <IssueIcon type={t.id}/>{t.label}
                                      </button>
                                    ))}
                                    {o.issue && (
                                      <button onClick={() => {
                                          setIssuePickFor(null);
                                          setOrders(prev => prev.map(x => { if (x.id !== o.id) return x; const { issue, ...rest } = x; return rest; }));
                                        }}
                                        className="w-full mt-1 border-t border-line px-3 py-2 text-[12px] text-muted hover:text-ink text-left">표시 해제</button>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                          <button onClick={() => {
                              if (!confirm(`문의 #${o.refNo||o.id}을(를) 삭제할까요?\n캘린더에 등록된 예약 일정도 함께 삭제됩니다.`)) return;
                              // 실제로 지우지 않고 '삭제됨'으로 표시 → 화면에서만 숨김 (빈 접수번호 추적·복구용)
                              setOrders(prev => prev.map(x => x.id === o.id ? { ...x, deleted: true, deletedAt: new Date().toISOString() } : x));
                              // 이 문의와 연결된 캘린더 예약도 함께 삭제
                              setRentals(prev => prev.filter(r => !rentalLinkedTo(r, o)));
                            }}
                            className="text-muted hover:text-ink p-1.5"><Ico.trash className="w-4 h-4"/></button>
                        </div>
                      </div>
                    </div>
                    )].filter(Boolean);
                  })}
                </div>
              );
            })()}
          </div>
        )
      )}

      {/* 회원 관리 */}
      {tab==='user' && (
        allUsers.length === 0 ? (
          <div className="border border-line py-20 text-center text-muted">가입한 회원이 없습니다.</div>
        ) : (
          <div>
            <div className="flex flex-wrap gap-2 justify-between items-center mb-4">
              <div className="flex flex-wrap gap-1.5">
                {[['all','전체'],['member','회원 고객'],['guest','비회원 고객'],['black','블랙리스트'],['blocked','로그인 차단']].map(([k,label]) => (
                  <button key={k} onClick={() => setUserFilter(k)}
                    className={`text-[12px] px-3 py-1.5 border ${userFilter===k ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>
                    {label}{k==='member' && ` · ${customers.length - guestCount}`}{k==='guest' && ` · ${guestCount}`}{k==='black' && ` · ${blackCount}`}{k==='blocked' && ` · ${blockedCount}`}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 w-full sm:w-auto">
                <input value={userQuery} onChange={e => setUserQuery(e.target.value)} placeholder="이름·번호·이메일·메모 검색"
                  className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-transparent flex-1 sm:w-56"/>
                <button onClick={() => setManualOpen(o => !o)}
                  className={`text-[13px] px-3 py-2 shrink-0 ${manualOpen ? 'bg-ink text-bg' : 'bg-red-600 text-white hover-lift'}`}>
                  {manualOpen ? '닫기' : '+ 블랙리스트 직접 등록'}
                </button>
              </div>
            </div>

            {/* 비회원 블랙리스트 직접 등록 폼 */}
            {manualOpen && (
              <div className="border border-ink bg-[#FAFAFA] p-4 mb-4 fade-in">
                <div className="text-[12px] font-bold text-ink mb-2">
                  블랙리스트 직접 등록 <span className="font-normal text-muted">— 회원이 아니어도 등록됩니다 (타 렌탈샵 공유 명단 등)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={mName} onChange={e => setMName(e.target.value)} placeholder="이름"
                    className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg"/>
                  <input value={mPhone} onChange={e => setMPhone(formatPhone(e.target.value))} placeholder="연락처 (010-0000-0000)"
                    className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg font-mono"/>
                  <input value={mReason} onChange={e => setMReason(e.target.value)} placeholder="사유 (예: ○○렌탈 공유 — 미반납)"
                    onKeyDown={e => e.key === 'Enter' && addManualBlack()}
                    className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg"/>
                </div>
                <div className="flex items-center justify-between gap-3 mt-2">
                  <p className="text-[12px] text-muted">등록 즉시 같은 이름·연락처로 들어오는 문의에 ⚠ 경고가 붙습니다. 등록 후 입력칸이 비워지니 여러 명을 이어서 등록하세요.</p>
                  <button onClick={addManualBlack} className="text-[12px] bg-red-600 text-white px-4 py-2 hover-lift shrink-0">등록</button>
                </div>
              </div>
            )}
            {(() => {
              const q = userQuery.toLowerCase().trim();
              const list = customers
                .filter(u => userFilter === 'black' ? u.blacklisted : userFilter === 'blocked' ? u.loginBlocked
                  : userFilter === 'member' ? !isGuest(u) : userFilter === 'guest' ? isGuest(u) : true)
                .filter(u => q === ''
                  || (u.name||'').toLowerCase().includes(q)
                  || (u.email||'').toLowerCase().includes(q)
                  || (u.memo||'').toLowerCase().includes(q)
                  || (u.blackReason||'').toLowerCase().includes(q)
                  || (q.replace(/\D/g,'').length >= 3 &&
                      (normPhone(u.blackContact).includes(q.replace(/\D/g,'')) || normPhone(u.phone).includes(q.replace(/\D/g,'')))));
              if (list.length === 0) return <div className="border border-line py-16 text-center text-muted text-[14px]">{userFilter==='black' && q==='' ? '블랙리스트에 등록된 회원이 없습니다.' : '검색 결과가 없습니다.'}</div>;
              return (
                <div className="border border-line divide-y divide-line">
                  {list.map((u,i) => {
                    const open = openUser === u.email;
                    const manual = isManualEntry(u);
                    return (
                    <div key={u.email} className={u.blacklisted ? 'bg-[#FFF5F5]' : ''}>
                      <button onClick={() => toggleUserRow(u)}
                        className="w-full flex items-center gap-3 md:gap-4 px-3 md:px-4 py-3 text-left hover:bg-[#F7F7F7]">
                        <span className="font-mono text-[11px] text-muted w-6 md:w-8 shrink-0">{String(i+1).padStart(2,'0')}</span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="text-[14px] truncate">{u.name || '(이름 없음)'}</span>
                            <span className={`text-[12px] shrink-0 ${isGuest(u) ? 'text-amber-600' : 'text-muted'}`}>
                              ({isAdminUser(u) ? '관리자' : isGuest(u) ? '비회원 고객' : '회원 고객'})
                            </span>
                            {u.blacklisted && <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-red-600 text-white shrink-0">블랙리스트</span>}
                            {u.loginBlocked && <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-orange-500 text-white shrink-0">로그인 차단</span>}
                            {(u.memo||'').trim() !== '' && <span className="text-[10px] font-mono px-1.5 py-0.5 border border-line text-muted shrink-0">메모</span>}
                          </span>
                          <span className="block truncate text-[13px] mt-0.5">
                            {u.phone
                              ? <span className="font-mono text-ink/80">{formatPhone(u.phone)}</span>
                              : <span className="text-muted/60">전화번호 등록 필요</span>}
                          </span>
                          <span className="text-[13px] text-muted block truncate">{u._guest ? `문의 ${ordersOf(u).length}건 · 가입 없이 문의한 고객` : manual ? '비회원 (직접 등록)' : u.email}</span>
                        </span>
                        <span className={`text-[11px] px-2 py-1 shrink-0 border ${isAdminUser(u) ? 'border-ink text-ink' : 'border-line text-muted'}`}>
                          {isGuest(u) ? '비회원' : roleLabel(u)}
                        </span>
                        <span className="font-mono text-[12px] text-muted shrink-0 hidden sm:block">{u.joinedAt}</span>
                        <Ico.plus className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${open ? 'rotate-45' : ''}`}/>
                      </button>

                      {open && u._guest && (
                        <div className="px-4 md:px-6 pb-5 pt-1 space-y-4 fade-in">
                          {historyBlock(u)}
                          <div className="flex justify-end">
                            <button onClick={() => {
                                if (!confirm(`${u.name}님을 블랙리스트에 등록할까요?`)) return;
                                onUpdateUser && onUpdateUser(`manual_${Date.now()}@blacklist.local`, {
                                  name: u.name, phone: u.phone, blacklisted: true, blackReason: '', blackContact: u.phone,
                                  blackAt: new Date().toISOString().slice(0, 10),
                                });
                              }}
                              className="text-[12px] bg-red-600 text-white px-4 py-1.5 hover-lift">블랙리스트 등록</button>
                          </div>
                        </div>
                      )}
                      {open && !u._guest && (
                        <div className="px-4 md:px-6 pb-5 pt-1 space-y-4 fade-in">
                          {historyBlock(u)}
                          {/* 전화번호 */}
                          <div>
                            <div className="text-[12px] font-bold text-ink mb-1.5">전화번호 <span className="font-normal text-muted">(가입·문의 시 자동 등록 — 직접 수정 가능)</span></div>
                            <div className="flex gap-2">
                              <input value={uPhone} onChange={e => setUPhone(formatPhone(e.target.value))} placeholder="010-0000-0000"
                                className="flex-1 min-w-0 text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg font-mono"/>
                              <button onClick={() => saveUserPhone(u)} disabled={uPhone.trim() === (u.phone||'').trim()}
                                className="text-[12px] bg-ink text-bg px-4 py-1.5 hover-lift disabled:opacity-40 disabled:cursor-not-allowed shrink-0">저장</button>
                            </div>
                          </div>

                          {/* 관리자 메모 */}
                          <div>
                            <div className="text-[12px] font-bold text-ink mb-1.5">관리자 메모 <span className="font-normal text-muted">(관리자만 볼 수 있어요)</span></div>
                            <textarea value={uMemo} onChange={e => setUMemo(e.target.value)} rows={2}
                              placeholder="예) 장비 반납 지연 이력 있음 / VIP 고객 / 신분증 확인 완료"
                              className="w-full text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg resize-y"/>
                            <div className="flex justify-end mt-1.5">
                              <button onClick={() => saveUserMemo(u)} disabled={uMemo.trim() === (u.memo||'').trim()}
                                className="text-[12px] bg-ink text-bg px-4 py-1.5 hover-lift disabled:opacity-40 disabled:cursor-not-allowed">메모 저장</button>
                            </div>
                          </div>

                          {/* 블랙리스트 */}
                          <div className="border-t border-line pt-3">
                            <div className="text-[12px] font-bold text-ink mb-1.5">블랙리스트</div>
                            {u.blacklisted ? (
                              <div className="border border-red-200 bg-bg px-3.5 py-3">
                                <div className="text-[13px]">
                                  <span className="font-bold text-red-600">블랙리스트 등록됨</span>
                                  {u.blackAt && <span className="font-mono text-[12px] text-muted ml-2">{u.blackAt}</span>}
                                </div>
                                <div className="text-[13px] mt-1"><span className="text-muted">사유:</span> {u.blackReason || '—'}</div>
                                {u.blackContact && <div className="text-[13px] mt-0.5"><span className="text-muted">연락처:</span> <span className="font-mono">{u.blackContact}</span></div>}
                                <div className="flex justify-end mt-2">
                                  <button onClick={() => removeBlacklist(u)}
                                    className="text-[12px] border border-line hover:border-ink px-3 py-1.5">블랙리스트 해제</button>
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input value={uReason} onChange={e => setUReason(e.target.value)} placeholder="사유 (예: 장비 미반납 · 사기)"
                                    className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg"/>
                                  <input value={uContact} onChange={e => setUContact(formatPhone(e.target.value))} placeholder="연락처 (선택 — 문의 경고 매칭용)"
                                    className="text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-bg font-mono"/>
                                </div>
                                <div className="flex justify-end mt-2">
                                  <button onClick={() => addBlacklist(u)}
                                    className="text-[12px] bg-red-600 text-white px-4 py-1.5 hover-lift">블랙리스트 등록</button>
                                </div>
                              </div>
                            )}
                            <p className="text-[12px] text-muted mt-2">블랙리스트는 경고 표시용입니다 — 같은 성함·연락처로 들어온 문의에 ⚠ 경고가 붙어요. 접속까지 막으려면 아래 로그인 차단을 함께 사용하세요.</p>
                          </div>

                          {/* 비회원 직접 등록 항목: 삭제 가능 (계정 없음 → 로그인 차단 불필요) */}
                          {manual && (
                            <div className="border-t border-line pt-3 flex items-center justify-between gap-3">
                              <span className="text-[13px] text-muted">직접 등록한 항목입니다. 잘못 등록했다면 삭제할 수 있어요.</span>
                              <button onClick={() => {
                                  if (!confirm(`'${u.name || '이 항목'}'을(를) 블랙리스트에서 삭제할까요?`)) return;
                                  onDeleteUser && onDeleteUser(u.email); setOpenUser(null);
                                }}
                                className="text-[12px] border border-line hover:border-ink px-3 py-1.5 text-muted hover:text-ink shrink-0">항목 삭제</button>
                            </div>
                          )}

                          {/* 로그인 차단 (블랙리스트와 별개) */}
                          {!manual && (
                          <div className="border-t border-line pt-3">
                            <div className="text-[12px] font-bold text-ink mb-1.5">로그인 차단</div>
                            {u.loginBlocked ? (
                              <div className="border border-orange-200 bg-bg px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                                <span className="text-[13px]">
                                  <span className="font-bold text-orange-600">차단 중</span>
                                  {u.blockAt && <span className="font-mono text-[12px] text-muted ml-2">{u.blockAt}</span>}
                                  <span className="text-muted"> — 이 계정으로 로그인할 수 없습니다.</span>
                                </span>
                                <button onClick={() => toggleLoginBlock(u)}
                                  className="text-[12px] border border-line hover:border-ink px-3 py-1.5 shrink-0">차단 해제</button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <span className="text-[13px] text-muted">이 계정의 로그인을 막습니다. 블랙리스트와 별개로 동작해요.</span>
                                <button onClick={() => toggleLoginBlock(u)}
                                  className="text-[12px] bg-orange-500 text-white px-4 py-1.5 hover-lift shrink-0">로그인 차단</button>
                              </div>
                            )}
                          </div>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )
      )}

      {/* ── 홈 배너 관리 ── */}
      {tab==='home' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">홈 메인 배너입니다. PC용(가로 16:9)과 모바일용(세로 4:5) 이미지를 각각 올릴 수 있어요. 여러 장 등록하면 자동 회전합니다. 모바일용을 비우면 PC 이미지를 그대로 씁니다.</p>
            <button onClick={() => setDHomeBanner(prev => [...(Array.isArray(prev)?prev:[]), { pc:'', mobile:'' }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 배너 추가</button>
          </div>
          <div className="space-y-3">
            {(Array.isArray(dHomeBanner)?dHomeBanner:[]).map((raw, i) => {
              const b = typeof raw === 'string' ? { pc: raw, mobile: '' } : (raw || { pc:'', mobile:'' });
              const upd = (patch) => setDHomeBanner(prev => prev.map((x,idx) => idx===i ? { ...(typeof x==='string'?{pc:x,mobile:''}:x), ...patch } : x));
              return (
              <div key={i} className="border border-line p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-mono text-[12px] text-muted">배너 {String(i+1).padStart(2,'0')}</span>
                  <div className="flex gap-1">
                    <button onClick={() => i>0 && setDHomeBanner(prev => { const a=[...prev]; [a[i-1],a[i]]=[a[i],a[i-1]]; return a; })}
                      disabled={i===0} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↑</button>
                    <button onClick={() => i<dHomeBanner.length-1 && setDHomeBanner(prev => { const a=[...prev]; [a[i+1],a[i]]=[a[i],a[i+1]]; return a; })}
                      disabled={i===dHomeBanner.length-1} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↓</button>
                    <button onClick={() => setDHomeBanner(prev => prev.filter((_,idx)=>idx!==i))}
                      className="text-muted hover:text-ink p-1"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  {/* PC */}
                  <div className="flex gap-3">
                    <div className="w-28 aspect-[16/9] border border-line overflow-hidden bg-[#F0F0F0] shrink-0 flex items-center justify-center">
                      {b.pc ? <img src={b.pc} alt="PC 배너" className="w-full h-full object-cover"/> : <span className="text-[11px] text-muted">PC 16:9</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <ImageInput label="PC 배너 (가로 16:9)" value={b.pc} onChange={v => upd({ pc:v })}/>
                    </div>
                  </div>
                  {/* 모바일 */}
                  <div className="flex gap-3">
                    <div className="w-20 aspect-[4/5] border border-line overflow-hidden bg-[#F0F0F0] shrink-0 flex items-center justify-center">
                      {b.mobile ? <img src={b.mobile} alt="모바일 배너" className="w-full h-full object-cover"/> : <span className="text-[11px] text-muted text-center px-1">모바일 4:5</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <ImageInput label="모바일 배너 (세로 4:5, 선택)" value={b.mobile} onChange={v => upd({ mobile:v })}/>
                    </div>
                  </div>
                </div>
              </div>
              );
            })}
            {(!Array.isArray(dHomeBanner) || dHomeBanner.length === 0) && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 홈 배너가 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 이벤트 배너 관리 ── */}
      {tab==='event' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">장비 페이지 상단에서 자동 회전하는 이벤트 배너입니다. 이미지만 넣으면 됩니다. (16:9 또는 가로형 권장)</p>
            <button onClick={() => setDEventBanners(prev => [...prev, { imageUrl:'' }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 배너 추가</button>
          </div>
          <div className="space-y-3">
            {dEventBanners.map((b, i) => {
              const upd = (patch) => setDEventBanners(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              return (
                <div key={i} className="border border-line p-4 flex flex-col md:flex-row gap-4 md:items-center">
                  {/* 미리보기 썸네일 */}
                  <div className="w-full md:w-48 aspect-[16/9] border border-line overflow-hidden bg-[#F0F0F0] shrink-0 flex items-center justify-center">
                    {b.imageUrl
                      ? <img src={b.imageUrl} alt={`배너 ${i+1}`} className="w-full h-full object-cover"/>
                      : <span className="text-[12px] text-muted">미리보기</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <ImageInput label="이미지 주소 (URL) 또는 파일 업로드" value={b.imageUrl || ''}
                      onChange={v => upd({ imageUrl:v })}/>
                  </div>
                  <div className="flex md:flex-col gap-1 shrink-0">
                    <button onClick={() => i>0 && setDEventBanners(prev => { const a=[...prev]; [a[i-1],a[i]]=[a[i],a[i-1]]; return a; })}
                      disabled={i===0} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↑</button>
                    <button onClick={() => i<dEventBanners.length-1 && setDEventBanners(prev => { const a=[...prev]; [a[i+1],a[i]]=[a[i],a[i+1]]; return a; })}
                      disabled={i===dEventBanners.length-1} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↓</button>
                    <button onClick={() => setDEventBanners(prev => prev.filter((_,idx)=>idx!==i))}
                      className="text-muted hover:text-ink p-1"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                </div>
              );
            })}
            {dEventBanners.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 이벤트 배너가 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 세트 상품 관리 ── */}
      {tab==='set' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">장비 페이지의 세트 상품을 추가·편집합니다. 가격/정가로 할인율이 표시됩니다. 왼쪽 손잡이를 끌거나 화살표로 순서를 바꾸면 홈페이지에도 그 순서로 나옵니다.</p>
            <button onClick={() => setDSets(prev => [...prev, { id:'set_'+Date.now().toString().slice(-6), name:'새 세트', price:0, listPrice:0, items:'', note:'' }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2"><Ico.plus className="w-3.5 h-3.5"/> 세트 추가</button>
          </div>
          <div className="space-y-4">
            {dSets.map((s, i) => {
              const upd = (patch) => setDSets(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              const parts = Array.isArray(s.parts) ? s.parts : [];
              const setParts = (next) => setDSets(prev => prev.map((x, idx) => idx === i ? withParts(x, next) : x));
              const addPart = (gid) => {
                setParts(parts.some(p => p.id === gid) ? parts.map(p => p.id === gid ? { ...p, qty: (parseInt(p.qty) || 1) + 1 } : p) : [...parts, { id: gid, qty: 1 }]);
                setSetPickQ(q => ({ ...q, [s.id]: '' }));
              };
              const pq = normQ(setPickQ[s.id]);
              const results = pq ? equipment.filter(g => normQ(g.name).includes(pq)).slice(0, 8) : [];
              const autoList = partsListPrice(parts);
              const stale = parts.length > 0 && (autoList !== (parseInt(s.listPrice) || 0) || partsSummary(parts) !== s.items);
              return (
                <div key={s.id}
                  onDragOver={(ev) => { if (setDrag?.type !== 'set') return; ev.preventDefault(); if (setOver !== s.id) setSetOver(s.id); }}
                  onDrop={(ev) => { if (setDrag?.type !== 'set') return; ev.preventDefault(); setDSets(prev => moveIdx(prev, setDrag.i, i)); setSetDrag(null); setSetOver(null); }}
                  className={`border p-4 ${setDrag?.type === 'set' && setDrag.i === i ? 'opacity-40' : ''}
                    ${setOver === s.id && setDrag?.type === 'set' && setDrag.i !== i ? 'border-ink outline outline-2 outline-ink -outline-offset-2' : 'border-line'}`}>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    {/* 세트 순서: PC는 손잡이 끌기, 휴대폰은 화살표 */}
                    <div className="flex items-center gap-0.5 shrink-0 pt-1.5">
                      <span draggable title="끌어서 세트 순서 바꾸기"
                        onDragStart={(ev) => { setSetDrag({ type: 'set', i }); ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', s.id); } catch (x) {} }}
                        onDragEnd={() => { setSetDrag(null); setSetOver(null); }}
                        className="hidden md:flex text-muted cursor-grab active:cursor-grabbing p-0.5"><svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></span>
                      <button onClick={() => setDSets(prev => moveIdx(prev, i, i - 1))} disabled={i === 0} aria-label="세트 위로"
                        className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed p-0.5"><svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 15l6-6 6 6"/></svg></button>
                      <button onClick={() => setDSets(prev => moveIdx(prev, i, i + 1))} disabled={i === dSets.length - 1} aria-label="세트 아래로"
                        className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed p-0.5"><svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 9l6 6 6-6"/></svg></button>
                      <span className="font-mono text-[11px] text-muted w-5 text-center">{i + 1}</span>
                    </div>
                    <input value={s.name} onChange={e => upd({ name:e.target.value })} placeholder="세트 이름"
                      className="font-display text-lg border-b border-line focus:border-ink outline-none px-1 py-1 bg-transparent flex-1 min-w-0"/>
                    <button onClick={() => setDSets(prev => prev.filter((_,idx)=>idx!==i))} className="text-muted hover:text-ink p-1 shrink-0"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="text-[12px] text-muted block mb-1">판매가</label>
                      <input type="number" value={s.price} onChange={e => upd({ price:Math.max(0,parseInt(e.target.value)||0) })}
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] font-mono bg-transparent"/>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">
                        정가(취소선){parts.length > 0 && <span className="ml-1 text-ink">— 구성 장비 정가 합계 자동</span>}
                      </label>
                      {parts.length > 0 ? (
                        <div className="w-full border border-line px-2 py-2 text-[14px] font-mono bg-[#F7F7F7]">
                          {won(s.listPrice)}
                          {s.listPrice > 0 && s.price > 0 && s.price < s.listPrice &&
                            <span className="text-[12px] text-muted ml-2">할인 {Math.round((1 - s.price / s.listPrice) * 100)}%</span>}
                        </div>
                      ) : (
                        <input type="number" value={s.listPrice} onChange={e => upd({ listPrice:Math.max(0,parseInt(e.target.value)||0) })}
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] font-mono bg-transparent"/>
                      )}
                    </div>
                  </div>
                  <div className="mb-3">
                    <label className="text-[12px] text-muted block mb-1">구성품 <span className="text-muted">— 장비를 검색해서 눌러 담으세요 (장바구니처럼) · 손잡이를 끌거나 화살표로 순서 변경</span></label>
                    {parts.length > 0 && (
                      <div className="border border-line divide-y divide-line mb-2">
                        {parts.map((p, pi) => {
                          const g = gearById(p.id);
                          const okDrag = setDrag?.type === 'part' && setDrag.sid === s.id;
                          const overKey = s.id + ':' + pi;
                          const catLabel = g ? CATEGORIES.find(c => c.id === g.cat)?.label : '';
                          return (
                            <div key={p.id}
                              onDragOver={(ev) => { if (!okDrag) return; ev.preventDefault(); if (setOver !== overKey) setSetOver(overKey); }}
                              onDrop={(ev) => { if (!okDrag) return; ev.preventDefault(); setParts(moveIdx(parts, setDrag.i, pi)); setSetDrag(null); setSetOver(null); }}
                              className={`flex items-center gap-2 px-2 py-1.5 text-[13px]
                                ${okDrag && setDrag.i === pi ? 'opacity-40' : ''}
                                ${okDrag && setOver === overKey && setDrag.i !== pi ? 'bg-[#F0F0F0] outline outline-2 outline-ink -outline-offset-2' : ''}`}>
                              <span className="flex items-center shrink-0">
                                <span draggable title="끌어서 구성품 순서 바꾸기"
                                  onDragStart={(ev) => { setSetDrag({ type: 'part', sid: s.id, i: pi }); ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', p.id); } catch (x) {} }}
                                  onDragEnd={() => { setSetDrag(null); setSetOver(null); }}
                                  className="hidden md:flex text-muted cursor-grab active:cursor-grabbing"><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></span>
                                <button onClick={() => setParts(moveIdx(parts, pi, pi - 1))} disabled={pi === 0} aria-label="구성품 위로"
                                  className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed"><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 15l6-6 6 6"/></svg></button>
                                <button onClick={() => setParts(moveIdx(parts, pi, pi + 1))} disabled={pi === parts.length - 1} aria-label="구성품 아래로"
                                  className="text-muted hover:text-ink disabled:opacity-20 disabled:cursor-not-allowed"><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 9l6 6 6-6"/></svg></button>
                              </span>
                              <span className={`flex-1 min-w-0 truncate ${g ? '' : 'text-red-600'}`}>
                                {g ? g.name : `삭제된 장비 (${p.id})`}
                                {catLabel && <span className="text-[10px] text-muted border border-line px-1 py-px ml-1.5 align-middle">{catLabel}</span>}
                                {g && <span className="font-mono text-[11px] text-muted ml-1.5">{won(g.price)}/일 · 보유 {g.stock}대</span>}
                              </span>
                              <label className="text-[11px] text-muted shrink-0">수량</label>
                              <input type="number" min="1" max="20" value={p.qty}
                                onChange={e => setParts(parts.map(x => x.id === p.id ? { ...x, qty: Math.max(1, Math.min(20, parseInt(e.target.value) || 1)) } : x))}
                                className="w-14 text-[13px] font-mono text-center border border-line focus:border-ink outline-none px-1 py-1 bg-bg"/>
                              <button onClick={() => setParts(parts.filter(x => x.id !== p.id))} className="text-muted hover:text-ink p-1 shrink-0" aria-label="빼기">
                                <Ico.trash className="w-3.5 h-3.5"/>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <input value={setPickQ[s.id] || ''} onChange={e => setSetPickQ(q => ({ ...q, [s.id]: e.target.value }))}
                      placeholder="+ 구성 장비 검색 (예: FX3, 24-70)"
                      className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent"/>
                    {pq && (
                      <div className="border border-t-0 border-line divide-y divide-line">
                        {results.length === 0 && <div className="px-2 py-2 text-[12px] text-muted">검색 결과가 없습니다.</div>}
                        {results.map(g => (
                          <button key={g.id} onClick={() => addPart(g.id)}
                            className="w-full flex items-center gap-2 px-2 py-1.5 text-left text-[13px] hover:bg-[#F7F7F7]">
                            <Ico.plus className="w-3.5 h-3.5 text-muted shrink-0"/>
                            <span className="flex-1 min-w-0 truncate">{g.name}</span>
                            <span className="font-mono text-[12px] text-muted shrink-0">{won(g.price)}/일</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {parts.length > 0 ? (
                      <p className="text-[12px] text-muted mt-1.5">홈페이지 표시: {s.items || partsSummary(parts)}</p>
                    ) : (
                      <>
                        <textarea value={s.items} onChange={e => upd({ items:e.target.value })} rows={2}
                          placeholder="(예전 방식) 구성품을 글로 적기 — 위에서 장비를 담으면 자동으로 바뀝니다"
                          className="w-full mt-2 border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent resize-none"/>
                        <p className="text-[12px] text-amber-600 mt-1">구성 장비를 담아 두면 정가가 자동 계산되고, 세트 대여 시 구성 장비 재고·번호도 함께 집계됩니다.</p>
                      </>
                    )}
                    {stale && (
                      <button onClick={() => setParts(parts)} className="mt-1.5 text-[12px] border border-amber-500 text-amber-700 px-2 py-1">
                        장비 정가가 바뀌었어요 — 정가·구성품 다시 계산 ({won(autoList)})
                      </button>
                    )}
                  </div>
                  <div className="mb-3">
                    <label className="text-[12px] text-muted block mb-1">비고 (선택) <span className="text-muted">— 홈페이지 세트 카드와 세트 상세에서 세트 이름 바로 아래에 보입니다 · Enter로 줄 바꿈</span></label>
                    <textarea value={s.note || ''} onChange={e => upd({ note:e.target.value })} rows={3}
                      className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent resize-y"/>
                  </div>
                  <div>
                    <label className="text-[12px] text-muted block mb-1">상단 표기 (선택) <span className="text-muted">— 세트 상세 맨 위 작은 # 글씨. 비워 두면 내부 코드 #{s.id.toUpperCase()} 가 그대로 보입니다</span></label>
                    <div className="flex items-center border border-line focus-within:border-ink">
                      <span className="pl-2 text-[13px] font-mono text-muted">#</span>
                      <input value={s.tag || ''} onChange={e => upd({ tag: e.target.value.replace(/^#+/, '') })} placeholder={s.id.toUpperCase()}
                        className="flex-1 min-w-0 outline-none px-1 py-2 text-[13px] font-mono bg-transparent"/>
                    </div>
                  </div>
                </div>
              );
            })}
            {dSets.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 세트 상품이 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 베스트 아이템 설정 ── */}
      {tab==='best' && (
        <div>
          <p className="text-[14px] text-muted mb-2">홈 화면 "베스트 아이템"에 노출할 장비를 선택합니다. (권장 3개, 선택 순서대로 노출 · 미선택 시 기본 3개)</p>
          <div className="text-[13px] mb-5">선택됨 <span className="font-bold">{dBestIds.length}</span>개</div>
          <div className="border border-line divide-y divide-line max-h-[60vh] overflow-y-auto">
            {equipment.map(e => {
              const on = dBestIds.includes(e.id);
              const order = dBestIds.indexOf(e.id) + 1;
              return (
                <button key={e.id} onClick={() => setDBestIds(prev => on ? prev.filter(id=>id!==e.id) : [...prev, e.id])}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[#F7F7F7]">
                  <span className={`w-5 h-5 border flex items-center justify-center shrink-0 ${on ? 'bg-ink border-ink' : 'border-line'}`}>
                    {on && <span className="font-mono text-[11px] text-bg">{order}</span>}
                  </span>
                  <span className="font-mono text-[11px] text-muted w-16 shrink-0">{CATEGORIES.find(c=>c.id===e.cat)?.label}</span>
                  <span className="text-[14px] flex-1 min-w-0 truncate">{e.name}</span>
                  <span className="font-mono text-[13px] text-muted shrink-0">{priceLabel(e.price)}</span>
                </button>
              );
            })}
          </div>
          {dBestIds.length > 0 && (
            <button onClick={() => setDBestIds([])} className="mt-4 text-[13px] border border-line hover:border-ink px-4 py-2">전체 해제</button>
          )}
        </div>
      )}

      {/* ── 팝업 공지 관리 ── */}
      {tab==='notice' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">사이트 방문 시 뜨는 팝업 공지입니다. 제목·내용·이미지를 넣을 수 있고, 여러 개면 하나씩 차례로 표시됩니다. 방문자가 "오늘 하루 보지 않기"를 누르면 그날은 다시 뜨지 않아요.</p>
            <button onClick={() => setDNotices(prev => [...prev, { id:'ntc_'+Date.now().toString().slice(-6), title:'', content:'', imageUrl:'', active:true }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 공지 추가</button>
          </div>
          <div className="space-y-4">
            {dNotices.map((nt, i) => {
              const upd = (patch) => setDNotices(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              return (
                <div key={nt.id} className={`border p-4 ${nt.active===false ? 'border-line opacity-60' : 'border-ink'}`}>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <label className="inline-flex items-center gap-2 text-[13px] cursor-pointer">
                      <span onClick={() => upd({ active: nt.active===false })}
                        className={`w-9 h-5 rounded-full relative transition-colors ${nt.active!==false ? 'bg-ink' : 'bg-line'}`}>
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-bg transition-all ${nt.active!==false ? 'left-[18px]' : 'left-0.5'}`}/>
                      </span>
                      {nt.active!==false ? '노출 중' : '숨김'}
                    </label>
                    <button onClick={() => setDNotices(prev => prev.filter((_,idx)=>idx!==i))} className="text-muted hover:text-ink p-1 shrink-0"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                  <div className="grid md:grid-cols-[180px_1fr] gap-4">
                    {/* 이미지 */}
                    <div>
                      <div className="aspect-[16/10] border border-line overflow-hidden bg-[#F0F0F0] flex items-center justify-center mb-2">
                        {nt.imageUrl
                          ? <img src={nt.imageUrl} alt="공지 이미지" className="w-full h-full object-cover"/>
                          : <span className="text-[12px] text-muted">이미지 미리보기</span>}
                      </div>
                      <ImageInput value={nt.imageUrl} onChange={v => upd({ imageUrl:v })} placeholder="이미지 주소 (선택)"/>
                    </div>
                    {/* 텍스트 */}
                    <div className="space-y-3">
                      <div>
                        <label className="text-[12px] text-muted block mb-1">제목</label>
                        <input value={nt.title} onChange={e => upd({ title:e.target.value })} placeholder="예) 추석 연휴 휴무 안내"
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] bg-transparent"/>
                      </div>
                      <div>
                        <label className="text-[12px] text-muted block mb-1">내용</label>
                        <textarea value={nt.content} onChange={e => upd({ content:e.target.value })} rows={4} placeholder="공지 내용을 입력하세요."
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent resize-none"/>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {dNotices.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 팝업 공지가 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 제조사 관리 ── */}
      {tab==='brand' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">홈 화면 "제조사별 보기" 카드입니다. 이름·태그·검색어·이미지를 설정합니다. (검색어 = 클릭 시 해당 제조사 장비를 찾는 키워드)</p>
            <button onClick={() => setDBrands(prev => [...prev, { id:'br_'+Date.now().toString().slice(-6), name:'새 제조사', q:'', tag:'', imageUrl:'' }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 제조사 추가</button>
          </div>
          <div className="space-y-3">
            {dBrands.map((b, i) => {
              const upd = (patch) => setDBrands(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              return (
                <div key={b.id} className="border border-line p-4 flex flex-col md:flex-row gap-4">
                  <div className="w-full md:w-40 aspect-[4/3] border border-line overflow-hidden bg-[#F0F0F0] shrink-0 flex items-center justify-center">
                    {b.imageUrl ? <img src={b.imageUrl} alt={b.name} className="w-full h-full object-cover"/> : <span className="font-display text-xl text-muted/50">{b.name||'미리보기'}</span>}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="text-[12px] text-muted block mb-1">이름</label>
                        <input value={b.name} onChange={e => upd({ name:e.target.value })} placeholder="SONY"
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] bg-transparent"/>
                      </div>
                      <div className="flex-1">
                        <label className="text-[12px] text-muted block mb-1">태그(설명)</label>
                        <input value={b.tag} onChange={e => upd({ tag:e.target.value })} placeholder="시네마·미러리스"
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent"/>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="text-[12px] text-muted block mb-1">검색어 (클릭 시)</label>
                        <input value={b.q} onChange={e => upd({ q:e.target.value })} placeholder="Sony"
                          className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent"/>
                      </div>
                      <div className="flex-[2]">
                        <ImageInput label="이미지 (URL 또는 업로드)" value={b.imageUrl} onChange={v => upd({ imageUrl:v })}/>
                      </div>
                    </div>
                  </div>
                  <div className="flex md:flex-col gap-1 shrink-0">
                    <button onClick={() => i>0 && setDBrands(prev => { const a=[...prev]; [a[i-1],a[i]]=[a[i],a[i-1]]; return a; })}
                      disabled={i===0} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↑</button>
                    <button onClick={() => i<dBrands.length-1 && setDBrands(prev => { const a=[...prev]; [a[i+1],a[i]]=[a[i],a[i+1]]; return a; })}
                      disabled={i===dBrands.length-1} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↓</button>
                    <button onClick={() => setDBrands(prev => prev.filter((_,idx)=>idx!==i))}
                      className="text-muted hover:text-ink p-1"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                </div>
              );
            })}
            {dBrands.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 제조사가 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 할인 이벤트 관리 ── */}
      {tab==='discount' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">장바구니에서 고객이 직접 선택해 적용하는 할인입니다. 노출 중인 할인만 장바구니에 나타나며, 최소 금액(소계) 조건을 채워야 선택할 수 있어요.</p>
            <button onClick={() => setDDiscounts(prev => [...prev, { id:'dc_'+Date.now().toString().slice(-6), label:'새 할인', type:'percent', value:10, min:0, active:true }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 할인 추가</button>
          </div>
          <div className="space-y-3">
            {dDiscounts.map((d, i) => {
              const upd = (patch) => setDDiscounts(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              return (
                <div key={d.id} className={`border p-4 ${d.active===false ? 'border-line opacity-60' : 'border-ink'}`}>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <label className="inline-flex items-center gap-2 text-[13px] cursor-pointer">
                      <span onClick={() => upd({ active: d.active===false })}
                        className={`w-9 h-5 rounded-full relative transition-colors ${d.active!==false ? 'bg-ink' : 'bg-line'}`}>
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-bg transition-all ${d.active!==false ? 'left-[18px]' : 'left-0.5'}`}/>
                      </span>
                      {d.active!==false ? '노출 중' : '숨김'}
                    </label>
                    <button onClick={() => setDDiscounts(prev => prev.filter((_,idx)=>idx!==i))} className="text-muted hover:text-ink p-1 shrink-0"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="md:col-span-2">
                      <label className="text-[12px] text-muted block mb-1">할인 이름</label>
                      <input value={d.label} onChange={e => upd({ label:e.target.value })} placeholder="예) 인천 소재 학생 30% 할인"
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] bg-transparent"/>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">할인 방식</label>
                      <div className="flex gap-1">
                        <button onClick={() => upd({ type:'percent' })}
                          className={`flex-1 py-2 text-[13px] border ${d.type==='percent' ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>퍼센트(%)</button>
                        <button onClick={() => upd({ type:'amount' })}
                          className={`flex-1 py-2 text-[13px] border ${d.type==='amount' ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>정액(원)</button>
                      </div>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">{d.type==='amount' ? '할인 금액(원)' : '할인율(%)'}</label>
                      <input type="number" value={d.value} onChange={e => upd({ value:Math.max(0,parseInt(e.target.value)||0) })}
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] font-mono bg-transparent"/>
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[12px] text-muted block mb-1">최소 금액 조건 (소계, 원) · 0이면 조건 없음</label>
                      <input type="number" value={d.min} onChange={e => upd({ min:Math.max(0,parseInt(e.target.value)||0) })}
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] font-mono bg-transparent"/>
                    </div>
                  </div>
                  <div className="mt-2 text-[12px] text-muted">
                    미리보기: <span className="text-ink font-bold">{d.label}</span> · {d.type==='amount' ? `-${won(d.value)}` : `-${d.value}%`}{d.min>0 ? ` · ${won(d.min)} 이상` : ''}
                  </div>
                </div>
              );
            })}
            {dDiscounts.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 할인 이벤트가 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 촬영 영상(WORKS) 관리 ── */}
      {tab==='works' && (
        <div>
          <div className="flex justify-between items-center mb-5">
            <p className="text-[14px] text-muted">홈 화면 "스케아트 렌탈 장비 촬영 영상" 섹션입니다. 유튜브 링크와 설명을 넣으면 영상을 누를 때 좌측 영상·우측 설명 팝업이 떠요. <span className="text-ink">아래 "변경사항 저장"을 눌러야 반영</span>됩니다.</p>
            <button onClick={() => setDWorks(prev => [...prev, { id:'wk_'+Date.now().toString().slice(-6), youtubeId:'', title:'', gear:'', desc:'' }])}
              className="text-[13px] bg-ink text-bg px-4 py-2 hover-lift inline-flex items-center gap-2 shrink-0"><Ico.plus className="w-3.5 h-3.5"/> 영상 추가</button>
          </div>
          <div className="space-y-4">
            {dWorks.map((w, i) => {
              const upd = (patch) => setDWorks(prev => prev.map((x,idx) => idx===i ? { ...x, ...patch } : x));
              const vid = youtubeId(w.youtubeId);
              return (
                <div key={w.id} className="border border-line p-4 flex flex-col md:flex-row gap-4">
                  {/* 썸네일 미리보기 */}
                  <div className="w-full md:w-48 aspect-video border border-line overflow-hidden bg-[#F0F0F0] shrink-0 flex items-center justify-center">
                    {vid
                      ? <img src={`https://img.youtube.com/vi/${vid}/hqdefault.jpg`} alt="썸네일" className="w-full h-full object-cover"/>
                      : <span className="text-[12px] text-muted">미리보기</span>}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <label className="text-[12px] text-muted block mb-1">유튜브 링크 또는 영상 ID</label>
                      <input value={w.youtubeId} onChange={e => upd({ youtubeId:e.target.value })} placeholder="https://youtu.be/xxxxxxxxxxx"
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent"/>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">제목</label>
                      <input value={w.title} onChange={e => upd({ title:e.target.value })} placeholder="예) OO 브랜드 필름"
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[14px] bg-transparent"/>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">사용 장비 (선택)</label>
                      <input value={w.gear} onChange={e => upd({ gear:e.target.value })} placeholder="예) FX9 + 2470GM2 + 난라이트 200s"
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent"/>
                    </div>
                    <div>
                      <label className="text-[12px] text-muted block mb-1">설명 (선택)</label>
                      <textarea value={w.desc} onChange={e => upd({ desc:e.target.value })} rows={2} placeholder="영상 소개, 촬영 정보 등"
                        className="w-full border border-line focus:border-ink outline-none px-2 py-2 text-[13px] bg-transparent resize-none"/>
                    </div>
                  </div>
                  <div className="flex md:flex-col gap-1 shrink-0">
                    <button onClick={() => i>0 && setDWorks(prev => { const a=[...prev]; [a[i-1],a[i]]=[a[i],a[i-1]]; return a; })}
                      disabled={i===0} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↑</button>
                    <button onClick={() => i<dWorks.length-1 && setDWorks(prev => { const a=[...prev]; [a[i+1],a[i]]=[a[i],a[i+1]]; return a; })}
                      disabled={i===dWorks.length-1} className="text-[12px] border border-line hover:border-ink px-2 py-1 disabled:opacity-30">↓</button>
                    <button onClick={() => setDWorks(prev => prev.filter((_,idx)=>idx!==i))}
                      className="text-muted hover:text-ink p-1"><Ico.trash className="w-4 h-4"/></button>
                  </div>
                </div>
              );
            })}
            {dWorks.length === 0 && <div className="border border-line py-12 text-center text-muted text-[14px]">등록된 촬영 영상이 없습니다.</div>}
          </div>
        </div>
      )}

      {/* ── 콘텐츠 탭 하단 저장 바 ── */}
      {CONTENT_TABS.includes(tab) && (
        <div className="sticky bottom-0 left-0 right-0 mt-8 -mx-6 md:-mx-10 px-6 md:px-10 py-4 bg-bg/95 backdrop-blur border-t border-line flex items-center justify-between gap-3 z-30">
          <span className="text-[13px] text-muted">
            {savedFlash ? <span className="text-ink font-bold">✓ 저장되었습니다</span>
              : dirty ? <span className="text-ink">저장하지 않은 변경사항이 있어요</span>
              : '변경사항 없음'}
          </span>
          <div className="flex gap-2">
            <button onClick={resetDraft} disabled={!dirty}
              className="text-[13px] border border-line hover:border-ink px-4 py-2.5 disabled:opacity-30">되돌리기</button>
            <button onClick={saveDraft} disabled={!dirty}
              className="text-[13px] bg-ink text-bg px-6 py-2.5 hover-lift disabled:opacity-40 inline-flex items-center gap-2">
              <Ico.check className="w-4 h-4"/> 변경사항 저장
            </button>
          </div>
        </div>
      )}

      {quoteOrder && <QuoteModal order={quoteOrder} equipment={equipment} sets={sets} onClose={() => setQuoteOrder(null)}/>}
      {contractOrder && <ContractModal order={contractOrder} equipment={equipment} sets={sets} onClose={() => setContractOrder(null)}/>}
      {editing && <EquipForm form={editing} onSave={saveItem} onClose={() => setEditing(null)}/>}
      {viewing && <EquipDetailModal item={viewing} rentals={rentals} equipment={equipment} sets={sets}
        onAdd={addRentals} onRemove={removeRental} onUpdate={updateRentals}
        onEdit={startEdit} onClose={() => setViewing(null)}/>}
    </section>
  );
}
