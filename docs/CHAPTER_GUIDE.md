# 개념 장 본문 작성 규칙

개념 장 하나는 `exams/<id>/topics/<개념 id>.html` 조각 파일 하나입니다. 짧은 예시는 `exams/sample/topics/protocol.html`에 있습니다.
문제를 내는 글이 아니라 **원리를 설명하는 글**입니다. 그 장의 문항이 묻는 개념이 본문에 모두 있어야 합니다.

제목, 문항 수, 문항 카드는 화면이 자동으로 붙이니 쓰지 않습니다. 문항을 언급할 때는 `<a href="#/q/12">Q012</a>`로 연결합니다.

## 쓸 수 있는 블록

| 블록 | 마크업 |
|---|---|
| 요약(맨 처음) | `<p class="lede">…</p>` |
| 소제목 | `<h2>` 3~5개, 필요하면 `<h3>` |
| 그림 | `<figure class="fig"><div class="canvas"><svg viewBox="0 0 W H" role="img" aria-label="요지">…</svg></div><figcaption>한 문장</figcaption></figure>` |
| 비교표 | `<div class="table-wrap"><table class="cmp">…</table></div>`, 강조 칸은 `<td class="pick">` |
| 짧은 카드 | `<div class="cards2"><div class="mini"><h4>이름</h4><span class="mono">부제</span><span>설명</span></div>…</div>` |
| 참고 | `<p class="note"><b>요점.</b> 설명</p>` |
| 단서와 답 | `<dl class="signal-map"><dt>지문의 말</dt><dd>답</dd></dl>` |
| 기억할 규칙 | `<aside class="rule"><b>기억할 규칙</b><ul><li>…</li></ul></aside>` |
| 형광펜, 코드 | `<mark>`, `<code>` |
| 확인 목록(맨 끝) | `<ol data-check><li>…을 설명할 수 있다</li></ol>` |

`<style>`, `<script>`, `style=`, 새 클래스 이름은 쓰지 않습니다.

## SVG
- 그림에는 원리를 그립니다. 무엇이 어디로 흐르는지 화살표에 적습니다.
- 색을 직접 쓰지 말고 클래스를 씁니다. 그래야 다크 모드에서도 보입니다.
  - 글자: 기본, `t-sm`, `t-b`, `t-mono`, `key-text`, `ok-text`, `bad-text`
  - 도형: `box`, `box-soft`, `zone`, `key`
  - 선: `edge`, `edge-key`, `edge-dash`, `bad` / 화살촉: `ah`, `ah-key`
- `marker`의 id는 사이트 전체에서 겹치면 안 됩니다. 개념 id를 앞에 붙입니다(`protocol-a`).
- `viewBox` 폭은 640~760, 글자는 11.5~14px입니다. 한글은 13px에서 한 글자에 13px쯤 잡습니다.

## 문장
- 동료에게 설명하듯 짧고 정확하게 씁니다.
- 버전이나 수치는 공식 문서로 확인합니다. 확인하지 못한 내용은 쓰지 않습니다.
