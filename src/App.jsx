import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Footer } from './components/Footer';
import { Nav } from './components/Nav';
import { EquipCtx, SiteCtx, CategoriesCtx } from './context';
import { ADMIN_EMAIL, ROLE_USER, isAdminUser, roleOf, CATEGORIES, DEFAULT_BRANDS, DEFAULT_DISCOUNTS, DEFAULT_EQUIPMENT, DEFAULT_EVENT_BANNERS, DEFAULT_HOME_BANNER, DEFAULT_NOTICES, DEFAULT_SETS, seedRentals, DEFAULT_WORKS, addDaysStr, rentalLinkedTo } from './data/defaults';
import { AdminPage } from './features/admin/AdminPage';
import { AuthModal } from './features/auth/AuthModal';
import { MyPage } from './features/auth/MyPage';
import { RequireLogin } from './features/auth/RequireLogin';
import { CartPanel } from './features/cart/CartPanel';
import { NoticePopup } from './features/content/NoticePopup';
import { DetailModal } from './features/equipment/DetailModal';
import { GearPage } from './features/equipment/GearPage';
import { sb, store, CLOUD_KEYS, onWriteError, getLastLoadError, rowsApi, clearPrivateLocal } from './lib/supabase';
import { hashPassword, verifyPassword } from './lib/auth';
import { copyText } from './lib/format';
import { mergeListById, diffRows } from './lib/merge';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { ExtraGearPage } from './pages/ExtraGearPage';
import { LookupPage } from './pages/LookupPage';
import { LocationPage } from './pages/LocationPage';

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  // URL ↔ page 매핑
  const PATH_TO_PAGE = { '/': 'home', '/gear': 'gear', '/guide': 'guide', '/extra': 'extra', '/lookup': 'lookup', '/location': 'location', '/mypage': 'mypage', '/admin': 'admin' };
  const PAGE_TO_PATH = { home: '/', gear: '/gear', guide: '/guide', extra: '/extra', lookup: '/lookup', location: '/location', mypage: '/mypage', admin: '/admin' };
  const page = PATH_TO_PAGE[location.pathname] || 'home';
  const setPage = (p) => { navigate(PAGE_TO_PATH[p] || '/'); window.scrollTo(0, 0); };
  const [category, setCategory] = useState('all');
  const [loaded, setLoaded] = useState(false);
  const [gearSearch, setGearSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [cart, setCart] = useState(() => store.read('skeart_cart', []));
  const [cartOpen, setCartOpen] = useState(false);
  const [cartPrefill, setCartPrefill] = useState(null); // 마이페이지에서 기존 문의를 수정할 때 장바구니 초기값
  const [toast, setToast] = useState(null);

  // 인증 / 위시 / 주문 / 장비
  const [user, setUser] = useState(() => store.read('skeart_session', null));
  const [authOpen, setAuthOpen] = useState(false);
  const [wishlist, setWishlist] = useState(() => store.read('skeart_wishlist', []));
  // 문의·예약은 클라우드 연결 시 전용 테이블에서 권한에 맞게 불러옵니다 (아래 "문의·예약 불러오기").
  // 관리자 = 전체, 로그인 회원 = 본인 문의 + 재고 현황, 손님 = 재고 현황만.
  const [orders, setOrders] = useState(() => sb ? [] : store.read('skeart_orders', []));
  const [equipment, setEquipment] = useState(() => store.read('skeart_equipment_v2', DEFAULT_EQUIPMENT));
  const [rentals, setRentals] = useState(() => sb ? [] : store.read('skeart_rentals_v2', seedRentals()));

  // 사이트 편집 콘텐츠 (어드민 관리)
  const [homeBanner, setHomeBanner] = useState(() => store.read('skeart_homebanner_v2', DEFAULT_HOME_BANNER));
  const [eventBanners, setEventBanners] = useState(() => store.read('skeart_eventbanners_v2', DEFAULT_EVENT_BANNERS));
  const [sets, setSets] = useState(() => store.read('skeart_sets', DEFAULT_SETS));
  const [bestIds, setBestIds] = useState(() => store.read('skeart_bestids', []));
  const [notices, setNotices] = useState(() => store.read('skeart_notices', DEFAULT_NOTICES));
  const [brands, setBrands] = useState(() => store.read('skeart_brands', DEFAULT_BRANDS));
  const [discounts, setDiscounts] = useState(() => store.read('skeart_discounts', DEFAULT_DISCOUNTS));
  const [works, setWorks] = useState(() => store.read('skeart_works', DEFAULT_WORKS));
  const [categories, setCategories] = useState(() => store.read('skeart_categories', CATEGORIES));
  // 옛 회원 목록 (관리자 회원 관리 표시용 — 비밀번호 해시는 내려오지 않음)
  const [users, setUsers] = useState(() => sb ? [] : store.read('skeart_users', []));
  // 공유 캘린더 비밀 키 (/schedule?key=... 임베드용). 클라우드 연결 시 관리자만 읽을 수 있습니다.
  const [shareKey, setShareKey] = useState(() => sb ? '' : store.read('skeart_schedule_key', ''));
  // 예전 버전이 이 브라우저에 남겨 둔 문의·예약·회원 데이터 정리
  useEffect(() => { if (sb) clearPrivateLocal(); }, []);

  // 클라우드에서 마지막으로 읽은 값(키별 JSON). 값이 그대로면 다시 쓰지 않습니다.
  // 이게 없으면 페이지가 열릴 때마다 13개 키를 전부 되써서, 방문자 모두가 DB에 쓰게 됩니다.
  const cloudSnap = useRef({});
  // 클라우드 로드 실패 여부 — 실패하면 저장을 아예 막습니다(오래된 값이 덮어쓰는 사고 방지).
  const [cloudFailed, setCloudFailed] = useState(null);   // null | 오류정보 객체
  // 저장 실패 기록 (최근 것부터). 화면에 남겨두고 복사할 수 있게 합니다.
  const [saveErrors, setSaveErrors] = useState([]);
  // 관리자 서버 로그인(Supabase Auth)이 끊긴 상태 — 화면은 로그인돼 보여도 저장이 거부됩니다.
  const [authExpired, setAuthExpired] = useState(false);

  // 목록형(배열) 키 → 저장 직전에 서버 최신값과 id 기준으로 병합합니다.
  // 두 사람이 각자 장비를 추가·수정해도 서로의 변경이 보존되어, 매번 새로고침할 필요가 없습니다.
  const LIST_SETTERS = {
    skeart_equipment_v2: setEquipment,
    skeart_sets: setSets,
    skeart_brands: setBrands,
    skeart_discounts: setDiscounts,
    skeart_notices: setNotices,
    skeart_works: setWorks,
    skeart_eventbanners_v2: setEventBanners,
    skeart_homebanner_v2: setHomeBanner,
    skeart_bestids: setBestIds,
    skeart_categories: setCategories,
  };

  const saveCloud = async (key, val) => {
    const json = JSON.stringify(val);
    if (cloudSnap.current[key] === json) return;  // 이 탭 기준 변경 없음 → 저장 안 함

    const setter = LIST_SETTERS[key];
    const baseRaw = cloudSnap.current[key];
    // 목록형이고, 불러온 기준값(base)이 있으며, 서버 연결이 있을 때만 병합 저장
    if (sb && setter && Array.isArray(val) && baseRaw !== undefined) {
      let base = null;
      try { base = JSON.parse(baseRaw); } catch (e) { base = null; }
      const server = await store.cloudReadKey(key);   // 서버 최신값 (실패 시 null)
      if (Array.isArray(base) && Array.isArray(server)) {
        const merged = mergeListById(base, val, server);
        const mergedJson = JSON.stringify(merged);
        cloudSnap.current[key] = mergedJson;
        // 병합 결과가 내 화면과 다르면(다른 사람의 변경 포함) 화면에도 반영
        if (mergedJson !== json) setter(merged);
        // 저장에 실패하면 스냅샷을 되돌려, 재로그인 후 다시 저장할 수 있게 합니다.
        store.write(key, merged).then(ok => {
          if (!ok && cloudSnap.current[key] === mergedJson) cloudSnap.current[key] = baseRaw;
        });
        return;
      }
    }
    // 그 외(단일 객체 등) 또는 병합 불가: 기존처럼 통째로 저장
    cloudSnap.current[key] = json;
    store.write(key, val).then(ok => {
      if (!ok && cloudSnap.current[key] === json) cloudSnap.current[key] = baseRaw;
    });
  };

  // ── Supabase 클라우드 데이터 초기 로드 (설정 시) ──
  useEffect(() => {
    if (!sb) { setLoaded(true); return; }
    // 휴대폰 신호가 잠깐 끊겨 첫 로드가 실패하면 장바구니 버튼이 "불러오는 중"에서 멈추므로,
    // 몇 번(약 15초 동안) 다시 시도한 뒤에만 실패로 처리합니다.
    const loadWithRetry = async () => {
      const waits = [0, 1500, 4000, 9000];
      for (let i = 0; i < waits.length; i++) {
        if (waits[i]) await new Promise(r => setTimeout(r, waits[i]));
        try {
          const map = await store.cloudLoad();
          if (map) return map;
        } catch (e) {
          if (i === waits.length - 1) throw e;
        }
      }
      return null;
    };
    loadWithRetry().then(map => {
      if (!map) {
        // 로드 실패(네트워크 등). 여기서 저장을 열어주면 이 브라우저에 남아 있던
        // 예전 값이 클라우드를 덮어써 관리자 수정본이 사라집니다. 그래서 막아둡니다.
        setCloudFailed(getLastLoadError() || { message: '서버에서 데이터를 불러오지 못했습니다.', code: 'UNKNOWN' });
        return;
      }
      if (map.skeart_equipment_v2    !== undefined) setEquipment(map.skeart_equipment_v2);
      if (map.skeart_homebanner_v2   !== undefined) setHomeBanner(map.skeart_homebanner_v2);
      if (map.skeart_eventbanners_v2 !== undefined) setEventBanners(map.skeart_eventbanners_v2);
      if (map.skeart_sets            !== undefined) setSets(map.skeart_sets);
      if (map.skeart_bestids         !== undefined) setBestIds(map.skeart_bestids);
      if (map.skeart_notices         !== undefined) setNotices(map.skeart_notices);
      if (map.skeart_brands          !== undefined) setBrands(map.skeart_brands);
      if (map.skeart_discounts       !== undefined) setDiscounts(map.skeart_discounts);
      if (map.skeart_works           !== undefined) setWorks(map.skeart_works);
      if (map.skeart_categories      !== undefined) setCategories(map.skeart_categories);

      // 방금 읽은 값을 스냅샷에 기록 → 로드 직후의 불필요한 되쓰기를 막습니다.
      CLOUD_KEYS.forEach(k => { if (map[k] !== undefined) cloudSnap.current[k] = JSON.stringify(map[k]); });
      setLoaded(true);  // 로드 성공 후에만 저장(write) 허용
    }).catch(e => {
      // cloudLoad 내부에서 못 잡은 예외까지 여기서 받아냅니다.
      setCloudFailed({ message: e.message || '알 수 없는 오류', code: 'LOAD_EXCEPTION' });
    });
  }, []);

  // 저장 실패를 관리자에게 그대로 알립니다 (예전에는 조용히 무시됐습니다).
  useEffect(() => {
    onWriteError((info) => {
      // 42501 = 서버 권한 거부. 관리자 서버 로그인이 끊긴 경우라 재로그인 안내로 대신합니다.
      if (String(info.code) === '42501') setAuthExpired(true);
      setSaveErrors(prev => [info, ...prev].slice(0, 5));
    });
  }, []);

  // 관리자 판별: 세션의 role 우선, 없으면 users 목록/ADMIN_EMAIL로 보정(기존 세션 호환)
  const isAdmin = !!user && (
    user.role ? isAdminUser(user)
              : isAdminUser(users.find(u => u.email === user.email) || user)
  );

  // ── 관리자 서버 로그인 상태 감시 ──
  // 화면의 로그인 표시(이 브라우저에 저장)와 서버 로그인(Supabase Auth)은 따로라서,
  // 서버 쪽만 끊기면 저장할 때마다 권한 오류(42501)가 납니다. 끊긴 것을 미리 감지해 안내합니다.
  useEffect(() => {
    if (!sb || !isAdmin) { setAuthExpired(false); return; }
    let on = true;
    const check = async () => {
      try {
        const { data, error } = await sb.auth.getSession();
        if (!on) return;
        if (error && error.name === 'AuthRetryableFetchError') return; // 일시적 네트워크 문제는 무시
        const em = String(data?.session?.user?.email || '').toLowerCase();
        setAuthExpired(em !== ADMIN_EMAIL);
      } catch (e) { /* 확인 실패 시 그대로 둠 */ }
    };
    check();
    const { data: sub } = sb.auth.onAuthStateChange(() => { setTimeout(check, 0); });
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { on = false; sub?.subscription?.unsubscribe(); document.removeEventListener('visibilitychange', onVis); };
  }, [isAdmin]);

  // ── 문의·예약 불러오기 (전용 테이블, 한 건 = 한 행) ──
  // privFor: 지금 화면의 문의·예약이 누구 권한으로 불러온 것인지 ('admin' | 'member' | 'guest' | 'local')
  //   관리자 화면은 'admin'으로 불러온 뒤에만 엽니다. (손님용 재고 데이터로 관리자 화면이 열리는 것 방지)
  const [privFor, setPrivFor] = useState(sb ? null : 'local');
  const [privFailed, setPrivFailed] = useState(null);
  const [privTick, setPrivTick] = useState(0);   // 다시 불러오기 신호
  const reloadPrivate = () => setPrivTick(t => t + 1);
  // 관리자: 서버에 저장된 행 스냅샷 (id → JSON). 바뀐 행만 저장하는 기준. null 이면 저장하지 않음.
  const rowSnap = useRef({ orders: null, rentals: null });
  const inflight = useRef(0);                    // 저장 중인 요청 수 (저장 중엔 새로고침을 미룸)
  const writeSeq = useRef(0);                    // 저장할 때마다 +1 (불러오는 사이에 저장이 있었는지 확인용)
  const snapOf = (list) => new Map(list.map(x => [String(x.id), JSON.stringify(x)]));
  // 접수 시각 순 (마이페이지·관리자 "최신 문의순"이 배열 순서를 씁니다)
  const byCreated = (a, b) => String(a.createdAt || a.date || '').localeCompare(String(b.createdAt || b.date || '')) || ((a.refNo || 0) - (b.refNo || 0));
  const byStart = (a, b) => String(a.start || '').localeCompare(String(b.start || '')) || String(a.id).localeCompare(String(b.id));
  // 손님 화면 재고 현황 (예약자 이름 없음) → 캘린더·재고 계산이 쓰는 모양으로
  const fromAvail = (a) => ({
    id: a.id, gearId: a.gear_id, qty: a.qty || 1, start: a.start_date || '', end: a.end_date || '',
    days: a.days || 1, startTime: a.start_time || '', endTime: a.end_time || '',
  });

  useEffect(() => {
    if (!sb || !loaded) return;
    if (inflight.current > 0) { const t = setTimeout(reloadPrivate, 1500); return () => clearTimeout(t); }
    let on = true;
    (async () => {
      try {
        await sb.auth.getSession(); // 새로고침 직후 세션 복원 대기
        if (isAdmin) {
          const seq = writeSeq.current;
          const [os, rs] = await Promise.all([rowsApi.list('orders'), rowsApi.list('rentals')]);
          if (!on) return;
          // 불러오는 사이에 관리자가 수정·저장했다면 이 결과는 낡았으니 버리고 다시 불러옵니다.
          if (seq !== writeSeq.current || inflight.current > 0) { setTimeout(reloadPrivate, 1500); return; }
          const o = os.map(r => r.data).sort(byCreated);
          const rl = rs.map(r => r.data).sort(byStart);
          rowSnap.current = { orders: snapOf(o), rentals: snapOf(rl) };   // 상태보다 먼저 → 불러온 직후 되쓰기 없음
          setOrders(o); setRentals(rl);
          setPrivFor('admin');
          setPrivFailed(null);
          // 옛 회원 목록 (이메일·이름만 — 해시 열은 서버가 내주지 않음)
          const { data: lu } = await sb.from('legacy_users').select('email,name,role,joined_at');
          if (on && lu) setUsers(lu.map(u => ({ email: u.email, name: u.name, role: u.role, joinedAt: u.joined_at })));
          // 일정 공유 키 (없으면 서버 로그인이 살아 있을 때만 새로 발급)
          const { data: sk, error: skErr } = await sb.from('app_secrets').select('value').eq('name', 'schedule_key').maybeSingle();
          if (!on || skErr) return;
          if (sk && sk.value) setShareKey(sk.value);
          else {
            const { data: ss } = await sb.auth.getSession();
            if (String(ss?.session?.user?.email || '').toLowerCase() === ADMIN_EMAIL) saveShareKey(genShareKey());
          }
        } else {
          rowSnap.current = { orders: null, rentals: null };
          const av = await rowsApi.list('rental_availability', 'id,gear_id,qty,start_date,end_date,days,start_time,end_time');
          // 로그인 회원은 본인 문의만 내려옵니다 (서버 정책). 서버 로그인이 없으면 빈 목록.
          const os = user ? await rowsApi.list('orders').catch(() => []) : [];
          if (!on) return;
          setRentals(av.map(fromAvail).sort(byStart));
          setOrders(os.map(r => r.data).sort(byCreated));
          setUsers([]); setShareKey('');
          setPrivFor(user ? 'member' : 'guest');
        }
        if (on) setPrivFailed(null);
      } catch (e) {
        if (!on) return;
        // 이미 관리자 화면을 쓰는 중에 새로고침만 실패한 경우(일시적 네트워크 등)엔 화면을 막지 않습니다.
        if (isAdmin && rowSnap.current.orders) { console.warn('[SKARTE] 문의·예약 새로고침 실패:', e.message); return; }
        setPrivFailed({ message: e.message || '문의·예약을 불러오지 못했습니다.', code: e.code || 'LOAD' });
      }
    })();
    return () => { on = false; };
  }, [loaded, isAdmin, user?.email, privTick]);

  // 관리자 화면: 다른 곳에서 들어온 새 문의가 보이도록 화면 복귀 시·1분마다 다시 불러옵니다.
  useEffect(() => {
    if (!sb || !isAdmin) return;
    const refresh = () => { if (document.visibilityState === 'visible') reloadPrivate(); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    const t = setInterval(refresh, 60000);
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); clearInterval(t); };
  }, [isAdmin]);

  // 관리자: 목록이 바뀌면 바뀐 행만 저장(추가·수정은 upsert, 빠진 행은 delete)
  const syncRows = (table, list) => {
    const snap = rowSnap.current[table];
    if (!sb || !snap) return Promise.resolve(true);
    const { next, ups, dels } = diffRows(snap, list);
    if (!ups.length && !dels.length) return Promise.resolve(true);
    rowSnap.current[table] = next;
    inflight.current++;
    writeSeq.current++;
    return Promise.all([rowsApi.upsert(table, ups), rowsApi.remove(table, dels)]).then(([okU, okD]) => {
      // 실패한 변경은 스냅샷을 되돌려, 재로그인 후 다시 저장되게 합니다.
      const cur = rowSnap.current[table];
      if (cur) {
        if (!okU) ups.forEach(x => { const id = String(x.id); if (snap.has(id)) cur.set(id, snap.get(id)); else cur.delete(id); });
        if (!okD) dels.forEach(id => cur.set(id, snap.get(id)));
      }
      return okU && okD;
    }).finally(() => { inflight.current--; });
  };
  useEffect(() => { syncRows('orders', orders); }, [orders]);
  useEffect(() => { syncRows('rentals', rentals); }, [rentals]);

  // 재로그인 후, 권한 오류로 저장되지 못한 변경을 다시 저장합니다.
  const latestCloud = useRef({});
  latestCloud.current = {
    skeart_equipment_v2: equipment,
    skeart_homebanner_v2: homeBanner, skeart_eventbanners_v2: eventBanners, skeart_sets: sets,
    skeart_bestids: bestIds, skeart_notices: notices, skeart_brands: brands,
    skeart_discounts: discounts, skeart_works: works, skeart_categories: categories,
  };
  const latestRows = useRef({});
  latestRows.current = { orders, rentals };
  const resaveAll = () => {
    if (!loaded) return;
    Object.entries(latestCloud.current).forEach(([k, v]) => saveCloud(k, v));
    // 문의·예약 미저장분을 먼저 보내고, 끝나면 서버 최신값으로 다시 불러옵니다.
    Promise.all([syncRows('orders', latestRows.current.orders), syncRows('rentals', latestRows.current.rentals)])
      .finally(reloadPrivate);
  };

  // 공유 캘린더 비밀 키: 관리자가 처음 들어오면 없을 때 자동 생성
  const genShareKey = () => {
    try {
      const a = new Uint8Array(16); crypto.getRandomValues(a);
      return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return (Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '');
    }
  };
  // 클라우드: 관리자 전용 app_secrets 에 저장 / 로컬 모드: 이 브라우저에 저장
  const saveShareKey = async (k) => {
    if (!sb) { setShareKey(k); return; }
    const { error } = await sb.from('app_secrets').upsert({ name: 'schedule_key', value: k, updated_at: new Date().toISOString() });
    if (error) { showToast(`⚠ 공유 키 저장 실패: ${error.message}`); return; }
    setShareKey(k);
  };
  useEffect(() => {
    if (!sb && loaded && isAdmin && !shareKey) setShareKey(genShareKey());
  }, [loaded, isAdmin, shareKey]);
  const regenerateShareKey = () => saveShareKey(genShareKey());

  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [page]);
  // 장비 목록에 없는(옛 더미 등) 장바구니 항목 자동 정리
  useEffect(() => {
    setCart(prev => {
      const valid = prev.filter(c => equipment.some(e => e.id === c.id) || (c.id && c.id.startsWith('set_')));
      return valid.length === prev.length ? prev : valid;
    });
  }, [equipment]);
  // 기존 예약 데이터 보정 (앱 로드 시 한 번):
  //  1) 문의 고유 id 링크(fromOrderId) 백필 — 접수번호로 유일하게 매칭되는 문의가 있을 때만
  //     (접수번호가 중복이면 어느 문의인지 알 수 없어 그대로 둡니다)
  //  2) 반납일(end)이 없으면 문의의 반납일 또는 24시간 기준(시작일+일수)으로 채움
  useEffect(() => {
    // 클라우드 연결 시엔 관리자가 전체 데이터를 불러온 뒤에만 (손님 화면의 재고 데이터는 보정 대상 아님)
    if (!loaded || (sb && privFor !== 'admin')) return;
    setRentals(prev => {
      let changed = false;
      const next = prev.map(r => {
        let p = r;
        if (p.fromOrderId == null && p.fromOrder != null) {
          const matches = orders.filter(x => x.refNo === p.fromOrder);
          if (matches.length === 1) { p = { ...p, fromOrderId: matches[0].id }; changed = true; }
        }
        if (!p.end && p.start) {
          const o = p.fromOrderId != null ? orders.find(x => x.id === p.fromOrderId)
            : p.fromOrder != null ? orders.find(x => x.refNo === p.fromOrder) : null;
          const d = parseInt(p.days) || 1;
          let end = addDaysStr(p.start, d);
          if (o && o.returnDate) {
            const maxDays = (o.items || []).reduce((m, it) => Math.max(m, parseInt(it.days) || 0), 0);
            if (d === maxDays) end = o.returnDate;
          }
          p = { ...p, end };
          changed = true;
        }
        return p;
      });
      return changed ? next : prev;
    });
  }, [loaded, privFor]);
  useEffect(() => { store.write('skeart_cart', cart); }, [cart]);
  useEffect(() => { store.write('skeart_wishlist', wishlist); }, [wishlist]);
  // 문의·예약·회원·공유 키: 클라우드 연결 시엔 위의 전용 테이블 저장(syncRows 등)을 쓰고,
  // 로컬 모드(서버 미설정)에서만 이 브라우저에 저장합니다.
  useEffect(() => { if (loaded && !sb) store.write('skeart_orders', orders); }, [orders, loaded]);
  // 관리자가 지운 문의는 데이터에 '삭제됨'(deleted)으로 남기고, 화면에는 보여주지 않습니다.
  const liveOrders = useMemo(() => orders.filter(o => !o.deleted), [orders]);
  useEffect(() => { store.write('skeart_session', user); }, [user]);
  useEffect(() => { if (loaded) saveCloud('skeart_equipment_v2', equipment); }, [equipment, loaded]);
  useEffect(() => { if (loaded && !sb) store.write('skeart_rentals_v2', rentals); }, [rentals, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_homebanner_v2', homeBanner); }, [homeBanner, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_eventbanners_v2', eventBanners); }, [eventBanners, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_sets', sets); }, [sets, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_bestids', bestIds); }, [bestIds, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_notices', notices); }, [notices, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_brands', brands); }, [brands, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_discounts', discounts); }, [discounts, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_works', works); }, [works, loaded]);
  useEffect(() => { if (loaded) saveCloud('skeart_categories', categories); }, [categories, loaded]);
  useEffect(() => { if (loaded && !sb) store.write('skeart_users', users); }, [users, loaded]);
  useEffect(() => { if (loaded && !sb && shareKey) store.write('skeart_schedule_key', shareKey); }, [shareKey, loaded]);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2200); };
  // 세트는 EQUIPMENT에 없으므로 set_ 접두사도 유효 처리
  const cartCount = cart.filter(c => equipment.some(e => e.id === c.id && !e.hidden) || (c.id && c.id.startsWith('set_'))).reduce((a, c) => a + c.qty, 0);

  // ── 장바구니 ──
  // 상세 모달에서 고른 일수·수량을 그대로 담습니다 (없으면 1일 1대)
  const addToCart = (item, opts = {}) => {
    const days = Math.min(90, Math.max(1, parseInt(opts.days) || 1));
    const qty = Math.max(1, parseInt(opts.qty) || 1);
    setCart(prev => {
      const exist = prev.find(c => c.id === item.id);
      if (exist) return prev.map(c => c.id === item.id ? { ...c, qty: Math.min(item.stock, c.qty + qty), days } : c);
      return [...prev, { id: item.id, qty: Math.min(item.stock, qty), days }];
    });
    showToast(`${item.name} · 장바구니에 담았습니다`);
  };
  const updateCart = (id, patch) => setCart(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
  const removeFromCart = (id) => setCart(prev => prev.filter(c => c.id !== id));
  const clearCart = () => setCart([]);

  // ── 인증 ──
  // 클라우드 연결 시: Supabase Auth 사용 (비밀번호는 서버 bcrypt 보관 — 클라이언트에 안 내려옴)
  // 미연결 시: 기존 로컬 방식(skeart_users + 해시) 유지
  const signup = async ({ name, email, pw, phone = '' }) => {
    const em = email.toLowerCase();
    const ph = String(phone).trim();
    if (em === ADMIN_EMAIL.toLowerCase()) return '이미 가입된 이메일입니다.';
    if (!sb) {
      // 로컬 모드 폴백 (기존 방식)
      if (users.find(u => u.email === em)) return '이미 가입된 이메일입니다.';
      let hashed;
      try { hashed = await hashPassword(pw); } catch (e) { return e.message; }
      const u = { name: name.trim(), email: em, phone: ph, pw: hashed, role: ROLE_USER, joinedAt: new Date().toISOString().slice(0,10) };
      setUsers([...users, u]);
      setUser({ name: u.name, email: u.email, role: u.role, joinedAt: u.joinedAt });
      setAuthOpen(false); showToast(`${u.name}님, 환영합니다!`);
      return true;
    }
    const { data, error } = await sb.auth.signUp({
      email: em, password: pw, options: { data: { name: name.trim(), phone: ph } },
    });
    if (error) {
      if (/already registered/i.test(error.message)) return '이미 가입된 이메일입니다.';
      if (/at least 6/i.test(error.message)) return '비밀번호는 6자 이상이어야 합니다.';
      return `가입 실패: ${error.message}`;
    }
    // Supabase에서 "Confirm email"이 켜져 있으면 세션 없이 돌아옵니다 (설정에서 꺼주세요)
    if (!data?.session) return '확인 메일이 발송되었습니다. 메일 인증 후 로그인해 주세요.';
    const sess = { name: name.trim(), email: em, role: ROLE_USER, joinedAt: new Date().toISOString().slice(0,10) };
    setUser(sess); setAuthOpen(false); showToast(`${sess.name}님, 환영합니다!`);
    return true;
  };

  const login = async (email, pw) => {
    const em = email.toLowerCase();
    if (!sb) {
      // 로컬 모드 폴백 (기존 방식)
      const u = users.find(x => x.email === em);
      if (!u) return '가입되지 않은 이메일입니다.';
      const ok = await verifyPassword(pw, u.pw);
      if (!ok) return '비밀번호가 일치하지 않습니다.';
      if (u.loginBlocked) return '이용이 제한된 계정입니다. 자세한 내용은 카카오톡 채널로 문의해 주세요.';
      const role = roleOf(u);
      setUser({ name: u.name, email: u.email, role, joinedAt: u.joinedAt });
      setAuthOpen(false); showToast(`${u.name}님, 다시 오셨네요!`);
      return true;
    }

    let displayName = '', joinedAt = '';
    // 1) Supabase Auth 로그인 시도
    const { data, error } = await sb.auth.signInWithPassword({ email: em, password: pw });
    if (!error && data?.user) {
      displayName = data.user.user_metadata?.name || '';
      joinedAt = (data.user.created_at || '').slice(0, 10);
    } else {
      // 2) 아직 이전 안 된 기존 회원: 서버 함수가 옛 비밀번호를 대조(해시는 브라우저로 안 옴)
      //    → 맞으면 같은 비밀번호로 Auth 계정 자동 생성
      const { data: lg, error: lgErr } = await sb.rpc('legacy_login', { p_email: em, p_pw: pw });
      if (lgErr) return `로그인 확인 중 오류가 발생했습니다: ${lgErr.message}`;
      if (lg && lg.locked) return '비밀번호를 여러 번 틀려 잠겼습니다. 카카오톡 채널로 비밀번호 재설정을 요청해 주세요.';
      if (!lg || !lg.ok) return '이메일 또는 비밀번호가 일치하지 않습니다.';
      displayName = lg.name || ''; joinedAt = lg.joinedAt || '';
      const su = await sb.auth.signUp({ email: em, password: pw, options: { data: { name: displayName } } });
      if (su.error || !su.data?.session) {
        // 이전 실패(메일 인증 설정 등) → 옛 방식으로라도 로그인은 유지
        console.warn('[SKARTE] Auth 자동 이전 실패:', su.error?.message);
      }
    }

    // 로그인 차단 확인 (관리자 전용 admin_notes — 서버 함수로 차단 여부만 조회)
    try {
      const { data: allowed } = await sb.rpc('login_allowed', { p_email: em });
      if (allowed === false) {
        try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
        return '이용이 제한된 계정입니다. 자세한 내용은 카카오톡 채널로 문의해 주세요.';
      }
    } catch (e) { /* 함수 미설치 시 통과 (설치 전 과도기) */ }

    const sess = {
      name: displayName || em.split('@')[0], email: em,
      role: roleOf({ email: em }), joinedAt: joinedAt || new Date().toISOString().slice(0,10),
    };
    setUser(sess); setAuthOpen(false); showToast(`${sess.name}님, 다시 오셨네요!`);
    if (isAdminUser(sess)) {
      // 서버 로그인이 복구됐으니 권한 오류 기록을 지우고, 저장 못 한 변경을 다시 저장
      setAuthExpired(false);
      setSaveErrors(prev => prev.filter(e => String(e.code) !== '42501'));
      setTimeout(resaveAll, 0);
    }
    return true;
  };

  // ── 관리자 회원 관리 (메모·블랙리스트·로그인 차단) ──
  // 클라우드 연결 시: 관리자 전용 admin_notes 테이블에 저장 (회원 본인도 못 읽음)
  // 미연결 시: 기존처럼 로컬 회원 목록에 저장
  const [adminNotes, setAdminNotes] = useState({}); // email → note
  const [profiles, setProfiles] = useState([]);     // Supabase Auth 회원 프로필 (관리자만 조회됨)
  useEffect(() => {
    if (!sb || !isAdmin || !loaded) return;
    let on = true;
    (async () => {
      await sb.auth.getSession(); // 새로고침 직후 세션 복원 대기
      const { data: ps } = await sb.from('profiles').select('email,name,joined_at,phone');
      const { data: ns } = await sb.from('admin_notes').select('*');
      if (!on) return;
      if (ps) setProfiles(ps);
      if (ns) setAdminNotes(Object.fromEntries(ns.map(n => [n.email, n])));
    })();
    return () => { on = false; };
  }, [isAdmin, loaded]);

  const updateUserInfo = async (email, patch) => {
    const em = String(email).toLowerCase();
    if (!sb) {
      // 로컬 모드: 기존 회원이면 갱신, 없으면(비회원 직접 등록) 새 항목 추가
      setUsers(prev => prev.some(u => u.email === email)
        ? prev.map(u => u.email === email ? { ...u, ...patch } : u)
        : [...prev, { email, name: patch.name || '', ...patch }]);
      return;
    }
    // 기존 메모와 병합해 전체 행으로 upsert (snake_case 변환)
    const cur = adminNotes[em] || {};
    const next = {
      email: em,
      name:          'name'        in patch ? patch.name        : (cur.name || ''),
      phone:         'phone'       in patch ? patch.phone       : (cur.phone || ''),
      memo:          'memo'        in patch ? patch.memo        : (cur.memo || ''),
      blacklisted:   'blacklisted' in patch ? !!patch.blacklisted : !!cur.blacklisted,
      black_reason:  'blackReason' in patch ? patch.blackReason : (cur.black_reason || ''),
      black_contact: 'blackContact'in patch ? patch.blackContact: (cur.black_contact || ''),
      black_at:      'blackAt'     in patch ? patch.blackAt     : (cur.black_at || null),
      login_blocked: 'loginBlocked'in patch ? !!patch.loginBlocked : !!cur.login_blocked,
      block_at:      'blockAt'     in patch ? patch.blockAt     : (cur.block_at || null),
      updated_at: new Date().toISOString(),
    };
    if (next.black_at === '') next.black_at = null;
    if (next.block_at === '') next.block_at = null;
    const { error } = await sb.from('admin_notes').upsert(next);
    if (error) { showToast(`⚠ 저장 실패: ${error.message}`); return; }
    setAdminNotes(prev => ({ ...prev, [em]: next }));
  };

  // 비회원 직접 등록 항목(블랙리스트 등) 삭제
  const deleteUserNote = async (email) => {
    const em = String(email).toLowerCase();
    if (!sb) { setUsers(prev => prev.filter(u => u.email !== email)); return; }
    const { error } = await sb.from('admin_notes').delete().eq('email', em);
    if (error) { showToast(`⚠ 삭제 실패: ${error.message}`); return; }
    setAdminNotes(prev => { const n = { ...prev }; delete n[em]; return n; });
  };

  // 관리자 페이지에 넘길 회원 목록: Auth 프로필 + (아직 이전 안 된) 옛 회원 + 관리자 메모 병합
  // 비밀번호 해시는 제거하고 넘깁니다.
  const memberList = (() => {
    const byEmail = new Map();
    (users || []).forEach(u => { const { pw, ...rest } = u; byEmail.set(u.email, rest); });
    profiles.forEach(p => byEmail.set(p.email, {
      ...(byEmail.get(p.email) || {}),
      name: p.name || (byEmail.get(p.email)?.name) || '', email: p.email,
      joinedAt: p.joined_at || byEmail.get(p.email)?.joinedAt || '',
      phone: p.phone || byEmail.get(p.email)?.phone || '',
    }));
    Object.entries(adminNotes).forEach(([em, n]) => {
      const base = byEmail.get(em) || { email: em, name: '' };
      byEmail.set(em, {
        ...base,
        name: base.name || n.name || '',    // 비회원 직접 등록 항목은 메모의 이름 사용
        phone: n.phone || base.phone || '', // 관리자가 직접 입력한 번호 우선
        memo: n.memo || '', blacklisted: !!n.blacklisted,
        blackReason: n.black_reason || '', blackContact: n.black_contact || '', blackAt: n.black_at || '',
        loginBlocked: !!n.login_blocked, blockAt: n.block_at || '',
      });
    });
    return [...byEmail.values()];
  })();
  const logout = () => {
    setUser(null); setPage('home'); showToast('로그아웃되었습니다.');
    // Supabase Auth 세션도 함께 종료 — 이 기기만(scope: 'local').
    // 기본값(global)은 같은 계정으로 로그인한 다른 기기의 세션까지 모두 끊어,
    // 관리자 계정을 여러 명이 쓰면 한 명이 로그아웃할 때마다 나머지가 저장 오류를 겪습니다.
    if (sb) { try { sb.auth.signOut({ scope: 'local' }); } catch (e) {} }
  };

  // ── 위시리스트 ──
  const toggleWish = (id) => {
    if (!user) { setAuthOpen(true); showToast('로그인 후 이용할 수 있어요.'); return; }
    setWishlist(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  // ── 문의 내역 기록 ──
  // 접수 방식은 손님이 명시적으로 선택합니다:
  //  - mode 'new'  : 새 접수번호 발급
  //  - mode 'edit' : editRefNo(기존 접수번호)의 예약을 이 내용으로 갱신하고 '수정됨'으로 표시
  // 서버 접수 함수의 오류 코드 → 손님에게 보여줄 안내
  const submitErrorText = (error, head = '접수하지 못했습니다.') => {
    const m = String(error?.message || '');
    if (m.includes('name_and_contact_required')) return '성함과 연락처를 입력해 주세요.';
    if (m.includes('no_items')) return '장바구니에 선택된 장비가 없습니다.';
    if (m.includes('too_many_items')) return '한 번에 60개까지 접수할 수 있어요. 나눠서 접수해 주세요.';
    if (m.includes('no_gear')) return '필요한 장비를 입력해 주세요.';
    if (m.includes('payload_too_large')) return '내용이 너무 깁니다. 메모를 줄여 주세요.';
    if (/fetch|network|Load failed/i.test(m)) return '인터넷 연결이 불안정해 접수하지 못했어요. 다시 눌러 주세요.';
    return `${head} 잠시 후 다시 눌러 주세요.${m ? ` (${m})` : ''}`;
  };
  const recordOrder = async ({ items, total, startDate, type = 'cart', gear, situation, contact, name,
    startTime, returnDate, returnTime, pickupBranch, returnBranch, vat,
    couponLabel, couponSaved, mode = 'new', editRefNo = '' }) => {
    const norm = (s) => (s || '').trim();
    // 로그인 회원이 문의하면, 입력한 연락처를 본인 프로필 전화번호로 자동 연결합니다.
    // (관리자 회원 관리에서 이름·번호로 바로 찾을 수 있게)
    if (sb && user?.email && norm(contact).replace(/\D/g, '').length >= 10) {
      (async () => {
        try {
          const { data: au } = await sb.auth.getUser();
          if (au?.user) await sb.from('profiles').update({ phone: norm(contact) }).eq('id', au.user.id);
        } catch (e) { /* 프로필 연동 실패는 접수에 영향 없음 */ }
      })();
    }
    // ── 클라우드: 서버 함수로만 접수·수정 (접수번호·상태·회원 연결은 서버가 정함) ──
    if (sb) {
      const payload = {
        type, items: items || [], total: total || 0, vat: vat || 0,
        startDate: startDate || '', startTime: startTime || '', returnDate: returnDate || '', returnTime: returnTime || '',
        pickupBranch: pickupBranch || '', returnBranch: returnBranch || '',
        couponLabel: couponLabel || '', couponSaved: couponSaved || 0,
        gear: gear || '', situation: situation || '', contact: norm(contact), name: norm(name),
      };
      try {
        if (mode === 'edit' && editRefNo) {
          // 기존 예약 수정: 회원은 본인 계정, 비회원은 접수번호 + 접수 때 연락처가 맞아야 합니다.
          const { data, error } = await sb.rpc('update_my_order', { p_ref: parseInt(editRefNo), p_contact: payload.contact, p: payload });
          if (error) return { error: submitErrorText(error, '수정하지 못했습니다.') };
          if (!data || data.error === 'not_found') return { error: `#${editRefNo} 문의를 찾지 못했어요. 접수번호와, 처음 접수하실 때 입력한 연락처가 맞는지 확인해 주세요.` };
          if (data.error === 'not_editable') return { error: `#${editRefNo} 문의는 이미 완료·거절되어 수정할 수 없어요. "새 예약"으로 접수해 주세요.` };
          if (rowSnap.current.orders) rowSnap.current.orders.set(String(data.id), JSON.stringify(data));
          setOrders(prev => prev.some(o => o.id === data.id) ? prev.map(o => o.id === data.id ? data : o) : (user ? [...prev, data] : prev));
          reloadPrivate();   // 캘린더에서 빠진 예약을 재고 현황에 반영
          return data;
        }
        const { data, error } = await sb.rpc('submit_order', { p: payload });
        if (error || !data) return { error: submitErrorText(error) };
        if (user) {
          if (rowSnap.current.orders) rowSnap.current.orders.set(String(data.id), JSON.stringify(data));
          setOrders(prev => [...prev, data]);   // 마이페이지 문의 내역에 바로 표시
        }
        return data;
      } catch (e) {
        return { error: `서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요. (${e.message || e})` };
      }
    }

    // ── 로컬 모드(서버 미설정): 기존 방식 ──
    const fields = {
      type,
      userEmail: user?.email || '',   // 로그인 회원 문의면 계정 연결용으로 저장
      items: items || [],
      total: total || 0,
      startDate: startDate || '',
      startTime: startTime || '',
      returnDate: returnDate || '',
      returnTime: returnTime || '',
      pickupBranch: pickupBranch || '',
      returnBranch: returnBranch || '',
      vat: vat || 0,
      couponLabel: couponLabel || '',
      couponSaved: couponSaved || 0,
      gear: gear || '',
      situation: situation || '',
      contact: norm(contact),
      name: norm(name),
    };

    // 기존 예약 수정: 입력한 접수번호의 예약을 갱신하고 '수정됨' 상태로. 캘린더 예약은
    // 재수락 시 다시 만들도록 제거합니다. 번호를 못 찾으면 아래 새 접수로 진행합니다.
    if (mode === 'edit' && editRefNo) {
      const rno = parseInt(editRefNo);
      const idx = orders.findIndex(o => o.refNo === rno && !o.deleted);
      if (idx >= 0) {
        const updated = { ...orders[idx], ...fields, status: 'modified', date: new Date().toISOString().slice(0,10) };
        setOrders(prev => prev.map((o, i) => i === idx ? updated : o));
        setRentals(prev => prev.filter(r => !rentalLinkedTo(r, updated)));
        return updated;   // 같은 접수번호 유지
      }
    }

    // 새 접수번호 (로컬 모드: 이 브라우저 기준 max+1)
    const refNo = orders.reduce((m, o) => Math.max(m, o.refNo || 1000), 1000) + 1;

    const o = {
      id: Date.now().toString().slice(-6),
      refNo,
      status: 'pending',
      date: new Date().toISOString().slice(0,10),
      createdAt: new Date().toISOString(),
      ...fields,
    };
    setOrders(prev => [...prev, o]);
    return o;
  };

  // 문의 수락/거절. 장바구니 문의 수락 시 예약 일정 자동 등록,
  // 거절·대기로 되돌리면 등록됐던 예약 일정도 캘린더에서 삭제
  const updateOrderStatus = (orderId, status) => {
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      if ((status === 'rejected' || status === 'pending') && o.type === 'cart') {
        setRentals(prevR => prevR.filter(r => !rentalLinkedTo(r, o)));
      }
      // 장바구니 문의 수락 → 예약 일정 등록 (중복 방지)
      if (status === 'accepted' && o.status !== 'accepted' && o.type === 'cart' && o.startDate && Array.isArray(o.items)) {
        // 반납일: 가장 긴 항목은 문의의 반납일 그대로, 짧은 항목은 24시간 기준(시작일+일수)
        const maxDays = o.items.reduce((m, it) => Math.max(m, parseInt(it.days) || 0), 0);
        const itemEnd = (it) => {
          const d = parseInt(it.days) || 1;
          return (d === maxDays && o.returnDate) ? o.returnDate : addDaysStr(o.startDate, d);
        };
        // 세트도 캘린더에 '[세트] 이름'으로 등록합니다 (세트만 담긴 문의도 일정에 보이도록)
        const newRentals = o.items
          .filter(it => it.id)
          .map((it, idx) => ({
            // id에 문의 고유 id를 사용 — 접수번호가 중복돼도 예약이 서로 덮이지 않습니다.
            id: `ord${o.id}_${idx}`,
            gearId: it.id,
            qty: it.qty || 1,
            renter: o.name || `문의 #${o.refNo}`,
            start: o.startDate,
            days: it.days || 1,
            end: itemEnd(it),
            startTime: o.startTime || '',
            endTime: o.returnTime || '',
            pickupBranch: o.pickupBranch || '',
            returnBranch: o.returnBranch || '',
            fromOrder: o.refNo,
            fromOrderId: o.id,
            // 관리자가 고른 장비 번호 (같은 장비가 여러 대일 때)
            ...(Array.isArray(it.units) && it.units.length ? { units: it.units } : {}),
            ...(it.partUnits ? { partUnits: it.partUnits } : {}),
          }));
        if (newRentals.length) {
          setRentals(prevR => {
            const exist = new Set(prevR.map(r => r.id));
            return [...prevR, ...newRentals.filter(r => !exist.has(r.id))];
          });
        }
      }
      return { ...o, status };
    }));
  };

  const openCart = () => { setCartPrefill(null); setCartOpen(true); };

  // 마이페이지 "이 내용으로 수정": 기존 문의 내용을 장바구니에 채우고 '기존 예약 수정' 상태로 엽니다.
  const editOrderInCart = (order) => {
    if (cart.length > 0 && !window.confirm('장바구니에 담긴 내용을 이 문의 내용으로 바꿀까요?')) return;
    setCart((order.items || [])
      .filter(it => it.id)
      .map(it => ({ id: it.id, qty: parseInt(it.qty) || 1, days: parseInt(it.days) || 1 })));
    setCartPrefill({
      refNo: order.refNo,
      name: order.name || '', contact: order.contact || '',
      startDate: order.startDate || '', startTime: order.startTime || '',
      returnDate: order.returnDate || '', returnTime: order.returnTime || '',
      pickupBranch: order.pickupBranch || '', returnBranch: order.returnBranch || '',
    });
    setCartOpen(true);
    setPage('home');
  };

  return (
    // 손님 화면에는 숨김 처리된 장비를 빼고 보여줍니다 (관리자 페이지는 전체 목록 사용)
    <EquipCtx.Provider value={equipment.filter(e => !e.hidden)}>
    <CategoriesCtx.Provider value={categories}>
    <SiteCtx.Provider value={{ homeBanner, eventBanners, sets, bestIds, notices, brands, discounts, works }}>
      <Nav page={page} setPage={setPage} setCategory={setCategory} cartCount={cartCount}
        onCartOpen={openCart} user={user} onAuthOpen={() => setAuthOpen(true)} isAdmin={isAdmin}
        onSearch={(q) => { setGearSearch(q); setCategory('all'); setPage('gear'); }}/>
      <main className="min-h-screen">
        {page === 'home'  && <HomePage setPage={setPage} setCategory={setCategory} onBrand={(q) => { setGearSearch(q); setCategory('all'); setPage('gear'); }}/>}
        {page === 'gear'  && <GearPage category={category} setCategory={setCategory} onItemClick={setSelectedItem} wishlist={wishlist} onToggleWish={toggleWish} query={gearSearch} setQuery={setGearSearch} rentals={rentals}/>}
        {page === 'guide' && <GuidePage setPage={setPage}/>}
        {page === 'extra' && <ExtraGearPage setPage={setPage} onRecordOrder={recordOrder} ready={loaded}/>}
        {page === 'lookup' && <LookupPage setPage={setPage} orders={liveOrders}/>}
        {/* 마이페이지: 본인 문의만 (관리자가 열어도 본인 것만) */}
        {page === 'location' && <LocationPage setPage={setPage}/>}
        {page === 'mypage' && (user
          ? <MyPage user={user} wishlist={wishlist} cart={cart}
              orders={liveOrders.filter(o => String(o.userEmail || '').toLowerCase() === String(user.email || '').toLowerCase())}
              onLogout={logout} onItemClick={setSelectedItem} onToggleWish={toggleWish}
              onOpenCart={openCart} onEditOrder={editOrderInCart} setPage={setPage} setCategory={setCategory}/>
          : <RequireLogin onAuthOpen={() => setAuthOpen(true)}/>)}
        {page === 'admin' && (!isAdmin
          ? <RequireLogin onAuthOpen={() => setAuthOpen(true)}/>
          : (cloudFailed || privFailed)
            ? <AdminUnavailable failed={cloudFailed || privFailed}/>
            : (!loaded || privFor === null || (sb && privFor !== 'admin'))
              ? <AdminUnavailable/>
              : <AdminPage equipment={equipment} setEquipment={setEquipment} orders={liveOrders} setOrders={setOrders} updateOrderStatus={updateOrderStatus} rentals={rentals} setRentals={setRentals}
                  users={memberList} onUpdateUser={updateUserInfo} onDeleteUser={deleteUserNote} categories={categories} setCategories={setCategories}
                  shareKey={shareKey} onRegenerateShareKey={regenerateShareKey}
                  homeBanner={homeBanner} setHomeBanner={setHomeBanner}
                  eventBanners={eventBanners} setEventBanners={setEventBanners}
                  sets={sets} setSets={setSets} bestIds={bestIds} setBestIds={setBestIds}
                  notices={notices} setNotices={setNotices}
                  brands={brands} setBrands={setBrands}
                  discounts={discounts} setDiscounts={setDiscounts}
                  works={works} setWorks={setWorks}
                  onExit={() => setPage('home')}/>)}
      </main>
      <Footer setPage={setPage}/>
      {selectedItem && <DetailModal item={selectedItem} onClose={() => setSelectedItem(null)} onAdd={addToCart} wishlist={wishlist} onToggleWish={toggleWish} rentals={rentals}/>}
      {cartOpen && <CartPanel cart={cart} onClose={() => { setCartOpen(false); setCartPrefill(null); }} onUpdate={updateCart} onRemove={removeFromCart} onClear={clearCart} onRecordOrder={recordOrder} user={user} onAuthOpen={() => setAuthOpen(true)} ready={loaded} prefill={cartPrefill}/>}
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} onLogin={login} onSignup={signup}/>}
      {page !== 'admin' && <NoticePopup />}
      {cloudFailed && (
        <div className="fixed top-0 left-0 right-0 z-[70] bg-ink text-bg px-5 py-2.5 text-[13px] text-center">
          서버에서 데이터를 불러오지 못해 <span className="font-bold">저장이 막혀 있습니다</span>.{' '}
          <button onClick={() => window.location.reload()} className="underline font-bold">새로고침</button>해 주세요.
          <span className="block font-mono text-[11px] text-bg/60 mt-0.5">
            [{cloudFailed.code || 'ERROR'}{cloudFailed.status ? ` ${cloudFailed.status}` : ''}] {cloudFailed.message}
          </span>
        </div>
      )}

      {/* 관리자 서버 로그인 만료 안내 — 다시 로그인하면 저장 못 한 변경도 자동으로 다시 저장됩니다. */}
      {authExpired && isAdmin && (
        <div className="fixed top-0 inset-x-0 z-[80] bg-red-600 text-white px-4 py-2.5 flex items-center justify-center gap-3 text-[13px]">
          <span>관리자 로그인이 만료되어 변경 내용이 저장되지 않습니다.</span>
          <button onClick={() => setAuthOpen(true)} className="shrink-0 bg-white text-red-600 font-bold px-3 py-1">다시 로그인</button>
        </div>
      )}

      {/* 저장 실패 기록 — 사라지지 않고 남습니다. 복사해서 그대로 전달하실 수 있어요. */}
      {saveErrors.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[70] w-[min(92vw,420px)] border border-ink bg-bg shadow-2xl">
          <div className="flex items-center justify-between px-4 py-2.5 bg-ink text-bg">
            <span className="text-[13px] font-bold">저장 실패 {saveErrors.length}건</span>
            <div className="flex items-center gap-2">
              <button onClick={() => copyText(saveErrors.map(e =>
                  `[${e.code || 'ERROR'}${e.status ? ' ' + e.status : ''}] ${e.key}\n${e.message}${e.hint ? `\nhint: ${e.hint}` : ''}${e.details ? `\ndetails: ${e.details}` : ''}\n${e.at}`
                ).join('\n\n')).then(ok => showToast(ok ? '오류 내용이 복사되었습니다' : '복사에 실패했습니다'))}
                className="text-[12px] underline">복사</button>
              <button onClick={() => setSaveErrors([])} className="text-[12px] underline">닫기</button>
            </div>
          </div>
          <div className="max-h-[40vh] overflow-y-auto divide-y divide-line">
            {saveErrors.map((e, i) => (
              <div key={i} className="px-4 py-3">
                <div className="font-mono text-[12px] font-bold text-ink">
                  [{e.code || 'ERROR'}{e.status ? ` ${e.status}` : ''}] {e.key}
                </div>
                <div className="text-[13px] mt-0.5 break-words">{e.message}</div>
                {e.hint && <div className="text-[12px] text-muted mt-0.5 break-words">hint · {e.hint}</div>}
                {e.details && <div className="text-[12px] text-muted mt-0.5 break-words">details · {e.details}</div>}
                <div className="font-mono text-[11px] text-muted mt-1">{e.at}</div>
              </div>
            ))}
          </div>
          <div className="px-4 py-2.5 border-t border-line text-[12px] text-muted">
            이 내용을 그대로 전달해 주시면 원인을 확인할 수 있습니다.
          </div>
        </div>
      )}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-ink text-bg px-5 py-3 text-[13px] fade-in shadow-2xl font-mono tracking-wider">
          {toast}
        </div>
      )}
    </SiteCtx.Provider>
    </CategoriesCtx.Provider>
    </EquipCtx.Provider>
  );
}

// 관리자 페이지: 클라우드 로드가 끝나기 전(또는 실패 시)엔 편집 화면 대신 안내를 띄웁니다.
// 옛 데이터로 편집하다 뒤늦게 도착한 클라우드 데이터에 덮어써지는 유실을 막습니다.
function AdminUnavailable({ failed }) {
  return (
    <section className="pt-32 md:pt-40 px-6 pb-32 max-w-[560px] mx-auto text-center">
      {failed ? (
        <>
          <div className="font-display font-bold text-3xl md:text-4xl leading-none mb-3">데이터를 불러오지 못했습니다</div>
          <p className="text-[14px] text-muted leading-relaxed mb-2">
            서버에서 최신 데이터를 받지 못해, 잘못된 수정으로 기록이 유실되는 것을 막기 위해 관리자 화면을 잠갔습니다.
          </p>
          <p className="font-mono text-[12px] text-muted mb-6">
            [{failed.code || 'ERROR'}{failed.status ? ` ${failed.status}` : ''}] {failed.message}
          </p>
          <button onClick={() => window.location.reload()} className="bg-ink text-bg px-6 py-3 text-[13px] hover-lift">다시 시도</button>
        </>
      ) : (
        <>
          <div className="inline-block w-8 h-8 border-2 border-line border-t-ink rounded-full animate-spin mb-5" aria-hidden/>
          <div className="font-display text-2xl md:text-3xl leading-none mb-2">최신 데이터를 불러오는 중…</div>
          <p className="text-[14px] text-muted">잠시만 기다려 주세요. 로딩이 끝나면 편집할 수 있어요.</p>
        </>
      )}
    </section>
  );
}
