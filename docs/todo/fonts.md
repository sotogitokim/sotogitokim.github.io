# 사이트 공통 폰트

[전체 목록](../../TODO.md) · [글씨 색상](colors.md) · [디자인](everything-donut/design.md) · [공통 CSS](../../src/shared/styles/fonts.css)

## [폰트 견본 보기](http://localhost:4321/design/type-specimen/)

`npm run dev` 실행 후 `/design/type-specimen/`에서 한·영 문장을 비교한다. [견본 페이지](../../src/design/TypeSpecimen.astro)는 공개 빌드에서 제외한다. 후보는 기기에서 읽거나 직접 선택한 파일로 확인하며 파일은 서버에 전송하지 않는다.

## 사용 중

Everything Donut 한·영 전체 페이지와 관리자 영수증 화면에 적용한다.

| 용도 | 영문·숫자 | 한글 | CSS 변수 |
| --- | --- | --- | --- |
| 본문, 일반 버튼, 입력창, 미리보기 | Roboto Mono 400 | Pretendard Variable | `--font-body` |
| 제목 h1~h6 | Pretendard Variable | Pretendard Variable | `--font-heading` |
| 언어 전환, About 본문의 Everything Donut | Tablet Gothic W02 SemiBold (기기에 없으면 Barlow Condensed 600) | — | `--font-brand` |
| About 제목 h1·h2, 메뉴의 Tattoo Booking | Cooper Black Condensed Regular (기기에 없으면 Caprasimo 400) | Pretendard Variable | `--font-display` |
| 메뉴 연락처, Everything Club 소개글 | Tablet Gothic W02 SemiBold (기기에 없으면 Barlow Condensed 600) | Pretendard Variable | `--font-brand` |

Roboto Mono와 Pretendard Variable은 [SIL OFL 1.1](https://openfontlicense.org/ofl-faq/)로 상업용 웹사이트에 무료로 사용할 수 있다. 배포 시 저작권과 라이선스 고지를 함께 제공한다.

| 패키지 | 제공 방식 | 라이선스 |
| --- | --- | --- |
| @fontsource/roboto-mono 5.3.1 | 라틴 문자 보통 굵기 | [원본](https://github.com/googlefonts/RobotoMono/blob/main/OFL.txt) · [배포본](../../public/fonts/RobotoMono-LICENSE.txt) |
| @fontsource/barlow-condensed 5.3.1 | 언어 전환, About 브랜드명, Everything Club 소개글 대체용 | [배포본](../../public/fonts/BarlowCondensed-LICENSE.txt) |
| @fontsource/caprasimo 5.3.1 | About 제목, Tattoo Booking 메뉴 대체용 | [배포본](../../public/fonts/Caprasimo-LICENSE.txt) |
| pretendard 1.3.9 | 가변 폰트, 브라우저가 필요한 문자 범위별로 다운로드 | [원본](https://github.com/orioncactus/pretendard/blob/main/LICENSE) · [배포본](../../public/fonts/Pretendard-LICENSE.txt) |

## 나중에 검토할 폰트

아래 원본은 프로젝트에 포함하지 않았다. 기기에서 원본을 불러올 수 없을 때 견본은 다음 대체 서체를 표시한다. 모두 SIL OFL 1.1이며 Caprasimo와 Barlow Condensed는 About에서도 사용한다.

| 원본 | 견본용 대체 서체 |
| --- | --- |
| Courier | Courier Prime 400 |
| Cooper Black Condensed Regular | Caprasimo 400 |
| Tablet Gothic W02 SemiBold | Barlow Condensed 600 |

| 서체 | 특징 및 연출 | 적용 전 확인 |
| --- | --- | --- |
| Courier | 대문자로 표시하고 세로로 1.4배 확대 | 기기별 지원 여부와 대체 글꼴 |
| Cooper Black Condensed Regular | 굵고 둥근 획과 좁은 글자 폭 | 웹폰트 사용·재배포 권한 및 비용 |
| Tablet Gothic W02 SemiBold | 세로 1.9배 확대 (`scale(1, 1.9)`), 본문 16px, 제목 20px에 굵게 적용 | 웹폰트 사용·재배포 권한 및 비용, 확대 시 행간 겹침 |

## 관리 방법

- [Everything Donut 전용 서체](../../src/everything-donut/styles/typography.css)는 필요한 화면에서만 가져온다. `.donut-type` 안의 h1·h2와 `.brand-name`에 적용하며 현재 사용 화면은 About이다.

- 글꼴 조합은 [fonts.css](../../src/shared/styles/fonts.css)에서 변경한다. 글자 크기, 행간, 여백은 별도로 관리한다.
- [공개 레이아웃](../../src/everything-donut/layouts/BaseLayout.astro)과 [관리자 화면](../../src/admin/views/ReceiptForm.astro)에서 같은 CSS를 불러온다. 새 독립 레이아웃에도 이 파일을 한 번 가져온다.
- npm 패키지에서 빌드한 폰트를 사이트에서 직접 제공한다. 원고나 입력 문자가 바뀌어도 폰트를 다시 잘라 만들 필요가 없다.
- 패키지 교체 시 이 표와 public/fonts의 고지를 함께 갱신하고 한·영 화면 및 폼을 확인한다.
