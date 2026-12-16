import { useState, useEffect, useMemo } from 'react';
import { sb, store } from '../../lib/supabase';
import { copyText } from '../../lib/format';

// 위탁자별 정산 링크 관리 (관리자 대시보드)
// 위탁자마다 전용 링크(/settle?key=...)가 있고, 링크에는 그 위탁자가 맡긴 장비가 들어간 예약만 보입니다.
// 위탁자 목록은 서버의 consignors 테이블(관리자 전용)에 저장합니다. 로컬 모드에서는 이 브라우저에 저장합니다.
const LOCAL_KEY = 'skeart_consignors';

const genKey = () => {
  try {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '');
  }
};

export function ConsignorPanel({ equipment }) {
  const [list, setList] = useState(null);       // null = 불러오는 중
  const [err, setErr] = useState('');
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState(null);    // 장비를 고르는 중인 위탁자
  const [draftGear, setDraftGear] = useState([]);
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(null);

  const load = async () => {
    setErr('');
    if (!sb) { setList(store.read(LOCAL_KEY, [])); return; }
    const { data, error } = await sb.from('consignors').select('id,name,key,gear_ids,created_at').order('created_at');
    if (error) {
      setList([]);
      setErr(/consignors/.test(error.message || '') || error.code === '42P01' || error.code === 'PGRST205'
        ? '서버에 위탁자 기능이 아직 없습니다. SQL Editor에서 0013_settlement_link.sql 을 실행해 주세요.'
        : `위탁자 목록을 불러오지 못했습니다: ${error.message}`);
      return;
    }
    setList((data || []).map(r => ({ id: r.id, name: r.name, key: r.key, gearIds: Array.isArray(r.gear_ids) ? r.gear_ids : [] })));
  };
  useEffect(() => { load(); }, []);

  // 저장 (한 명) — 서버에 먼저 쓰고 성공하면 화면 반영
  const save = async (c) => {
    if (!sb) {
      const next = (list || []).some(x => x.id === c.id) ? list.map(x => x.id === c.id ? c : x) : [...(list || []), c];
      store.write(LOCAL_KEY, next); setList(next); return true;
    }
    const { error } = await sb.from('consignors').upsert({ id: c.id, name: c.name, key: c.key, gear_ids: c.gearIds, updated_at: new Date().toISOString() });
    if (error) { alert(`저장하지 못했습니다: ${error.message}`); return false; }
    setList(prev => (prev || []).some(x => x.id === c.id) ? prev.map(x => x.id === c.id ? c : x) : [...(prev || []), c]);
    return true;
  };
  const remove = async (c) => {
    if (!confirm(`위탁자 "${c.name}"을(를) 삭제할까요?\n이 위탁자의 정산 링크는 더 이상 열리지 않습니다.`)) return;
    if (!sb) { const next = list.filter(x => x.id !== c.id); store.write(LOCAL_KEY, next); setList(next); return; }
    const { error } = await sb.from('consignors').delete().eq('id', c.id);
    if (error) { alert(`삭제하지 못했습니다: ${error.message}`); return; }
    setList(prev => prev.filter(x => x.id !== c.id));
  };

  const add = async () => {
    const name = newName.trim();
    if (!name) return;
    const c = { id: `c${Date.now().toString(36)}`, name, key: genKey(), gearIds: [] };
    if (await save(c)) { setNewName(''); setEditId(c.id); setDraftGear([]); setQ(''); }
  };

  const urlOf = (c) => `${window.location.origin}/settle?key=${c.key}`;
  const gearName = (id) => equipment.find(e => e.id === id)?.name || `(삭제된 장비 ${id})`;
  // 다른 위탁자가 이미 맡긴 장비 (한 장비는 한 위탁자에게만)
  const ownerOf = useMemo(() => {
    const m = {};
    (list || []).forEach(c => c.gearIds.forEach(g => { m[g] = c; }));
    return m;
  }, [list]);
  const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
  const shown = equipment.filter(e => !q || norm(e.name).includes(norm(q)) || norm(e.sub).includes(norm(q)));

  return (
    <div className="border border-line p-4 md:p-5 mb-5">
      <div className="flex items-center justify-between gap-3 mb-1">
        <span className="font-mono text-[12px] uppercase tracking-wider text-muted">위탁자별 정산 링크</span>
      </div>
      <p className="text-[12px] text-muted mb-3 leading-relaxed">
        위탁자마다 전용 링크가 따로 있습니다. 링크에는 <span className="text-ink">그 위탁자가 맡긴 장비가 들어간 수락·완료 예약만</span> 보이고,
        한 예약에 다른 장비가 섞여 있어도 위탁 장비 줄과 그 몫의 정상금액·할인률·최종금액만 보입니다. 연락처·메모는 보이지 않습니다.
      </p>

      {err && <div className="text-[12px] text-red-600 border border-red-300 bg-red-50 px-3 py-2 mb-3">{err}</div>}
      {list === null && <div className="text-[13px] text-muted py-2">불러오는 중…</div>}

      {list && list.length === 0 && !err && <div className="text-[13px] text-muted py-2">등록된 위탁자가 없습니다.</div>}

      <div className="space-y-3">
        {(list || []).map(c => (
          <div key={c.id} className="border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-bold text-[14px]">{c.name}</span>
                <span className="text-[12px] text-muted ml-2">맡긴 장비 {c.gearIds.length}개</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button onClick={() => { if (editId === c.id) { setEditId(null); return; } setEditId(c.id); setDraftGear(c.gearIds); setQ(''); }}
                  className={`text-[12px] px-3 py-1.5 border ${editId === c.id ? 'bg-ink text-bg border-ink' : 'border-line hover:border-ink'}`}>장비 선택</button>
                <button onClick={() => { if (confirm(`"${c.name}" 링크를 재발급하면 기존 링크는 더 이상 열리지 않습니다. 새 링크를 다시 보내야 해요. 계속할까요?`)) save({ ...c, key: genKey() }); }}
                  className="text-[12px] px-3 py-1.5 border border-line hover:border-ink text-muted">키 재발급</button>
                <button onClick={() => remove(c)} className="text-[12px] px-3 py-1.5 border border-line hover:border-ink text-muted">삭제</button>
              </div>
            </div>
            {c.gearIds.length > 0 && (
              <div className="text-[12px] text-muted mt-1.5 leading-relaxed">{c.gearIds.map(gearName).join(' · ')}</div>
            )}
            <div className="flex gap-2 mt-2">
              <input readOnly value={urlOf(c)} onClick={e => e.target.select()}
                className="flex-1 min-w-0 border border-line px-3 py-2 text-[12px] font-mono bg-[#FAFAFA] outline-none"/>
              <button onClick={() => copyText(urlOf(c)).then(ok => { setCopied(ok ? c.id : null); setTimeout(() => setCopied(null), 2000); })}
                className="shrink-0 bg-ink text-bg px-3 py-2 text-[12px] hover-lift">{copied === c.id ? '복사됨 ✓' : '복사'}</button>
              <a href={urlOf(c)} target="_blank" rel="noopener noreferrer"
                className="shrink-0 border border-line hover:border-ink px-3 py-2 text-[12px] inline-flex items-center">미리보기</a>
            </div>

            {editId === c.id && (
              <div className="mt-3 border-t border-line pt-3">
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="장비 이름 검색"
                  className="w-full text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-transparent mb-2"/>
                <div className="max-h-[260px] overflow-y-auto border border-line divide-y divide-line">
                  {shown.map(e => {
                    const on = draftGear.includes(e.id);
                    const other = ownerOf[e.id] && ownerOf[e.id].id !== c.id ? ownerOf[e.id] : null;
                    return (
                      <label key={e.id} className={`flex items-center gap-2 px-3 py-1.5 text-[13px] ${other ? 'text-muted' : 'cursor-pointer hover:bg-[#F7F7F7]'}`}>
                        <input type="checkbox" checked={on} disabled={!!other}
                          onChange={() => setDraftGear(d => on ? d.filter(x => x !== e.id) : [...d, e.id])}/>
                        <span className="flex-1 min-w-0 truncate">{e.name}</span>
                        {other && <span className="text-[11px] shrink-0">{other.name} 위탁</span>}
                      </label>
                    );
                  })}
                  {shown.length === 0 && <div className="px-3 py-4 text-center text-[13px] text-muted">검색 결과가 없습니다.</div>}
                </div>
                <div className="flex justify-end gap-2 mt-2">
                  <button onClick={() => setEditId(null)} className="text-[12px] border border-line hover:border-ink px-3 py-1.5">취소</button>
                  <button onClick={async () => { if (await save({ ...c, gearIds: draftGear })) setEditId(null); }}
                    className="text-[12px] bg-ink text-bg px-4 py-1.5 hover-lift">장비 {draftGear.length}개 저장</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {!err && (
        <div className="flex gap-2 mt-3">
          <input value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()}
            placeholder="새 위탁자 이름"
            className="flex-1 min-w-0 text-[13px] border border-line focus:border-ink outline-none px-3 py-2 bg-transparent"/>
          <button onClick={add} disabled={!newName.trim()}
            className="shrink-0 bg-ink text-bg px-4 py-2 text-[13px] hover-lift disabled:opacity-40">위탁자 추가</button>
        </div>
      )}
    </div>
  );
}
