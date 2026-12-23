# cert-study-kit

자격증 공부 자료를 Claude Code에 주면 **개념 정리, 문항 해설, 모의시험, 오답 노트**가 있는 나만의 학습 사이트로 만들어 줍니다.
AWS 자격증을 공부하며 만든 사이트를 다른 시험에도 쓸 수 있게 고친 것입니다.

- 객관식(2~10지선다), 복수 정답, O/X, 단답형, 긴 지문, 코드, 그림 문항
- 틀린 문항과 책갈피가 쌓이는 오답 노트, 이어 풀기, 시험별 기록
- 결과물은 HTML 파일 하나. 더블클릭하면 인터넷 없이도 열립니다
- 원하면 내 Cloudflare 계정(무료)에 비밀번호를 걸어 올리고 휴대폰과 PC의 기록을 맞춥니다

## 시작하기

[Claude Code](https://claude.com/claude-code), Python 3.9 이상, Git이 필요합니다.

```
git clone https://github.com/kimhagyeong/cert-study-kit.git
cd cert-study-kit
claude
```

그다음 이렇게 말하면 됩니다. 자료 파일은 `source/` 폴더를 만들어 넣어 두세요.

> source 폴더에 있는 PDF로 SQLD 공부 사이트 만들어 줘

> 내 클라우드플레어에 올려서 휴대폰으로도 보게 해 줘

진행 상황을 파일에 남기므로, 세션이 끝나면 새 세션에서 "이어서 해 줘"라고 하면 됩니다.
Claude가 따르는 규칙은 [CLAUDE.md](CLAUDE.md)와 [.claude/skills](.claude/skills)에 있습니다.

## 먼저 구경하기

```
python build/build.py sample
```

`dist/sample.html`을 열면 문항 형식별 예시를 풀어 볼 수 있습니다.

## 직접 만들기

`exams/<이름>/questions.json`만 있으면 됩니다.

```json
[{ "n": 1, "q": "연결을 먼저 맺는 전송 계층 프로토콜은?", "opts": { "1": "UDP", "2": "TCP" }, "ans": ["2"] }]
```

```
python build/validate.py <이름>
python build/build.py <이름>
```

해설, 개념 장, 화면 용어를 더하는 방법은 [docs/FORMAT.md](docs/FORMAT.md)에 있습니다.

## 자료를 공개하지 마세요

이 저장소에는 직접 만든 샘플 10문항만 있고 실제 시험 문항은 없습니다. `exams/`에 만든 팩과 `source/`의 원본은 git에 올라가지 않게 막아 두었습니다.
시험 문항과 교재에는 저작권이나 응시 규정이 걸려 있을 수 있으니 본인 공부에만 쓰고, 배포할 때는 비밀번호를 거세요.
