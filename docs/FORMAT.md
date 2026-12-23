# 시험 팩 형식

시험 하나는 `exams/<id>/` 폴더 하나입니다. **`questions.json`만 있으면 빌드됩니다.** 나머지는 채운 만큼 화면이 늘어납니다.

| 파일 | 없으면 |
|---|---|
| `questions.json` | 빌드할 수 없음(필수) |
| `exam.json` | 폴더 이름을 제목으로 쓰고 나머지는 기본값 |
| `taxonomy.json` | 모든 문항을 "전체 문항" 하나로 묶음 |
| `annotations/*.json` | 해설 없이 정답만 보여 줌 |
| `topics/<개념 id>.html` | 개념 장에 "준비 중"이라고 나옴 |
| `cues/*.json` | 패턴 암기 노트 메뉴가 사라짐 |
| `cue_keywords.json` | 보기 표현별 정답률이 빠짐 |

파일은 모두 UTF-8입니다. `annotations/`와 `cues/`는 파일을 몇 개로 나눠도 이름순으로 합칩니다.

## questions.json

```json
[
  { "n": 1, "q": "지문", "opts": { "A": "보기", "B": "보기" }, "ans": ["B"] },
  { "n": 2, "q": "빈칸에 들어갈 말을 쓰시오.", "type": "short", "accept": ["정답", "이것도 정답"] }
]
```

| 필드 | 설명 |
|---|---|
| `n` | 문항 번호. 겹치지 않는 1 이상의 정수. 시험 기록이 이 번호로 저장되니 나중에 바꾸지 마세요 |
| `q` | 지문 |
| `type` | `choice`(기본) 또는 `short`(단답형) |
| `opts` | 보기. 기호는 한 글자이고 10개까지. `A B C D`, `1 2 3 4`, `O X`, `ㄱ ㄴ ㄷ` 모두 됩니다 |
| `ans` | 정답 기호 배열. 두 개 이상이면 복수 정답 문항이 됩니다 |
| `accept` | 단답형에서 인정할 답. 띄어쓰기, 대소문자, 문장 부호는 무시하고 비교합니다 |
| `passage` | 지문에 딸린 긴 글. 줄바꿈을 그대로 보여 줍니다 |
| `code` | 코드나 SQL. 고정폭 글꼴로 보여 줍니다 |
| `image`, `imageAlt` | 그림 파일(팩 폴더 기준 경로)과 설명 |
| `optImages` | 보기가 그림일 때 `{ "A": "images/a.png" }` |
| `exp` | 원본에 있던 해설 |
| `note` | 원본을 고친 내용 같은 안내 |
| `topic` | 개념 id. 해설 파일 없이 분류만 할 때 씁니다 |

단답형은 자동 채점이 틀릴 수 있어서, 오답일 때 "맞은 걸로 처리" 단추가 나옵니다.

## exam.json

모두 생략할 수 있습니다.

| 필드 | 기본값 | 설명 |
|---|---|---|
| `id` | 폴더 이름 | 결과 파일 이름 |
| `title`, `shortTitle` | id | 사이트 제목, 홈 화면 아이콘 이름 |
| `code`, `subtitle` | id | 시험 코드, 제목 위 작은 글 |
| `description`, `intro` | 자동 | 사이트 설명, 첫 화면 소개 |
| `counts` | `[10, 20, 40, 0]` | 모의시험 문항 수 선택지. 0은 범위 전체 |
| `passPercent` | `0` | 합격 기준(%). 0이면 표시하지 않음 |
| `numberPrefix`, `numberPad` | `"Q"`, `3` | 문항 번호 모양(`Q001`) |
| `searchHint` | "번호 또는 키워드" | 검색칸 안내 |
| `labels.domain`, `labels.tag` | "도메인", "태그" | 화면 용어. 예: "과목", "서비스" |
| `features.cues`, `features.guide` | `true` | 패턴 암기 노트, 첫 화면의 읽는 순서 |
| `cueTips` | `[]` | 암기 노트에 직접 넣을 요령(HTML) |
| `storagePrefix` | `study-<id>` | 브라우저 저장소 이름. 쓰기 시작한 뒤 바꾸면 기존 기록이 보이지 않습니다 |

## taxonomy.json

```json
{
  "domains": [{ "id": "d1", "title": "1과목", "weight": 40, "color": "#2f6fae" }],
  "topics": [{ "id": "sql-join", "domain": "d1", "title": "조인", "scope": "다루는 범위 메모" }]
}
```

개수 제한은 없습니다. `weight`(출제 비중 %)와 `color`는 생략할 수 있고, 비중이 하나도 없으면 비중 그래프가 빠집니다.

## annotations/*.json

```json
[{ "n": 1, "topic": "sql-join", "topic2": null, "services": ["JOIN"],
   "title": "한쪽을 모두 남기려면 OUTER JOIN", "signal": "모든 회원 · 주문이 없어도",
   "why": "정답이 되는 원리", "traps": { "A": "A가 틀린 이유" },
   "concept": "기억할 한 줄", "doubt": "정답이 의심스러울 때만" }]
```

`topic` 말고는 모두 생략할 수 있습니다. `services`는 태그이고, `topic2`는 함께 관련된 개념입니다.

## cues/*.json

```json
[{ "topic": "sql-join", "cue": ["모든 회원"], "answer": "OUTER JOIN", "trap": "INNER JOIN", "hook": "외우는 말", "qs": [1] }]
```

`cue`는 `qs` 문항의 지문에, `answer`는 정답 보기에 실제로 있는 표현이어야 합니다. 검증기가 확인합니다.

## cue_keywords.json

```json
{ "keywords": [{ "label": "Lambda", "any": ["Lambda", "람다"] }] }
```

보기에 이 표현이 있을 때 정답이었던 비율을 계산합니다. 해당 보기가 6개 미만이면 표시하지 않습니다.

## 다른 자료를 옮기는 예

| 시험 형태 | 이렇게 |
|---|---|
| 5지선다, 여러 과목 | `opts`에 `1`~`5`, 과목을 `domains`로, `labels.domain`을 "과목"으로 |
| O/X 문제 | `opts`에 `O`, `X` |
| 실기 단답형, 용어 쓰기 | `type: "short"` |
| 코드 결과 쓰기 | `code`와 `type: "short"` |
| 한 지문에 여러 문항 | 문항마다 같은 `passage` |

과목별 과락 계산, 부분 점수, 서술형 채점, 음성 문항은 지원하지 않습니다.
