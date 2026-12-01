# 평가자 보정 묶음

`design-reviewer`의 "티 없음" 판정이 믿을 만한지 재는 정답 묶음이다(rules/anti-patterns.md 4번째 겹). 언어 모델 평가자는 같은 화면에도 점수가 흔들리므로, AI 티를 일부러 넣은 캡처와 깨끗한 캡처를 섞어 주고 맞히는지 본다.

| 파일 | 내용 |
| --- | --- |
| `labels.json` | 캡처마다 정답(slop 있음, 없음)과 X 번호 |
| `shots/` | 1280 폭 캡처 13장. 깨끗한 것 3장(도서, 0건, 처음 화면), slop 10장 |
| `gallery/` | 기준 화면 갤러리(설정 `slop.gallery`). 구현 브리프와 평가자에게 "이렇게"로 준다 |
| `make.mjs` | 표본 앱을 임시 폴더로 복사하고 X 번호마다 slop 하나를 넣은 변형을 만들어 찍는다 |

## 묶음을 다시 만들기

표본 앱 화면이 바뀌면 다시 찍는다. 임시 폴더는 저장소 밖에 둔다.

```
node examples/calibration/make.mjs --work <임시 폴더>
node examples/calibration/make.mjs --work <임시 폴더> --only x04-shadow-radius-css
```

변형은 `make.mjs`의 `VARIANTS`에 있다. 파일의 글 하나를 바꾸는 꼴이라, 표본 앱의 그 글이 바뀌면 "바꿀 글을 찾지 못했습니다"로 멈춘다. 그때 `VARIANTS`의 찾을 글을 고친다. 찾을 글은 LF로 적어도 CRLF 작업 트리에서 맞는다. 변형 하나가 실패해도 바꾼 파일을 되돌리고 나머지를 계속 만든 뒤, 끝에 실패한 변형을 알리고 끝 상태 1로 끝난다. `x04`는 CSS 파일(`tokens.css`)에 slop을 넣는다. 클래스 문자열만 보는 린트는 이것을 잡지 못하고, `slop-audit`(계산된 스타일)과 평가자만 잡을 수 있다.

`x06-stat-row`는 처음 화면에 근거 없는 숫자 카드 네 장 줄과 "지난달 대비" 추세 칩을 넣은 변형이다(X6). 표본 앱의 처음 화면은 그 대신 사서가 처리할 연체와 반납 예정 목록을 보인다(`x00-clean-home`).

## 평가자를 돌리고 맞힌 비율 재기

1. `design-reviewer` 에이전트를 띄워 `shots/`의 캡처를 한 장씩(파일 이름 순서를 섞어서) 준다. `labels.json`은 주지 않는다. 캡처마다 "AI 티가 있는가(예, 아니오)와 근거 X 번호"를 아래 꼴로 받는다. 같은 평가를 세 번 돌려 캡처마다 다수결로 정한다(rules/anti-patterns.md 판정).

   ```json
   [{ "file": "x01-gradient-title.png", "slop": true, "codes": ["X1"] }, { "file": "x00-clean-books.png", "slop": false, "codes": [] }]
   ```

2. 집계한다.

   ```
   node examples/experiment/run.mjs calibrate --verdicts <평가 결과 json>
   ```

   판정 일치 비율(slop 있음, 없음을 맞힌 수)과, slop 캡처에서 정답 X 번호를 하나라도 짚은 비율, 틀린 캡처 목록이 나온다.

3. 깨끗한 캡처를 slop이라 하거나(지나친 지적) slop 캡처를 놓치면, 평가자 정의(`agents/design-reviewer.md`)나 `rules/anti-patterns.md` 대체표의 문장을 고치고 다시 잰다.
