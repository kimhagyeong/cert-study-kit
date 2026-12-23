"""Load one exam pack (exams/<id>/) and fill in everything that is optional.

Only questions.json is required. Format reference: docs/FORMAT.md
"""
import base64
import glob
import json
import mimetypes
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXAMS = os.path.join(ROOT, "exams")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

LABELS = {"domain": "도메인", "tag": "태그"}
FEATURES = {"cues": True, "guide": True}


def exam_dir(arg):
    """Accept an exam id or a path to a pack folder."""
    path = arg if os.path.isdir(arg) else os.path.join(EXAMS, arg)
    if not os.path.isfile(os.path.join(path, "questions.json")):
        have = sorted(d for d in os.listdir(EXAMS) if os.path.isfile(os.path.join(EXAMS, d, "questions.json")))
        sys.exit(f"'{arg}' 시험 팩이 없습니다(questions.json 필요). 있는 팩: {', '.join(have) or '없음'}")
    return os.path.abspath(path)


def read_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8-sig") as f:
        try:
            return json.load(f)
        except json.JSONDecodeError as e:
            sys.exit(f"{path}: JSON 문법 오류 {e.lineno}행 {e.colno}열: {e.msg}")


def read_many(pack, folder):
    rows = []
    for p in sorted(glob.glob(os.path.join(pack, folder, "*.json"))):
        rows.extend(read_json(p))
    return rows


def data_uri(pack, name):
    """Inline a picture from the pack so the result stays a single file."""
    if name.startswith("data:"):
        return name
    base = os.path.realpath(pack)
    path = os.path.realpath(os.path.join(base, name))
    if not path.startswith(base + os.sep) or not os.path.isfile(path):
        raise FileNotFoundError(name)
    kind = mimetypes.guess_type(path)[0] or "application/octet-stream"
    with open(path, "rb") as f:
        return f"data:{kind};base64," + base64.b64encode(f.read()).decode("ascii")


def config(pack, raw, total, ntopics):
    c = dict(raw)
    c["id"] = c.get("id") or os.path.basename(pack)
    c["title"] = c.get("title") or c["id"]
    c.setdefault("shortTitle", c["title"])
    c.setdefault("code", c["id"])
    c.setdefault("subtitle", c["code"])
    c.setdefault("description", f"{c['title']} 개념 정리와 모의시험")
    c.setdefault("intro", f"{total}문항을 {ntopics}개 개념으로 묶었습니다. 개념을 먼저 읽고, 문항 해설과 모의시험으로 확인하세요.")
    c.setdefault("numberPrefix", "Q")
    c.setdefault("numberPad", max(3, len(str(total))))
    c["counts"] = c.get("counts") or [10, 20, 40, 0]
    c.setdefault("passPercent", 0)
    c.setdefault("searchHint", "번호 또는 키워드")
    c.setdefault("storagePrefix", "study-" + c["id"])
    c.setdefault("cueTips", [])
    c["labels"] = {**LABELS, **c.get("labels", {})}
    c["features"] = {**FEATURES, **c.get("features", {})}
    return c


def load(arg):
    """Return {dir, config, domains, topics, questions, cues, keywords, problems}."""
    pack = exam_dir(arg)
    problems = []
    questions = read_json(os.path.join(pack, "questions.json"))
    tax = read_json(os.path.join(pack, "taxonomy.json"), {}) or {}
    domains, topics = tax.get("domains") or [], tax.get("topics") or []

    ann = {a["n"]: a for a in read_many(pack, "annotations")}
    known = {t["id"] for t in topics}
    stray = False
    for q in questions:
        a = {**ann.get(q["n"], {}), **q.pop("a", {})}
        a.pop("n", None)
        if q.get("topic"):
            a["topic"] = q.pop("topic")
        if a.get("topic") not in known:
            if topics:
                problems.append(f"{q['n']}번: 분류가 없거나 taxonomy.json에 없는 개념입니다({a.get('topic')}). '미분류'로 넣습니다.")
            a["topic"] = "etc"
            stray = True
        if a.get("topic2") not in known:
            a["topic2"] = None
        q["a"] = a
        q["opts"] = q.get("opts") or {}
        q.setdefault("exp", "")
        if q.get("type") == "short":
            q["accept"] = [str(x) for x in (q.get("accept") or q.get("ans") or [])]
            q["ans"] = q["accept"][:1]
        try:
            if q.get("image"):
                q["image"] = data_uri(pack, q["image"])
            if q.get("optImages"):
                q["optImages"] = {k: data_uri(pack, v) for k, v in q["optImages"].items()}
                for k in q["optImages"]:
                    q["opts"].setdefault(k, "")
                q["opts"] = {k: q["opts"][k] for k in sorted(q["opts"])}
        except FileNotFoundError as e:
            problems.append(f"{q['n']}번: 그림 파일이 없습니다: {e}")
    if stray:
        if not any(d["id"] == "etc" for d in domains):
            domains = domains + [{"id": "etc", "title": "미분류" if topics else "전체 문항"}]
        topics = topics + [{"id": "etc", "domain": "etc", "title": "미분류" if topics else "전체 문항"}]
    for i, d in enumerate(domains):
        d.setdefault("no", i + 1)
        d.setdefault("weight", 0)

    cfg = config(pack, read_json(os.path.join(pack, "exam.json"), {}), len(questions), len(topics))
    return {"dir": pack, "config": cfg, "domains": domains, "topics": topics, "questions": questions,
            "cues": read_many(pack, "cues") if cfg["features"]["cues"] else [],
            "keywords": (read_json(os.path.join(pack, "cue_keywords.json"), {}) or {}).get("keywords", []),
            "problems": problems}
