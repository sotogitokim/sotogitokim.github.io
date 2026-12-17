# sotogito.com

## 로컬 실행

Node.js 24와 npm을 사용한다. nvm을 사용하면 프로젝트 루트에서 다음 명령을 실행한다.

```sh
nvm install
npm ci
npm run dev
```

이미 설치했다면 새 터미널에서 `nvm use` 후 `npm run dev`를 실행한다.
현재 루트 페이지는 없으므로 터미널에 표시된 주소 뒤에 다음 경로를 붙인다.

- [About](http://localhost:4321/everything-donut/about/)
- [Everything Club](http://localhost:4321/everything-donut/everything-club/)

한국어 주소는 경로 앞에 `/ko`를 붙인다. 각 페이지의 제목 아래 본문은 `src/everything-donut/content/`의 `en/`, `ko/`에서 해당 Markdown 파일을 편집한다.

## 검사 및 미리보기

```sh
npm run format:check
npm run check
npm run build
npm run preview
```
