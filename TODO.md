# sotogito.com 작업 목록

첫 공개 목표는 프로필에서 연결할 Everything Donut 사이트다. 기본 언어는 영어이며 한국어로 전환할 수 있다.

## 작업 순서

| 순서 | 할 일 | 상세 목록 |
| --- | --- | --- |
| 1 | Astro 개발환경을 구성하고 GitHub Pages에서 배포를 확인한다. | [공통 개발환경](docs/todo/environment.md) |
| 2 | 작가별 파일 구조와 한·영 전환을 구현한다. | [공통 개발](docs/todo/development.md) |
| 3 | 메인과 원고가 준비된 About, Everything Club부터 만든다. | [Everything Donut 개발](docs/todo/everything-donut/development.md) |
| 4 | 캐릭터 정보와 예약 질문이 정해지는 대로 각 기능을 구현한다. | [멤버 목록과 예약 양식](docs/todo/everything-donut/development.md) |
| 5 | 프로필에 올릴 주소에서 두 언어로 주요 기능을 점검한다. | [공개 전 확인](docs/todo/everything-donut/development.md#공개-전-확인) |

[Everything Donut 디자인](docs/todo/everything-donut/design.md)은 별도로 관리한다. 초기 구현은 브라우저 기본 스타일을 유지하며, 작가가 지시한 디자인만 적용한다.

## 작업 목록 관리

- 완료 여부는 상세 목록에서 체크한다. 원고 작성과 페이지 구현은 따로 기록한다.
- 여러 작가가 함께 쓰는 작업은 `docs/todo/`에, 작가별 작업은 `docs/todo/작가명/`에 둔다.
- Sukipi와 개인용 도구는 [공통 개발의 향후 범위](docs/todo/development.md#향후-범위)에 기록하고 세부 기획이 시작되면 분리한다.

## 예약 및 고객 안내

현재 단계는 요구사항 검토다. 구현 방식과 미정 정책의 합의 후 개발한다.

1. [예약과 고객 안내 네 페이지](docs/todo/everything-donut/development.md#예약-및-고객-안내)에서 한국어 문구와 입력 규칙을 검토한다.
2. [관리자 기능](docs/todo/development.md#예약-및-도안-관리자)과 [저장소 및 고객별 접근 방식](docs/todo/environment.md#고객별-안내-구현안)을 결정한다.
3. 공통 예약 양식과 관리 안내부터 구현하고, 권한 검증 후 고객별 안내와 도안 전달을 연결한다.
4. [모바일 화면](docs/todo/everything-donut/design.md#예약과-고객-안내)과 한·영 동작을 점검한다.
