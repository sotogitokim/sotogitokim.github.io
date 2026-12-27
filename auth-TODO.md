# Everything Donut 관리자 인증과 Welcome 사진

작업 브랜치는 `feat/everything-donut-auth`다. main 병합, 실제 서비스 배포, Members 화면·DB 생성은 범위에서 제외한다. 기존 디자인과 축하 원고, 예약 확인서 로직은 유지한다.

## 현재 구조와 변경 순서

- [x] Astro 정적 관리자 홈·영수증·Welcome 제작기, 공유 경로, 모음 링크, 카드 미리보기·PNG 생성, Pages 워크플로를 확인했다. 이전 방식은 URL 길이에 맞춰 축소한 사진을 #club=에 넣었다.
- [x] 1. `src/admin/auth.ts`, 로그인 페이지와 공통 접근 제어, `supabase/functions/admin-session`, `_shared/auth.ts`에서 이메일·비밀번호 로그인, 세션 유지, 로그아웃과 서버 관리자 확인을 구현한다. 회원가입은 제공하지 않는다.
- [x] 2. `.env.example`과 `.github/workflows/pages.yml`에 공개 설정만 연결한다. 로컬 값은 Git에서 제외된 .env.local에 둔다.
- [x] 3. `supabase/config.toml`과 `supabase/functions/`에 인증·이미지 검증·R2 S3 클라이언트·토큰 모듈을 두고 upload-image, delete-image, welcome-image를 분리한다. 관리자 함수는 JWT와 ADMIN_USER_ID를 검증하고 고객 조회는 서명·만료를 검증한다.
- [x] 4. `src/admin/club-photo.ts`와 기존 maker에서 로컬 미리보기, 7·14·30일 선택(기본 14일), 업로드 상태와 링크 복사를 연결한다. 업로드 전 전체 사진을 4:3으로 늘려 선택한 JPEG 한 장만 저장한다. iPhone 5s(기본)는 최대 3264×2448, 원본 화소 수는 최대 4608×3456이다. 원본 모드는 전체 화소 수에 가장 가까운 4:3 크기로 변환한다.
- [x] 5. `src/shared/club-card.ts`, `tattoo-photo.ts`, `save-card.ts`에서 기존 링크 호환, 한·영 만료 안내, 모음 링크, 카드 다운로드를 확인한다. 사진과 문구는 URL에서 제외한다.
- [x] 6. 타입 검사, 기존·신규 테스트, 정적 빌드, 배포 파일과 비밀값 노출 여부를 확인한다. 실서비스 검증은 별도로 기록한다.

## 저장 및 권한

- Welcome은 비공개 everything-club-welcome의 7days/, 14days/, 30days/ 아래 UUID 파일과 최초 문구 메타데이터를 사용한다. 문구가 바뀌면 같은 폴더에 사진별 문구 이력 파일 하나를 추가한다. 링크를 가진 사람은 만료까지 열람할 수 있다. 별도 DB 테이블은 없다.
- 만료 시각부터 함수가 조회를 거부한다. 실제 객체 삭제는 R2 수명 주기 정책에 맡기며 지연될 수 있다. 이미 저장한 사본은 회수되지 않는다.
- everything-club-members는 영구 보관용으로 예약한다. 자동 삭제 규칙을 적용하지 않고 이번 배포에서는 업로드·삭제를 비활성화한다.
- GitHub Pages의 정적 HTML과 JS는 공개된다. 관리자 UI를 기본 숨김 처리하고 실제 권한은 서버에서 검사한다. 브라우저만으로 작동하는 기존 영수증 도구의 코드는 공개 상태다.
- 공개 변수는 PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY다. 제공한 PUBLIC_SUPABASE_KEY 값은 후자의 이름으로 연결한다.
- Dashboard 전용 값은 R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_WELCOME_BUCKET, R2_MEMBERS_BUCKET, ADMIN_USER_ID, WELCOME_SHARE_SECRET이다. 실제 값은 문서, 저장소, 로그와 응답에 기록하지 않는다.

## 로컬 검증 완료

- Astro 검사와 27개 페이지 빌드, Node 테스트 18개, Deno 함수 검사와 테스트 2개를 통과했다. 빌드 결과에서 서버 전용 키 이름이 검출되지 않았다.
- Chrome에서 모의 API로 관리자 접근 제한, 로그인과 새로고침, 업로드, 고객 사진과 한글 문구, PNG 다운로드, 삭제 후 안내와 로그아웃을 확인했다. 실제 Supabase와 R2에는 쓰지 않았다.
- 3264×2448, 4032×3024, 4608×3456 JPEG로 로컬 서버 디코딩을 확인했다. 브라우저 입력은 JPG·PNG·WebP 최대 32 MiB, 서버 업로드는 변환한 JPEG 최대 8 MiB다. 서버는 메타데이터를 제거하고 실제로 디코딩한 뒤 저장한다.

```sh
nvm use
npm ci
npm run check
node --test tests/*.test.mjs
npm run build
(cd supabase && deno check functions/*/index.ts && deno test --allow-env)
```

## 배포 순서

1. Supabase Auth에서 관리자 이메일 계정과 UID를 확인하고 공개 회원가입을 끈다. Edge Functions Secrets에 위 Dashboard 전용 값이 있는지 확인한다. ADMIN_USER_ID는 관리자 UID와 일치해야 한다. WELCOME_SHARE_SECRET에는 안전하게 무작위 생성한 32바이트 이상의 값을 쓴다. 변경하면 기존 서명 링크가 무효가 된다.
2. R2에서 Welcome 버킷의 공개 접근이 꺼져 있고 각 접두사에 7·14·30일 삭제 규칙이 연결됐는지 확인한다. R2 키에는 해당 버킷의 객체 읽기·쓰기·삭제 권한이 필요하다.
3. 프로젝트 루트에서 아래 명령을 실행한다. 고객용 welcome-image만 로그인 없이 호출할 수 있으며 함수 안에서 공유 서명을 검사한다.

```sh
npx supabase login
npx supabase functions deploy admin-session --remote=sqhqqcmcizagglygdhlq
npx supabase functions deploy welcome-image --no-verify-jwt --remote=sqhqqcmcizagglygdhlq
npx supabase functions deploy delete-image --remote=sqhqqcmcizagglygdhlq
npx supabase functions deploy upload-image --remote=sqhqqcmcizagglygdhlq
```

4. 로컬에서 `npm run dev` 실행 후 `/everything-donut/admin/login/`에 로그인한다. `/everything-donut/admin/welcome-to-everything-club-maker/`에서 테스트한다. 로컬에서도 배포한 함수와 실제 R2를 사용한다. localhost 링크는 고객에게 보내지 않는다.
5. GitHub 저장소 Settings → Secrets and variables → Actions → Variables에 PUBLIC_SUPABASE_URL과 PUBLIC_SUPABASE_PUBLISHABLE_KEY를 등록한다. 기존 dev 검증 후 main 반영 시 Pages가 자동 배포된다. 공개 도메인에서 새 링크를 만들어 고객에게 전달한다.

같은 파일을 편집하는 동안에는 기존 업로드를 삭제할 수 있다. 새 파일 선택, 초기화 또는 새로고침 시 제작기의 업로드 기록이 사라진다. 예전에 사진 자체를 담아 보낸 링크에는 만료 규칙이 적용되지 않는다.

## 관리자 리팩토링

- [x] AdminLayout으로 공통 문서 구조, 스타일, 접근 제어를 통합했다. 로그인 화면만 인증 없이 표시한다.
- [x] 관리자 확인 중 일시적인 서버 오류가 발생하면 작성 중인 내용을 유지하며 인증 재시도를 제공한다.
- [x] 사진 크기·형식, 세션, 권한, 보관 기간, 통신 오류를 구분해 안내한다.
- [x] 같은 파일의 화질·색상·보관 기간 조합별로 저장 정보를 유지한다. 설정을 바꿔도 삭제가 가능하고, 조합을 되돌리면 기존 사진을 재사용한다.
- [x] 문구만 수정할 때는 upload-image로 이전 서명 토큰과 새 문구를 보낸다. 서버에서 서명과 원래 만료일을 검증하고 새 버전 링크를 발급한다. 새 링크도 1,000자 미만이다.
- [x] welcome-image가 전달한 만료 시각에 열린 탭의 사진을 제거한다. 백그라운드 탭이 다시 표시될 때도 확인한다. 수동 삭제는 다음 서버 조회부터 반영된다.
- [x] 모의 응답으로 Chrome 320·390·1280px에서 관리자 기능을 검증했다. 인증 재시도, 문구 수정, 타투와 식 추가·삭제, 모음 링크, 언어 변경, PNG, 만료 동작을 확인했다.

### 배포와 저장 시 주의사항

- 이번 변경은 로컬에서 검증했다. 기존 운영 함수에는 새 문구 처리와 만료 시각 응답이 없다. **프론트 배포 전에** 위 명령으로 admin-session, welcome-image, delete-image, upload-image 순서로 갱신한다. 기존 토큰을 계속 지원한다. 추가 Secrets와 DB 변경은 없다.
- 최초 링크는 R2 사진 한 건을 읽는다. 문구 수정 시 같은 접두사 아래 `UUID.jpg.captions.json`을 읽고 조건부 저장하며, 수정 링크 조회는 이 파일과 사진을 각각 한 번 읽는다. 원본 링크와 이전 수정 링크에는 각 시점의 문구가 유지된다. 사진 삭제 시 수정한 문구 이력도 함께 삭제한다.
- 문구 파일은 마지막 수정 시점 기준으로 R2 Lifecycle이 적용되어 원본보다 늦게 삭제될 수 있다. 공유 링크는 사진의 최초 만료 시각을 넘겨 조회할 수 없다. 이미 다운로드한 파일은 회수되지 않는다.

## 실서비스 확인

- [ ] 새 함수 배포 후 실제 R2에서 문구 두 번 변경, 이전 링크와 새 링크의 문구 비교, 사진 한 장 유지 및 수동 삭제 확인

- [ ] 로그인 성공·실패, 비관리자 거부, 새로고침, 다른 탭에서 로그아웃과 직접 URL 접근을 확인한다.
- [ ] 각 기간별 업로드, 비공개 객체, 고객별 링크 분리, DM 공유와 모바일 PNG 저장을 확인한다.
- [ ] 만료·삭제·변조 링크와 권한 없는 요청, 이전 링크와 사진 없는 화면을 확인한다.
