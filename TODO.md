# sotogito.com 작업 목록

첫 공개 목표는 프로필에서 연결할 Everything Donut 사이트다. 기본 언어는 영어이며 한국어로 전환할 수 있다.

## [Everything Donut 페이지 목록](docs/todo/everything-donut/development.md)

**현재 작업은 [Everything Donut 디자인](docs/todo/everything-donut/design.md)이다.** MVP 5개 페이지와 관리자 영수증 입력, Club 가입 축하 화면의 기본 구현을 마쳤다. 페이지별 기능과 결정 사항은 목록에서 각 문서로 이동해 관리한다.

[공통 글씨 색상](docs/todo/colors.md) · [공통 폰트](docs/todo/fonts.md) · [데이터와 이미지 저장 기준](docs/todo/environment.md#5-데이터와-이미지-저장-기준) · [멤버 데이터 항목](docs/todo/everything-donut/page/members.md#데이터와-이미지)

## 작업 순서

| 순서 | 할 일 | 상세 목록 |
| --- | --- | --- |
| 1 | Astro 개발환경을 구성하고 GitHub Pages에서 배포를 확인한다. | [공통 개발환경](docs/todo/environment.md) |
| 2 | 작가별 파일 구조와 한·영 전환을 구현한다. | [공통 개발](docs/todo/development.md) |
| 3 | 예약 양식부터 작업 후 안내까지 고객용 5개 페이지를 순서대로 준비한다. | [MVP](docs/todo/everything-donut/development.md#mvp) |
| 4 | 페이지별 디자인을 적용하고 모바일에서 한·영 기능을 점검한다. | [공개 전 확인](docs/todo/everything-donut/development.md#공개-전-확인) |
| 5 | 후속 작업으로 홈과 공개 페이지 연결을 준비한다. | [MVP 이후](docs/todo/everything-donut/development.md#mvp-이후) |

[Everything Donut 디자인](docs/todo/everything-donut/design.md)은 별도로 관리한다. 초기 구현은 브라우저 기본 스타일을 유지하며, 작가가 지시한 디자인만 적용한다.

## 작업 목록 관리

- 완료 여부는 상세 목록에서 체크한다. 원고 작성과 페이지 구현은 따로 기록한다.
- 여러 작가가 함께 쓰는 작업은 `docs/todo/`에, 작가별 작업은 `docs/todo/작가명/`에 둔다.
- Sukipi와 개인용 도구는 [공통 개발의 향후 범위](docs/todo/development.md#향후-범위)에 기록하고 세부 기획이 시작되면 분리한다.
