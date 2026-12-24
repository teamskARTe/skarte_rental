// 영문 계약서용 간이 번역 — 장비명·구성품에 자주 나오는 한국어 단어를 영어로 바꿉니다.
// 사전에 없는 한국어는 그대로 남으므로, 계약서 화면에서 인쇄 전에 직접 고쳐 쓰면 됩니다.
// (긴 표현이 먼저 바뀌도록 길이순으로 적용)
const DICT = {
  // 브랜드
  '소니': 'Sony', '캐논': 'Canon', '레드': 'RED', '카토니': 'Cartoni', '시루이': 'Sirui', '테리스': 'Teris',
  '캠기어': 'Camgear', '젠하이저': 'Sennheiser', '호루스벤누': 'Horusbennu', '줌': 'Zoom', '홀리랜드': 'Hollyland',
  '로데': 'Rode', '난룩스': 'Nanlux', '어퓨쳐': 'Aputure', '어퓨처': 'Aputure', '난라이트': 'Nanlite',
  '시네로이드': 'Cineroid', '틸타': 'Tilta', '오씨': 'Osee', '스몰HD': 'SmallHD', '액순': 'Accsoon', '시택': 'Seetec',
  '포트키': 'Portkeys', '아토모스': 'Atomos', '블랙매직': 'Blackmagic', '쿠포': 'Kupo', '리벡': 'Libec',
  '스몰리그': 'SmallRig', '삼성': 'Samsung', '아이풋티지': 'iFootage', '필월드': 'Feelworld', '탐론': 'Tamron',
  '타리온': 'Tarion', '고독스': 'Godox', '고프로': 'GoPro', '인스타 360': 'Insta360', '맨프로토': 'Manfrotto',
  '에코플로우': 'EcoFlow', '티비로직': 'TVLogic', '우든카메라': 'Wooden Camera', '오즈모': 'Osmo', '포켓': 'Pocket',
  '히어로': 'Hero', '블랙': 'Black', '액션': 'Action', '어니언': 'Onion',
  // 렌즈·카메라
  '렌즈 앞캡': 'front lens cap', '렌즈 뒷캡': 'rear lens cap', '렌즈 앞뒤캡': 'front/rear lens caps',
  '렌즈 후드': 'lens hood', '앞캡 대용': 'used as front cap', '바디 앞캡': 'body cap', '앞뒤캡': 'front/rear caps',
  '앞캡': 'front cap', '뒷캡': 'rear cap', '후드': 'hood', '삼각대 홀더': 'tripod collar', '삼각대 달리': 'tripod dolly',
  '삼각대': 'tripod', '풀케이지': 'full cage', '케이지': 'cage', '순정': 'original', '탑핸들': 'top handle',
  '핸디그립': 'handgrip', '핸드그립': 'handgrip', '핸드 그립': 'handgrip', '광각 렌즈': 'wide-angle lens',
  '광각렌즈': 'wide-angle lens', '듀얼렌즈': 'dual lens', '렌즈': 'lens', '바디 내장': 'in body', '바디': 'body',
  '원 로드 홀더': 'single rod holder', '어댑터': 'adapter', 'ND필터 포함': 'with ND filter', '필터': 'filter',
  '프레넬 렌즈': 'Fresnel lens', '미러리스': 'mirrorless', '보조모니터': 'monitor', '모니터 마운트': 'monitor mount',
  '모니터링 헤드폰': 'monitoring headphones', '모니터링 이어폰': 'monitoring earphones', '모니터': 'monitor',
  '인치': '-inch', '필드모니터': 'field monitor',
  // 전원·저장
  '브이마운트 배터리 시스템': 'V-mount battery system', '브이마운트 시스템': 'V-mount system', '브이마운트': 'V-mount',
  'V마운트': 'V-mount', '배터리 그립': 'battery grip', '배터리 홀더': 'battery holder', '배터리': 'battery',
  '건전지': 'batteries', '충전 케이스': 'charging case', '충전기': 'charger', '차저': 'charger', '구 충전기': '-bay charger',
  '리더기': 'reader', '메모리 리더기': 'memory reader', '메모리': 'memory card', 'SD카드': 'SD card', '마이크로 sd': 'microSD',
  '이상': 'or more', '내장': 'built-in', '전원 케이블': 'power cable', '전원': 'power', '파워 서플라이': 'power supply',
  '파워 케이블': 'power cable', '파워': 'power', '2핀': '2-pin', '3핀': '3-pin', '4핀': '4-pin', '5핀': '5-pin',
  '디탭': 'D-Tap', 'D탭': 'D-Tap', 'D 탭': 'D-Tap', 'C타입': 'USB-C', 'C 타입': 'USB-C', '라이트닝': 'Lightning',
  '케이블': 'cable', '숏라인': 'short cable', '롱라인': 'long cable', '라인': 'cable', 'C to C 선': 'USB-C to USB-C cable',
  // 그립·삼각대
  '플레이트': 'plate', '나사선': 'thread', '나사': 'screw', '팬바': 'pan bar', '그라운드 스프레더': 'ground spreader',
  '퀼 릴리즈 플레이트 세트': 'quick release plate set', '슬링 핸들': 'sling handle', '양손 핸들 세트': 'dual handle set',
  '핸들배터리': 'handle battery', '핸들': 'handle', '매직암': 'magic arm', '고보 헤드': 'gobo head', '고보헤드': 'gobo head',
  '롱암': 'long arm', '중암': 'medium arm', '볼헤드': 'ball head', '미니 삼각대 헤드': 'mini tripod head',
  '미니 삼각대': 'mini tripod', '미니삼각대': 'mini tripod', '도브테일 슬라이딩 베이스': 'dovetail sliding base',
  '모노포드 달리': 'monopod dolly', '필요시 문의': 'on request', '무게추 장착봉': 'counterweight rod', '무게추': 'counterweight',
  '전용 케이스': 'dedicated case', '오프셋': 'offset', '클램프': 'clamp', '거치대': 'mount', '확장 그립': 'extension grip',
  '홀더': 'holder', '손목 스트랩': 'wrist strap', '넥 스트랩': 'neck strap', '스트랩': 'strap', '핸드 유닛': 'hand unit',
  '기어링': 'gear ring', '모터': 'motor', '스탠다드 로제트': 'standard rosette', '디아 링': 'diameter rings', '디아': 'diameter',
  '숄더리그': 'shoulder rig', '액션캠 봉': 'action cam pole', '탈착식 작업대': 'detachable work tray', '작업대 패드': 'work tray pad',
  '스탠드 마운트 브래킷': 'stand mount bracket', '브래킷': 'bracket', '브라켓': 'bracket', '요크': 'yoke',
  // 음향
  '마이크 홀더': 'mic holder', '마이크 윈드 스크린': 'mic windscreen', '윈드 스크린': 'windscreen', '윈드스크린': 'windscreen',
  '스테레오 마이크 캡슐': 'stereo mic capsule', '방식': '', '핀 마이크 홀더': 'lavalier mic holder', '핀 마이크': 'lavalier mic',
  '송신기, 수신기 세트': 'transmitter/receiver set', '송신기': 'transmitter', '수신기': 'receiver', '핫슈 어댑터': 'hot shoe adapter',
  '핫슈': 'hot shoe', '무선': 'wireless', '오디오': 'audio', '마이크': 'mic', '자석': 'magnet', '붐대': 'boom pole',
  '붐폴': 'boom pole', '데드 웜뱃': 'dead wombat', '블림프': 'Blimp', '인터컴': 'intercom', '6구': '6-way', '8구': '8-bay',
  '2구': '2-bay', '4구': '4-bay', '1구': '1-bay', '(수)': '(M)', '(암)': '(F)',
  // 조명
  '리플렉터': 'reflector', '발라스터': 'ballast', '발라스트': 'ballast', '컨트롤 박스': 'control box', 'A스탠드': 'A-stand',
  'A 스탠드': 'A-stand', 'C 스탠드': 'C-stand', '콤보 스탠드': 'combo stand', '스탠드': 'stand', '퀵 마운트': 'quick mount',
  '디퓨저 세트': 'diffuser set', '디퓨저': 'diffuser', '풀 디퓨전': 'full diffusion', '하프 디퓨전': 'half diffusion',
  '그리드': 'grid', '반도어': 'barn doors', '사각 수동 소프트박스': 'square manual softbox', '미니 소프트박스': 'mini softbox',
  '소프트박스': 'softbox', '소프트 천': 'soft cloth', '소프트천': 'soft cloth', 'Inner 소프트 천': 'inner soft cloth',
  '젤 필터 홀더': 'gel filter holder', '컬러 샐로판지': 'color cellophane', '스피곳 싱글홀더': 'spigot single holder',
  '스피곳 어댑터': 'spigot adapter', '연결 커플러': 'coupler', '패널 어댑터': 'panel adapter', '라이트 돔': 'Light Dome',
  '랜턴 교체 가능': 'Lantern swappable', '텅스텐 조명': 'tungsten light', '조명': 'lighting', '필라이트': 'fill light',
  // 기타
  '리모트 컨트롤러': 'remote controller', '안테나': 'antenna', '선쉐이드': 'sunshade', '펌웨어': 'firmware',
  '파우치': 'pouch', '악세사리': 'accessory', '케이스': 'case', '액션캠': 'action cam', '컨버터': 'converter',
  '별도 추가 필요': 'sold separately', '모듈형': 'modular', '기본': 'basic', '세트': 'set', '카메라': 'camera',
  '음향': 'audio', '트라이': 'tripod', '베이비': 'baby', '링그립': 'ring grip', '인천 내 장비 운송 및 회수': 'Equipment delivery and pickup within Incheon',
  '인천 내 차량 운송': 'Vehicle delivery within Incheon', '1회': 'once',
  '줌서보': 'zoom servo', '멀티 단자': 'multi-terminal', '수동': 'manual', '팔로우 포커스': 'follow focus', '매트박스': 'matte box',
  '달리': 'dolly', '롤다리': 'roller legs', '애플박스': 'apple box', '짐벌': 'gimbal', '컨트롤러': 'controller', '보조': 'sub',
  '간이 테이블': 'folding table', '캠핑의자': 'camping chair', '웨건 카트': 'wagon cart', '카트 프로': 'Cart Pro', '파라솔': 'parasol',
  '원터치 크로마키': 'pop-up chroma key', '턴테이블': 'turntable', '음향 스탠드 홀더': 'audio stand holder', '리드선': 'extension cord',
  '짝퉁 이지리그': 'Easyrig (generic)', '레보링': 'Revoring', '용': ' for', '짐벌 무선 컨트롤러': 'wireless gimbal controller',
  '포르자': 'Forza', '씨네뷰': 'CineView', '플렉시블': 'Flexible', '그립헤드': 'grip head', '샷건': 'shotgun', '연결': 'connecting',
  '충전': 'charging', '울란지': 'Ulanzi', '스탑': 'stop', '1/4 홀': '1/4" hole', '델타': 'Delta', '100볼': '100mm ball', ' 및 ': ' and ',
};

const KEYS = Object.keys(DICT).sort((a, b) => b.length - a.length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp(KEYS.map(esc).join('|'), 'g');

export function toEn(text) {
  if (!text) return '';
  let s = String(text).replace(RE, (m) => ` ${DICT[m]} `);
  s = s.replace(/\s+/g, ' ')
    .replace(/\s+([,)\]/·])/g, '$1')
    .replace(/([(\[/])\s+/g, '$1')
    .replace(/\s+-inch/g, '-inch')
    .replace(/(\d)\s+-bay/g, '$1-bay')
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const daysEn = (d) => `${d}-day rental`;

const BRANCH_EN = { songdo: 'Songdo Branch', inha: 'Inha Univ. Branch' };
export const branchEn = (id) => BRANCH_EN[id] || '';
