# 공통 개발

[전체 목록](../../TODO.md) · [공통 개발환경](environment.md)

## 사이트 구조

- [ ] 루트 주소 `/`에 표시할 내용과 공개할 링크를 결정한다.
- [ ] `/everything-donut`과 향후 `/sukipi`를 독립적으로 추가하고 수정할 수 있게 작가별 폴더를 나눈다.
- [ ] 작가별 원고, 이미지 참조, 페이지 코드의 위치를 정하고 공통 기능은 별도 폴더에 둔다.
- [ ] 영어는 `/everything-donut/`, 한국어는 `/ko/everything-donut/` 형식으로 통일하고 존재하지 않는 주소의 처리 방식을 결정한다.
- [ ] 새 작가와 페이지를 추가하는 방법을 README에 기록한다.

## 영역별 디렉터리 구조

```text
src/
├── everything-donut/
│   ├── views/                  # 메인, About, Club, 멤버, 예약 화면
│   ├── components/
│   ├── layouts/
│   ├── content/
│   │   ├── en/
│   │   └── ko/
│   ├── scripts/                # 예약 문안 생성과 복사
│   ├── assets/
│   ├── styles/                 # 디자인 지시 후 사용
│   └── i18n/
├── sukipi/
│   ├── views/
│   ├── components/
│   ├── layouts/
│   ├── content/
│   │   ├── en/
│   │   └── ko/
│   ├── scripts/
│   ├── assets/
│   ├── styles/
│   └── i18n/
├── admin/                      # 개인용 도구 (가칭)
│   ├── views/
│   ├── components/
│   ├── layouts/
│   ├── scripts/
│   ├── services/               # 권한이 필요한 데이터 조회와 변경
│   └── types/
├── shared/
│   ├── components/
│   ├── layouts/
│   ├── utils/
│   ├── types/
│   ├── i18n/
│   └── lib/
│       └── supabase/
├── content.config.ts           # 작가별 content/에서 원고를 읽도록 설정
└── pages/                      # URL과 화면 연결
    ├── index.astro
    ├── everything-donut/
    ├── sukipi/
    ├── admin/
    └── ko/
        ├── everything-donut/
        └── sukipi/
```

- 각 영역은 다른 영역의 코드를 직접 가져오지 않는다. 여러 영역에서 함께 쓰는 코드만 `shared/`에 둔다.
- `pages/`에서 언어와 경로를 정하고 해당 영역의 `views/`를 불러온다. 예를 들어 영어와 한국어 About 경로는 모두 `everything-donut/views/About.astro`를 사용한다.
- 폴더는 필요할 때 생성한다. `styles/`는 작가가 디자인을 지시한 이후에만 사용한다.

## 공개 페이지의 영어·한국어 지원

- [ ] 첫 방문 시 영어로 표시하고 한국어와 영어를 서로 전환할 수 있게 한다.
- [ ] 언어를 바꿀 때 현재 페이지를 유지하고, 다른 페이지로 이동해도 선택한 언어를 유지한다.
- [ ] URL로 언어를 판별하고 새로고침 및 링크 공유 시 같은 언어로 열리는지 확인한다.
- [ ] 공통 문구와 작가별 원고를 분리하고 번역 누락을 확인할 방법을 마련한다.
- [ ] 선택한 언어에 맞게 문서 언어 속성과 페이지 제목을 갱신한다.

## 향후 범위

### Sukipi

- [ ] 활동 시작 시 `/sukipi`의 페이지 구성과 콘텐츠를 정한다.
- [ ] `docs/todo/sukipi/`에 개발과 디자인 목록을 분리하고 공통 언어 전환 기능을 적용한다.

### 개인용 도구

- [ ] 공개 메뉴에 연결하지 않을 개인용 페이지의 주소와 관리자 인증 방식을 정한다.
- [ ] 고객 수와 작업 건수를 구분하고 기간별 매출, 비용, 수익의 집계 기준을 정한다.
- [ ] 고객 특성 통계에 필요한 항목을 검토한다. 인종 등 민감한 정보는 수집 필요성, 동의, 보관 및 삭제 기준을 검토하기 전까지 수집하지 않는다.
- [ ] 개인 기록이 공개 HTML이나 데이터 파일에 포함되지 않도록 하고 [Supabase 접근 권한](environment.md#supabase)을 검증한다.
