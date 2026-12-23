---
name: deploy-exam
description: 시험 팩을 사용자 본인의 Cloudflare 계정에 비밀번호를 걸어 올리고 휴대폰과 PC의 기록을 맞춘다. "배포해 줘", "휴대폰에서 보고 싶어", "비밀번호 바꿔 줘", "사이트 내려 줘"라고 할 때 사용한다.
---

# 내 Cloudflare에 올리기

무료 플랜으로 충분하다. 사용자 계정의 다른 프로젝트와 DB는 건드리지 않는다. 아래에서 `<id>`는 시험 팩, `<이름>`은 Pages 프로젝트 이름이다.

## 처음 올릴 때
1. **한 번에 묻는다**: 프로젝트 이름(기본 `<id>-notes`, 영문 소문자, 숫자, `-`만), 사이트 비밀번호(정하지 않으면 영문과 숫자 16자를 만들어 준다), 기기끼리 기록을 맞출지(기본: 맞춤).
2. **준비 확인**: `node --version`이 22.19 이상인지 본다. 없으면 설치 방법을 알려 주고 기다린다. `python build/validate.py <id>`도 통과해야 한다.
3. **로그인**: 브라우저 로그인이 필요하다. 사용자에게 `! npx --yes wrangler@4 login`을 직접 입력해 달라고 하고, 끝나면 `npx --yes wrangler@4 whoami`로 확인한다.
4. **프로젝트 만들기**: `npx --yes wrangler@4 pages project list`로 이름이 겹치지 않는지 본 뒤 `npx --yes wrangler@4 pages project create <이름> --production-branch main`. 출력에 나온 `*.pages.dev` 주소를 쓴다. 이름 뒤에 글자가 붙을 수 있다.
5. **기록 DB**(맞추기로 했을 때): `npx --yes wrangler@4 d1 create <이름>`. 출력에서 `database_id`를 얻는다. 설정 파일에 추가할지 물으면 추가하지 않는다.
6. **설정 저장**: `exams/<id>/deploy.local.json`에 `{"project": "<이름>", "database_id": "<id>"}`를 쓴다. 기록을 맞추지 않으면 `database_id`를 뺀다. git에 올라가지 않는 파일이다.
7. **조립**: `python build/site.py <id>`. `cloudflare/wrangler.toml`이 만들어진다.
8. **표 만들기**(DB가 있을 때): `cloudflare/`에서 `npx --yes wrangler@4 d1 execute <이름> --remote --file schema.sql`
9. **비밀번호**: 배포보다 먼저 넣는다. 표준 입력으로 넘긴다.
   `printf '%s' '<비밀번호>' | npx --yes wrangler@4 pages secret put SITE_PASSWORD --project-name <이름>`
   PowerShell 파이프는 줄바꿈을 붙일 수 있으니 Windows에서는 Git Bash를 쓴다.
10. **배포**: `python build/site.py <id> --deploy`
11. **확인**(Git Bash에서는 `MSYS_NO_PATHCONV=1`을 붙인다. 쿠키 파일은 끝나면 지운다):
    - 쿠키 없이 `GET /` → 401
    - 쿠키 없이 `POST /api/sync` → 401
    - `POST /login`, 본문 `pw=<비밀번호>&next=/` → 303, 쿠키 저장
    - 쿠키로 `GET /` → 200
    - DB가 있으면 쿠키로 `POST /api/sync`, JSON 본문 `{"since":0,"changes":[]}` → 200
    - 하나라도 다르면 고친 뒤 다시 확인한다. 특히 첫 번째가 200이면 공개된 상태이므로 바로 알린다.
12. **알려 준다**: 주소, 비밀번호, 홈 화면에 추가하는 법(아이폰 사파리: 공유 → 홈 화면에 추가, 안드로이드 크롬: 메뉴 → 홈 화면에 추가).

## 그다음
- **고친 뒤 올리기**: `python build/site.py <id> --deploy`
- **비밀번호 바꾸기**: 9번을 다시 하고 배포한다. 모든 기기가 로그아웃된다.
- **시험을 여러 개 올리기**: 팩마다 프로젝트와 DB를 따로 만든다. `cloudflare/wrangler.toml`은 마지막에 조립한 팩의 것이므로, wrangler 명령 전에 그 팩을 다시 조립한다.
- **사이트 내리기**: 지우면 기록도 사라진다. 모의시험 화면의 ‘기록을 파일로 저장’을 먼저 권하고, 지울 프로젝트와 DB 이름을 보여 주고 확인받은 뒤 `pages project delete <이름>`, `d1 delete <이름>`을 실행한다.
