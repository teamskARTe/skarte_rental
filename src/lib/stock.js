// 재고·장비 번호 계산 공용 함수 (장비 페이지 · 상세 · 관리자 문의 수정에서 함께 사용)
import { rentalEndStr, addDaysStr } from '../data/defaults';

// 세트 예약을 구성 장비 예약으로 펼칩니다.
// 세트에 구성 장비(parts)가 등록돼 있으면, 세트 1개 예약 = 구성 장비 각각 (부품 수량 × 세트 수량) 예약.
// 원래 세트 예약도 그대로 남겨 둡니다 (세트 자체의 예약 여부 확인용).
export const expandSetRentals = (rentals, sets) => {
  const byId = new Map((sets || []).map(s => [s.id, s]));
  const out = [...(rentals || [])];
  (rentals || []).forEach(r => {
    const s = byId.get(r.gearId);
    if (!s || !Array.isArray(s.parts)) return;
    s.parts.forEach(p => {
      if (!p.id) return;
      out.push({ ...r, id: `${r.id}__${p.id}`, gearId: p.id, qty: (parseInt(p.qty) || 1) * (parseInt(r.qty) || 1), _fromSet: r.gearId });
    });
  });
  return out;
};

// [from, to] 기간(YYYY-MM-DD, 양끝 포함) 중 장비별 최대 동시 예약 수량
export const peakBookedMap = (rentals, from, to) => {
  if (!from) return {};
  const end = to && to >= from ? to : from;
  const days = [];
  for (let d = from, n = 0; d <= end && n < 120; d = addDaysStr(d, 1), n++) days.push(d);
  const byGear = {};
  (rentals || []).forEach(r => {
    if (!r.start) return;
    const rs = r.start, re = rentalEndStr(r);
    if (re < from || rs > end) return;   // 기간과 안 겹치는 예약은 건너뜀
    (byGear[r.gearId] = byGear[r.gearId] || []).push([rs, re, parseInt(r.qty) || 1]);
  });
  const peak = {};
  Object.entries(byGear).forEach(([gid, list]) => {
    let m = 0;
    days.forEach(day => {
      const n = list.reduce((s, [rs, re, q]) => (day >= rs && day <= re ? s + q : s), 0);
      if (n > m) m = n;
    });
    peak[gid] = m;
  });
  return peak;
};

// 문의의 대여 기간 [시작일, 반납일]. 날짜가 없으면 null
export const orderRange = (o) => {
  if (!o || !o.startDate) return null;
  const maxDays = (o.items || []).reduce((m, it) => Math.max(m, parseInt(it.days) || 0), 0) || 1;
  return [o.startDate, o.returnDate || addDaysStr(o.startDate, maxDays)];
};
// 두 기간이 겹치는지 (어느 한쪽 날짜를 모르면 겹친다고 봄 → 안전하게 잠금)
export const rangesOverlap = (a, b) => !a || !b || (a[0] <= b[1] && b[0] <= a[1]);

// 문의 항목에서 특정 장비에 배정된 번호들 (단품 units + 세트 구성품 partUnits)
export const unitsInOrder = (o, gearId) => {
  const out = [];
  (o.items || []).forEach(it => {
    if (it.id === gearId && Array.isArray(it.units)) out.push(...it.units);
    const pu = it.partUnits && it.partUnits[gearId];
    if (Array.isArray(pu)) out.push(...pu);
  });
  return out;
};

// ISO 시각 → 한국 시간 "YYYY-MM-DD HH:mm" (형식이 다르면 빈 문자열)
export const kstDateTime = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T/.test(String(iso))) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
};
// 문의 접수 일시 표시: 접수 시각이 있으면 "날짜 시:분", 없으면 날짜만. 수정돼 날짜가 바뀌었으면 함께 표시
export const orderWhen = (o) => {
  const at = kstDateTime(o.createdAt);
  if (!at) return o.date || '';
  return o.date && o.date !== at.slice(0, 10) ? `${at} (수정 ${o.date})` : at;
};

// ─────────────────────────────────────────────
// 문의 충돌 · 위험 판정 (관리자 문의 관리의 색깔 단추)
//   충돌(빨강): 같은 시간에 필요한 수량이 보유 수량보다 많을 때, 또는 같은 번호 장비가 시간이 겹치는 두 예약에 배정됐을 때
//   위험(주황): 앞 예약 반납과 다음 예약 픽업 사이가 3시간 안이라 수량이 빠듯할 때, 또는 같은 번호 장비가 3시간 안에 이어질 때
// 비교 대상: 캘린더의 예약 일정(수락 문의에서 등록된 예약 + 직접 등록한 예약). 다른 '대기' 문의끼리는 비교하지 않습니다.
// 원인 쪽: 렌탈(픽업) 시점에 모자라면 렌탈일, 대여 중·반납 뒤에 모자라면 반납일을 표시합니다.
// ─────────────────────────────────────────────
export const BUFFER_MIN = 180;   // 3시간

// "YYYY-MM-DD" + "HH:mm" → 분 단위 숫자. 시간이 없으면 시작은 0시, 끝은 24시로 봅니다(보수적).
const toMin = (date, time, isEnd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return null;
  const base = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 60000;
  const t = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!t) return base + (isEnd ? 1440 : 0);
  return base + (+t[1]) * 60 + (+t[2]);
};
const fmtMin = (v) => {
  const d = new Date(v * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

// 한 항목(장비 또는 세트)을 실제 장비 단위로 펼칩니다: [{ gearId, qty, units }]
const expandItem = (gearId, qty, units, partUnits, setById) => {
  const s = setById.get(gearId);
  if (s && Array.isArray(s.parts) && s.parts.length) {
    return s.parts.filter(p => p.id).map(p => ({
      gearId: p.id,
      qty: (parseInt(p.qty) || 1) * qty,
      units: Array.isArray(partUnits?.[p.id]) ? partUnits[p.id] : [],
    }));
  }
  return [{ gearId, qty, units: Array.isArray(units) ? units : [] }];
};

// 문의 → 예약 구간들 (수락할 때 캘린더에 등록되는 방식과 같게: 가장 긴 항목은 문의 반납일, 짧은 항목은 시작일+일수)
export const orderBookings = (o, setById) => {
  if (!o || !o.startDate || !Array.isArray(o.items)) return [];
  const maxDays = o.items.reduce((m, it) => Math.max(m, parseInt(it.days) || 0), 0);
  const out = [];
  o.items.forEach(it => {
    if (!it.id) return;
    const d = parseInt(it.days) || 1;
    const endDate = (d === maxDays && o.returnDate) ? o.returnDate : addDaysStr(o.startDate, d);
    const s = toMin(o.startDate, o.startTime, false);
    const e = toMin(endDate, o.returnTime, true);
    if (s == null || e == null) return;
    expandItem(it.id, parseInt(it.qty) || 1, it.units, it.partUnits, setById)
      .forEach(x => out.push({ ...x, s, e: Math.max(e, s + 1) }));
  });
  return out;
};

// 캘린더 예약 → 예약 구간들
const rentalBookings = (r, setById, label) => {
  if (!r || !r.start) return [];
  const s = toMin(r.start, r.startTime, false);
  const e = toMin(rentalEndStr(r), r.endTime, true);
  if (s == null || e == null) return [];
  return expandItem(r.gearId, parseInt(r.qty) || 1, r.units, r.partUnits, setById)
    .map(x => ({ ...x, s, e: Math.max(e, s + 1), label }));
};

// 결과: Map(문의 id → { level: 'conflict'|'risk', start: level|null, end: level|null, reasons: [{ lvl, text }] })
// 문제가 없는 문의는 Map에 없습니다.
export const orderClashes = ({ orders, rentals, equipment, sets, nowMin }) => {
  const setById = new Map((sets || []).map(s => [s.id, s]));
  const stockOf = (gid) => {
    const g = (equipment || []).find(e => e.id === gid);
    if (g) return parseInt(g.stock) || 0;
    if (setById.has(gid)) return 1;   // 구성 장비가 없는 세트는 1개로 봅니다
    return null;                      // 알 수 없는 장비는 판정하지 않음
  };
  const nameOf = (gid) => (equipment || []).find(e => e.id === gid)?.name || setById.get(gid)?.name || gid;
  const orderById = new Map((orders || []).map(o => [o.id, o]));
  const linkedOrder = (r) => {
    if (r.fromOrderId != null) return orderById.get(r.fromOrderId) || null;
    if (r.fromOrder != null) return (orders || []).find(o => o.refNo != null && o.refNo === r.fromOrder) || null;
    return null;
  };

  // 비교 대상 예약 (장비별). 완료·대기·거절된 문의에 붙은 예약은 빼고, 직접 등록한 예약은 포함합니다.
  const others = new Map();
  (rentals || []).forEach(r => {
    const lo = linkedOrder(r);
    if (lo && (lo.status || 'pending') !== 'accepted') return;
    const ownerId = lo ? lo.id : null;
    const label = lo ? `#${lo.refNo || lo.id}` : (r.renter ? `${r.renter}(직접 등록)` : '직접 등록 예약');
    rentalBookings(r, setById, label).forEach(b => {
      if (!others.has(b.gearId)) others.set(b.gearId, []);
      others.get(b.gearId).push({ ...b, ownerId, rid: r.id });
    });
  });

  const now = nowMin ?? Math.floor(Date.now() / 60000) + 9 * 60;   // 한국 시간 기준 분
  const out = new Map();
  (orders || []).forEach(o => {
    const st = o.status || 'pending';
    if (o.type === 'extra' || !['pending', 'accepted', 'modified'].includes(st)) return;
    const mine = orderBookings(o, setById);
    if (!mine.length) return;
    if (Math.max(...mine.map(b => b.e)) < now) return;   // 이미 반납 시각이 지난 문의는 판정하지 않음

    const res = { start: null, end: null, reasons: [] };
    const bump = (side, lvl, why) => {
      if (lvl === 'risk' && res[side] === 'conflict') return;   // 이미 충돌인 쪽은 위험 설명을 덧붙이지 않음
      res[side] = lvl === 'conflict' ? 'conflict' : (res[side] || 'risk');
      if (!res.reasons.some(x => x.text === why) && res.reasons.length < 6) res.reasons.push({ lvl, text: why });
    };

    const gears = [...new Set(mine.map(b => b.gearId))];
    gears.forEach(gid => {
      const stock = stockOf(gid);
      if (stock == null) return;
      const myB = mine.filter(b => b.gearId === gid);
      const oth = (others.get(gid) || []).filter(b => b.ownerId !== o.id);
      const all = [...myB.map(b => ({ ...b, me: true })), ...oth];

      // ① 수량: 내 구간 안의 시점마다 동시에 필요한 수량을 셉니다 (buf=0 충돌, buf=3시간 위험)
      [[0, 'conflict'], [BUFFER_MIN, 'risk']].forEach(([buf, lvl]) => {
        myB.forEach(m => {
          const lo = m.s, hi = m.e + buf;
          const points = [lo, ...all.map(b => b.s).filter(t => t > lo && t < hi)];
          points.forEach(t => {
            const live = all.filter(b => b.s <= t && t < b.e + buf);
            const need = live.reduce((a, b) => a + b.qty, 0);
            if (need <= stock) return;
            const side = t === lo ? 'start' : 'end';
            const who = [...new Set(live.filter(b => !b.me).map(b => b.label))].slice(0, 3).join(', ');
            bump(side, lvl, lvl === 'conflict'
              ? `${nameOf(gid)}: ${fmtMin(t)}에 ${need}대 필요 / 보유 ${stock}대${who ? ` (${who})` : ''}`
              : `${nameOf(gid)}: ${fmtMin(t)} 전후 반납↔픽업 간격 3시간 미만 · ${need}대 필요 / 보유 ${stock}대${who ? ` (${who})` : ''}`);
          });
        });
      });

      // ② 같은 번호 장비
      myB.forEach(m => {
        if (!m.units.length) return;
        oth.forEach(b => {
          const same = m.units.filter(u => b.units.includes(u));
          if (!same.length) return;
          const strict = b.s < m.e && m.s < b.e;
          const near = b.s < m.e + BUFFER_MIN && m.s < b.e + BUFFER_MIN;
          if (!strict && !near) return;
          const side = strict ? (b.s <= m.s ? 'start' : 'end') : (b.e <= m.s ? 'start' : 'end');
          bump(side, strict ? 'conflict' : 'risk',
            `${nameOf(gid)} ${same.join(', ')}번: ${b.label}${strict ? '와 시간이 겹침' : '와 3시간 안에 이어짐'}`);
        });
      });
    });

    if (res.start || res.end) {
      res.level = (res.start === 'conflict' || res.end === 'conflict') ? 'conflict' : 'risk';
      out.set(o.id, res);
    }
  });
  return out;
};
