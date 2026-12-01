# 스케아트 Supabase 완전 연동 가이드

이 문서 하나만 따라 하면 사이트가 클라우드(공유 DB)로 완전히 전환됩니다.
설정 전에는 각자 브라우저에만 저장되고, 설정 후에는 **관리자가 수정한 내용이 모든 방문자에게 공유**됩니다.

---

## 📋 한눈에 보기 — 필요한 것

| 항목 | 값 | 어디서 얻나 | 어디에 넣나 |
|---|---|---|---|
| **Project URL** | `https://xxxx.supabase.co` | Supabase → Settings → API | `.env` 또는 `src/lib/supabase.js` |
| **anon public key** | `eyJhbGciOi...` (긴 문자열) | Supabase → Settings → API | `.env` 또는 `src/lib/supabase.js` |

> ⚠️ **anon public** key만 사용하세요. **service_role** key는 절대 코드/사이트에 넣지 마세요 (전체 권한 노출).

---

## 1단계 — Supabase 프로젝트 만들기

1. https://supabase.com 가입 → **New project**
2. 입력:
   - Name: `skarte` (자유)
   - Database Password: 강력한 비밀번호 (메모해두기)
   - Region: **Northeast Asia (Seoul)** ← 한국 사용자에 가장 빠름
3. 생성까지 1~2분 대기

## 2단계 — 테이블 만들기

1. 좌측 메뉴 **SQL Editor** → **New query**
2. 프로젝트의 `supabase/migrations/0001_site_data.sql` 파일 내용을 전부 복사해 붙여넣기
3. 우측 하단 **Run** 클릭 → "Success" 뜨면 완료
4. (확인) 좌측 **Table Editor** 에 `site_data` 테이블이 보이면 OK

## 3단계 — 키 연결하기 (둘 중 하나 선택)

### 방법 A — .env 파일 (권장)
1. 프로젝트 루트의 `.env.example` 을 복사해 `.env` 파일 생성
2. Supabase → **Settings → API** 에서 값 복사해 채우기:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
   ```
3. 저장

### 방법 B — 코드에 직접 (간단)
`src/lib/supabase.js` 상단의 이 부분에 붙여넣기:
```js
const FALLBACK_URL = 'https://xxxx.supabase.co';
const FALLBACK_ANON_KEY = 'eyJhbGciOi...';
```

## 4단계 — Vercel 배포 설정 (방법 A 사용 시 필수)

`.env`는 GitHub에 올라가지 않으므로(보안), Vercel에도 키를 등록해야 해요:
1. Vercel 프로젝트 → **Settings → Environment Variables**
2. 두 개 추가:
   - `VITE_SUPABASE_URL` = `https://xxxx.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `eyJhbGciOi...`
3. **Redeploy** (Deployments → 최신 배포 → ⋯ → Redeploy)

> 방법 B(코드 직접)로 했다면 이 단계는 건너뛰어도 돼요. (단, key가 GitHub에 올라가니 비공개 저장소 권장)

## 5단계 — 연동 확인

1. 사이트 접속 → 브라우저 **개발자도구(F12) → Console** 열기
2. 초록색 메시지가 보이면 성공:
   ```
   [SKARTE] Supabase 클라우드 연동 ON  https://xxxx.supabase.co
   [SKARTE] Supabase에서 N개 데이터 로드 완료
   ```
3. 관리자 로그인 → 배너/장비 수정 → 저장 → **다른 브라우저(또는 시크릿 창)** 에서 보면 같은 내용이 보임 = 공유 성공!

---

## 어떤 데이터가 공유되나

클라우드(site_data)에 저장되어 모든 방문자가 공유:
- 장비 목록 · 대여 일정 · 문의 내역(orders)
- 홈 배너 · 이벤트 배너 · 제조사 · 촬영 영상
- 세트 · 베스트 · 할인 · 팝업 공지

이 브라우저에만 저장 (개인 데이터):
- 장바구니 · 위시리스트 · 로그인 세션

---

## 🔒 쓰기 잠금 (보안 강화 — 권장)

사이트 콘텐츠(장비·가격·배너·일정 등)를 **관리자만 수정 가능**하게 잠급니다.
읽기는 그대로라 손님 사이트에는 영향이 없고, 손님 흐름(문의 접수·회원가입)도 계속 동작합니다.

**순서가 중요합니다:**

1. Supabase 대시보드 → **Authentication → Users → Add user**
   - 이메일: `team.skarte@gmail.com` (사이트 관리자 이메일과 동일)
   - 비밀번호: **사이트 관리자 로그인 비밀번호와 동일하게**
   - "Auto Confirm User" 체크
2. 사이트가 관리자 로그인 시 Supabase Auth에 함께 로그인하는 버전인지 확인 (2026-10 이후 배포본이면 OK)
3. `supabase/migrations/0004_site_data_write_lock.sql` 내용을 SQL Editor에서 실행
4. 확인: 시크릿 창에서 손님 문의 접수 1건 + 관리자 재로그인 후 장비 수정 저장
   - 저장 실패 빨간 배너(코드 42501)가 뜨면 → 1번의 계정·비밀번호가 사이트와 같은지 확인
   - 문제 시 롤백 SQL이 같은 파일 하단 주석에 있습니다 (실행 즉시 원상복구)

> 참고: `skeart_orders`(문의) · `skeart_users`(회원) · `skeart_rentals_v2`(예약)는
> 손님 흐름이 직접 쓰기 때문에 이번 단계에서는 열려 있습니다.

---

## 🔐 2단계: 회원 인증을 Supabase Auth로 이전

비밀번호를 공개 읽기 가능한 site_data가 아니라 **Supabase Auth(서버, bcrypt)** 로 옮깁니다.

1. Authentication → Sign In / Providers → Email 에서 **"Confirm email" 끄기**
2. `supabase/migrations/0005_auth_migration.sql` 을 SQL Editor에서 실행
3. 확인: 새 이메일 가입 → 즉시 로그인 / 기존 회원 로그인(자동 이전) / 관리자 회원 관리 메모·블랙리스트 저장
4. 몇 주 뒤 기존 회원이 대부분 이전되면: `delete from site_data where key = 'skeart_users';`
   (옛 비밀번호 해시 공개 데이터 삭제 — 이것으로 노출 종료)

- 기존 회원은 **다음 로그인 때 같은 비밀번호로 자동 이전**됩니다 (회원은 체감 없음)
- 메모·블랙리스트·로그인 차단은 관리자 전용 `admin_notes` 테이블에 저장되어 회원 본인도 읽을 수 없습니다

---

## 🛡️ 3단계: 개인정보 보호 개편 (2026-12)

문의·예약·옛 회원 데이터를 누구나 읽을 수 있는 `site_data`에서 빼서, 권한이 있는 사람만 보는 전용 테이블로 옮깁니다.

| 데이터 | 이전 | 이후 |
|---|---|---|
| 문의 (이름·연락처) | 누구나 읽기·덮어쓰기 | 관리자 전체 / 회원 본인 것만 / 손님은 서버 함수로 접수·조회만 |
| 예약 캘린더 | 누구나 읽기·덮어쓰기 | 관리자만. 손님 화면엔 장비·기간·수량만 (`rental_availability`) |
| 옛 회원 비밀번호 해시 | 누구나 읽기 | 비공개 (`legacy_users`), 서버 함수로만 대조 |
| 일정 공유 링크 키 | 누구나 읽기 | 관리자만. 공유 페이지는 서버가 키를 확인 |

### 실행 순서 (손님이 적은 밤에, 순서 꼭 지키기)

| # | 할 일 | 비고 |
|---|---|---|
| 0 | `0007_hotfix_lock.sql` 실행 | 지금 코드 그대로 실행 가능. 해시 노출·캘린더 덮어쓰기 즉시 차단 |
| 1 | `0008_security_schema.sql` 실행 | 새 테이블·함수 생성. 지금 사이트에 영향 없음 |
| 2 | `0009_move_data.sql` 실행 | 데이터 복사. 마지막 표에서 site_data 와 새 테이블 건수가 같은지 확인 |
| 3 | 새 코드 배포 (Vercel) | 이때부터 2~4 사이엔 관리자 화면에서 문의·캘린더 수정 금지 |
| 4 | `0009_move_data.sql` 한 번 더 | 2~3 사이에 옛 코드로 들어온 문의를 마저 옮김 |
| 5 | `0010_lock_site_data.sql` 실행 | site_data 를 공개 콘텐츠만 남기고 잠금 (옮긴 키는 백업 후 삭제) |
| 6 | 아래 체크리스트 확인 | |

> 3번 전에 5번을 실행하면 손님 문의 접수가 막힙니다.

### 체크리스트
- [ ] 시크릿 창에서 사이트 열림, 장비 상세의 예약 현황·재고 표시 정상
- [ ] 시크릿 창에서 장바구니 문의 → 새 접수번호 발급 → 관리자 문의 관리에 보임
- [ ] 시크릿 창에서 "내 문의 조회"(성함+연락처)로 방금 문의가 보임
- [ ] 다른 사람 접수번호 + 내 연락처로 "기존 예약 수정" → "문의를 찾지 못했어요"
- [ ] 본인 접수번호 + 접수 때 연락처로 "기존 예약 수정" → 상태 '수정됨', 캘린더에서 빠짐
- [ ] 관리자: 수락 → 캘린더 등록 / 거절 → 빠짐 / 문의 수정·삭제 정상
- [ ] 회원 로그인 → 마이페이지에 본인 문의만 보임
- [ ] 일정 공유 링크가 그대로 열림
- [ ] 장비 리스트 구글 시트 동기화 확인 (예약 충돌 검사는 `rental_availability` 를 읽도록 스크립트 수정 필요)

### 문제가 생기면
- **5번 전**: Vercel → Deployments 에서 이전 배포를 Promote 하면 옛 방식으로 돌아갑니다. 단, 새 코드로 들어온 문의는 `orders` 테이블에만 있으니 관리자가 따로 확인해야 합니다.
- **5번 후**: 옮긴 원본은 `site_data_backup_20261201` 테이블에 남아 있습니다. 몇 주 뒤 문제가 없으면 `drop table public.site_data_backup_20261201;`

### 후속 조치 (운영)
- [ ] 관리자(team.skarte@gmail.com) 비밀번호를 길고 다른 곳에서 안 쓰는 것으로 변경
- [ ] Supabase → Logs 에서 site_data 를 외부에서 반복 조회한 흔적 확인
- [ ] 고객 이름·연락처가 공개돼 있었으므로 개인정보 유출 통지·신고 의무 확인
- [ ] 옛 회원(`legacy_users`)에게 비밀번호 재설정 안내 → 대부분 넘어오면 `drop table public.legacy_users;` 와 로그인 폴백 코드 삭제
- [ ] 관리자 화면에서 일정 공유 링크 키 재발급 (예전 키는 공개돼 있었음)
- [ ] (권장) Authentication → Email 의 "Confirm email" 켜기 — 지금은 남의 이메일로도 가입할 수 있음

---

## 자주 묻는 문제

**Q. 콘솔에 "미설정" 경고가 떠요**
→ key가 안 들어간 거예요. 3단계를 다시 확인. (.env 수정 후엔 `npm run dev` 재시작 필요)

**Q. Vercel 배포본만 데이터가 안 보여요**
→ 4단계(Vercel 환경변수) 누락. 등록 후 Redeploy.

**Q. 저장은 되는데 다른 기기에서 안 보여요**
→ key가 다른 프로젝트를 가리키거나, 2단계 SQL이 실행 안 된 경우. Table Editor에서 site_data 확인.
