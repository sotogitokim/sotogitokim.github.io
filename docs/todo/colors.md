# 공통 글씨 색상

[전체 목록](../../TODO.md) · [공통 CSS](../../src/shared/styles/colors.css) · [폰트](fonts.md)

## [색상 견본 보기](http://localhost:4321/design/color-specimen/)

`npm run dev` 실행 후 `/design/color-specimen/`에서 작은 색상 칩, HEX 코드, 영문 이름을 한 줄씩 확인한다. 견본은 공개 빌드에서 제외한다.

| 이미지 순서 | 이름 | HEX | CSS |
| --- | --- | --- | --- |
| 1 | 스카이 블루 | `#3CA2E6` | `var(--color-sky-blue)` |
| 2 | 로열 블루 | `#233EB5` | `var(--color-royal-blue)` |

두 색은 이미지의 글씨 부분을 눈으로 비교한 추정값이다. 로열 블루는 언어 전환 버튼과 About 본문의 Everything Donut에 적용했다. 스카이 블루는 Everything Club 소개글과 뒷면 덕담에 적용했다. 특히 첫 번째 색은 흰 배경에서 작은 글씨로 쓰기 전에 대비를 확인한다.

## Everything Club 공지

Rules 아래 공지문에 `#D00000` (`var(--color-notice-red)`)을 사용한다.

## 메뉴 연락처

Email과 Instagram 라벨 및 링크에 `#CF2678` (`var(--color-contact-pink)`)를 사용한다.

## 공통 선택 배경

전체 페이지에 글자 드래그 선택 배경으로 `#B3D7FF` (`var(--color-selection)`)를 사용한다.

## 관리 방법

- 색상값은 공통 CSS에서 변경한다. [견본](../../src/design/ColorSpecimen.astro)은 같은 변수에서 색과 코드를 읽는다. 새 색을 추가하면 견본의 colors 목록에 이름과 변수명을 넣고 이 표를 갱신한다.
- 적용을 결정한 뒤 사용할 레이아웃에서 공통 CSS를 한 번 가져오면 하위 요소에서 `color: var(--color-royal-blue)`처럼 사용할 수 있다.
