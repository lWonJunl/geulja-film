# GlyphReel

사진과 영상을 움직이는 글자 그림으로 바꾸는 정적 웹 페이지입니다.
모든 처리는 브라우저 안에서만 이루어지고, 파일은 서버로 전송되지 않습니다.

## 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 구조 |
| `css/style.css` | 스타일 |
| `js/main.js` | 모듈 연결, 재생 루프, 버튼 |
| `js/ticker.js` | 초당 장면 수 맞추기 |
| `js/media.js` | 사진·영상 불러오기 |
| `js/sample.js` | 처음에 보이는 예시 그림 |
| `js/renderer.js` | 픽셀을 글자로 바꿔 그리기 |
| `js/palette.js` | 장면에서 대표색 뽑기 |
| `js/settings.js` | 설정 패널, 스타일 미리보기 |
| `js/presets.js` | 스타일 프리셋 목록 |
| `js/export-dialog.js` | 영상 저장 창 |
| `js/composer.js` | 저장할 화면 구성(정보 줄, 작품, 코드 창) |
| `js/tracer.js` | `renderer.js`에 줄별 실행 기록을 끼워 넣고 추적 |
| `js/code-view.js` | 저장 영상의 코드 창 |
| `js/exporter.js` | PNG·MP4·WebM·GIF 저장 |
| `js/gif.js` | GIF 인코더 |

## 로컬에서 보기

ES 모듈을 쓰기 때문에 `index.html`을 더블클릭하면 동작하지 않습니다. 이 폴더에서 로컬 서버를 실행하세요.

```
python -m http.server 8000
```

그다음 `http://localhost:8000`을 엽니다.

## GitHub Pages 배포

빌드 과정과 외부 라이브러리가 없습니다.

1. 이 폴더의 내용을 저장소 루트에 올립니다.
2. Settings → Pages에서 Source를 `Deploy from a branch`, 브랜치를 `main`, 폴더를 `/ (root)`로 설정합니다.
3. `https://<사용자명>.github.io/<저장소명>/`에서 열립니다.

모든 경로가 상대 경로라 하위 주소에서도 그대로 동작합니다.
