"""Check an exam pack before building it. Exit code 1 if anything must be fixed.

Usage: python build/validate.py <exam-id>
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack as P  # noqa: E402


def norm(s):
    return "".join(str(s).lower().split())


def main(arg):
    folder = P.exam_dir(arg)
    raw = P.read_json(os.path.join(folder, "questions.json"))
    errors, warns = [], []
    if not isinstance(raw, list) or not raw:
        sys.exit("questions.json은 문항 객체의 배열이어야 합니다.")
    seen = set()
    for i, q in enumerate(raw):
        n = q.get("n")
        if type(n) is not int or n < 1 or n > 999999:
            errors.append(f"{i + 1}번째 항목: n은 1 이상의 정수여야 합니다({n!r})")
            continue
        if n in seen:
            errors.append(f"{n}번: 번호가 겹칩니다")
        seen.add(n)
        if not str(q.get("q") or "").strip():
            errors.append(f"{n}번: 지문(q)이 비었습니다")
        kind = q.get("type", "choice")
        if kind == "short":
            if not (q.get("accept") or q.get("ans")):
                errors.append(f"{n}번: 단답형은 accept에 인정할 답이 하나 이상 있어야 합니다")
            continue
        if kind != "choice":
            errors.append(f"{n}번: type은 choice 또는 short입니다({kind})")
            continue
        opts, ans = {**(q.get("optImages") or {}), **(q.get("opts") or {})}, q.get("ans")
        if not isinstance(ans, list):
            errors.append(f'{n}번: ans는 ["A"]처럼 배열이어야 합니다')
            continue
        if any(len(k) != 1 for k in opts):
            errors.append(f"{n}번: 보기 기호는 한 글자여야 합니다({', '.join(opts)})")
        if len(opts) > 10:
            errors.append(f"{n}번: 보기는 10개까지입니다")
        if len(opts) < 2 or not ans:
            warns.append(f"{n}번: 보기나 정답이 없어 모의시험에서 빠집니다")
        elif any(a not in opts for a in ans):
            errors.append(f"{n}번: 정답 {ans}이(가) 보기에 없습니다")
    if errors:
        return report(raw, errors, warns)

    p = P.load(arg)
    Q = {q["n"]: q for q in p["questions"]}
    warns += p["problems"]
    dids, tids = [d["id"] for d in p["domains"]], [t["id"] for t in p["topics"]]
    for ids, what in ((dids, "도메인"), (tids, "개념")):
        errors += [f"taxonomy.json: {what} id가 겹칩니다: {x}" for x in sorted({x for x in ids if ids.count(x) > 1})]
        errors += [f"taxonomy.json: {what} id는 영문·숫자·_·-만 씁니다: {x}" for x in ids if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", x)]
    errors += [f"taxonomy.json: {t['id']}의 domain이 없습니다: {t.get('domain')}" for t in p["topics"] if t.get("domain") not in dids]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", p["config"]["id"]):
        errors.append("exam.json: id는 영문·숫자·_·-만 씁니다")
    counts = p["config"]["counts"]
    if not all(type(c) is int and c >= 0 for c in counts):
        errors.append("exam.json: counts는 0 이상의 정수 배열입니다(0 = 범위 전체)")
    for a in P.read_many(folder, "annotations"):
        if a["n"] not in Q:
            errors.append(f"annotations: 없는 문항 번호 {a['n']}")
            continue
        q = Q[a["n"]]
        bad = [k for k in a.get("traps", {}) if k not in q["opts"] or k in q["ans"]]
        if bad and q["opts"]:
            warns.append(f"{a['n']}번: traps는 오답 보기에만 씁니다({', '.join(bad)})")
    for i, r in enumerate(P.read_many(folder, "cues")):
        tag = f"패턴 규칙 {i + 1} [{r.get('answer', '?')}]"
        qs = r.get("qs") or []
        if r.get("topic") not in tids:
            errors.append(f"{tag}: 없는 개념 {r.get('topic')}")
        if not qs or any(n not in Q for n in qs) or not r.get("cue") or not r.get("answer"):
            errors.append(f"{tag}: qs, cue, answer를 확인하세요")
            continue
        errors += [f"{tag}: 지문에 없는 단서 '{c}'" for c in r["cue"] if not any(norm(c) in norm(Q[n]["q"]) for n in qs)]
        # questions whose options could not be written as text cannot be checked
        have = [Q[n] for n in qs if len(Q[n]["opts"]) > 1 or Q[n].get("accept")]
        if have and not any(norm(r["answer"]) in norm(q["opts"].get(k, k)) for q in have for k in q["ans"]):
            errors.append(f"{tag}: 정답 보기에 없는 표현")
    for f in os.listdir(os.path.join(folder, "topics")) if os.path.isdir(os.path.join(folder, "topics")) else []:
        if f.endswith(".html") and f[:-5] not in tids:
            warns.append(f"topics/{f}: 같은 id의 개념이 taxonomy.json에 없어 쓰이지 않습니다")
    return report(raw, errors, warns)


def report(raw, errors, warns):
    print(f"문항 {len(raw)}개 · 오류 {len(errors)}건 · 경고 {len(warns)}건")
    for e in errors:
        print("오류:", e)
    for w in warns[:40]:
        print("경고:", w)
    if len(warns) > 40:
        print(f"경고 {len(warns) - 40}건 더 있음")
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
