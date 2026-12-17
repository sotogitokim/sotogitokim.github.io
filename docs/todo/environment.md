# 공통 개발환경

[전체 목록](../../TODO.md) · [공통 개발](development.md)

## 권장 구성

공개 페이지는 Astro가 빌드할 때 HTML로 만든다. 소개 글과 캐릭터 설명은 Markdown으로 관리하고, 예약 양식처럼 방문자의 입력에 반응하는 기능에만 브라우저용 TypeScript를 쓴다. 첫 공개에는 데이터베이스 연결이 필요 없다.

| 영역 | 초기 선택 | 선택 이유 |
| --- | --- | --- |
| 실행 환경 | Node.js 24 LTS, npm | 로컬과 GitHub Actions에서 같은 환경을 재현한다. |
| 사이트 | Astro 정적 출력, TypeScript strict | 페이지 틀을 공유하고 언어별로 직접 열 수 있는 HTML을 만든다. |
| 콘텐츠 | Markdown, Astro 콘텐츠 컬렉션, UI 문구 사전 | 작가가 원고를 수정할 때 페이지 코드를 건드리지 않고 필수 항목 누락도 검사한다. |
| 이미지 | 저장소에 게시용 이미지 보관 | 이미지가 적은 동안 글과 그림을 한 번에 배포한다. |
| 배포 | GitHub Actions → GitHub Pages | 검사를 통과한 정적 결과물만 공개한다. |
| 도메인 | Cloudflare DNS | 도메인 연결과 이미지 저장소 선택을 독립적으로 관리한다. |
| 개인용 데이터 | 추후 Supabase Auth, Postgres, RLS | 개인 기록이 필요할 때 인증과 데이터 접근 권한을 함께 적용한다. |

## 1. 로컬 개발

- [x] 프로젝트에서 Node.js 24 LTS를 사용하고 `.nvmrc`에 24를 지정한다.
- [x] 기존 문서를 보존하며 최소 구성으로 Astro를 설정한다. 예제 스타일, CSS 초기화, UI 라이브러리는 추가하지 않는다.
- [x] `package-lock.json`을 커밋하고 `node_modules/`, `.astro/`, `dist/`, 실제 환경변수 파일은 Git에서 제외한다.
- [x] `astro check`와 Prettier의 Astro 플러그인을 설정한다. 기본 빌드와 별도로 타입 검사를 실행한다.
- [ ] README에 설치부터 확인까지 순서대로 기록한다. 새로 받은 저장소에서 아래 명령을 검증한다.

```sh
npm ci
npm run dev
# 개발 서버를 종료한 뒤 실행
npm run check
npm run build
npm run preview
```

## 2. 파일 구조와 다국어

[영역별 디렉터리 구조](development.md#영역별-디렉터리-구조)에 따라 작가별 원고와 기능을 분리한다. `src/content.config.ts`에서 각 작가의 `content/` 경로와 필수 항목을 정의한다.

- [ ] 영어 기본 주소에는 언어 접두사를 생략하고 한국어에만 `/ko/`를 붙인다. 두 언어는 같은 페이지 템플릿을 사용한다.
- [ ] 같은 콘텐츠에 공통 ID를 부여해 언어 전환 시 같은 멤버로 연결한다. 빌드 전에 번역 쌍과 이미지 참조를 검사한다.
- [ ] 예약 양식에서 언어를 바꿀 때 입력값은 메모리에 유지하고 URL과 문구를 갱신한다. 답변은 URL에 넣지 않는다.

## 3. 검사와 배포

- [ ] CI에서 `.nvmrc`를 읽어 Node.js 버전을 맞춘다.

- [ ] GitHub Pages의 배포 소스를 GitHub Actions로 설정한다. 사용자 사이트의 기본 경로는 `/`로 둔다.
- [ ] 풀 리퀘스트에서 `npm ci`, 포맷 검사, 타입 검사, 빌드를 실행한다. 기본 브랜치에서는 검사 성공 후 `dist/`만 배포한다.
- [ ] 예약 문안 생성 함수를 화면 코드와 분리하고 두 언어의 필수값, 빈 선택 항목, 줄바꿈을 자동 테스트한다.
- [ ] 기본 제공 주소에서 하위 페이지 직접 접속, 새로고침, 언어 전환, 이미지와 404 페이지를 확인한다.
- [ ] 배포 실패 시 로그 확인 방법과 이전 정상 커밋으로 되돌려 재배포하는 절차를 README에 기록한다.

## 4. 도메인 연결

- [ ] GitHub에서 도메인 소유권을 확인하고 Pages의 사용자 지정 도메인에 `sotogito.com`을 등록한다.
- [ ] Cloudflare에서 기존 DNS 레코드를 확인하고 GitHub Pages 안내에 따라 루트 도메인을 연결한다. `www` 사용 여부를 정한다.
- [ ] Astro의 `site`를 최종 도메인으로 설정하고 HTTPS를 적용한다. 프로필 링크와 한국어 주소를 휴대폰에서 확인한다.

## 5. 이미지 관리

- [ ] 원본은 공개 저장소 밖에 백업한다. 게시본은 공개 동의와 위치 등 메타데이터를 확인한 뒤 멤버 ID 기준으로 정리한다.
- [ ] Astro 이미지 처리로 게시본의 크기와 형식을 최적화하고 휴대폰에서 화질과 전송량을 확인한다.
- [ ] 이미지 교체로 저장소나 빌드 부담이 커지면 Cloudflare R2를 검토한다. 관리자 화면에서 권한별 업로드가 필요하면 Supabase Storage도 비교한다.

## Supabase

개인용 도구를 시작할 때 진행한다. 공개 페이지와 예약 문안 복사 기능은 Supabase 없이 계속 동작해야 한다.

- [ ] 개발용과 운영용 데이터를 분리하고 스키마와 접근 정책 변경은 `supabase/migrations/`에서 관리한다.
- [ ] 관리자 계정을 지정하고 개인 데이터 테이블에 RLS를 적용한다. 로그인 여부와 관리자 권한을 따로 검사한다.
- [ ] 브라우저에는 프로젝트 URL과 publishable key만 사용한다. secret 키와 service_role 키는 정적 사이트와 저장소에 포함하지 않는다.
- [ ] 테스트 데이터로 비로그인 사용자, 일반 사용자, 관리자의 조회·추가·수정·삭제 권한을 각각 검증한다.
- [ ] 실제 기록을 넣기 전 보관 기간, 삭제 절차, 백업과 복구 방법을 확인한다.

## 설정 참고

- [Node.js 지원 일정](https://nodejs.org/en/about/previous-releases) · [Astro 설치 조건](https://docs.astro.build/en/install-and-setup/)
- [Astro의 GitHub Pages 배포 안내](https://docs.astro.build/en/guides/deploy/github/)
- [Supabase API 키 구분](https://supabase.com/docs/guides/api/api-keys)
