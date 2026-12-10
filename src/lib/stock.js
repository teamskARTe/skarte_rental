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
