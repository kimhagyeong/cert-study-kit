"""Bundle one exam pack into a single offline HTML file.

Usage:  python build/build.py <exam-id>      e.g. python build/build.py sample
Output: dist/<exam-id>.html
"""
import html as H
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack as P  # noqa: E402


def norm(s):
    return "".join(str(s).lower().split())


def cue_stats(p):
    questions, rules = p["questions"], p["cues"]
    order = {t["id"]: i for i, t in enumerate(p["topics"])}
    Q = {q["n"]: q for q in questions}
    for r in rules:
        r["qs"] = sorted({n for n in r["qs"] if n in Q})
        if any(Q[n]["a"].get("doubt") for n in r["qs"]):
            r["doubt"] = True
        # the answer phrase also appears in a wrong option -> the keyword alone does not pick the answer
        key = norm(r["answer"])
        if any(key in norm(v) for n in r["qs"] for k, v in Q[n]["opts"].items() if k not in Q[n]["ans"]):
            r["shared"] = True
    rules[:] = [r for r in rules if r["qs"] and r["topic"] in order]
    rules.sort(key=lambda r: (order[r["topic"]], -len(r["qs"]), r["qs"][0]))

    opts = [(q, k, v) for q in questions for k, v in q["opts"].items()]
    base = sum(k in q["ans"] for q, k, _ in opts) / len(opts) if opts else 0
    rows = []
    for kw in p["keywords"]:
        hit = [(q, k) for q, k, v in opts if any(s.lower() in v.lower() for s in kw["any"])]
        if len(hit) >= 6:  # too few samples say nothing
            rows.append({"label": kw["label"], "n": len(hit), "right": sum(k in q["ans"] for q, k in hit)})
    rows.sort(key=lambda r: -r["right"] / r["n"])
    single = [q for q in questions if len(q["ans"]) == 1 and len(q["opts"]) >= 3]
    tags = {}
    for q in questions:
        for s in q["a"].get("services", []):
            tags[s] = tags.get(s, 0) + 1
    return {"options": len(opts), "base": round(base, 4), "keywords": rows,
            "longest": {"right": sum(max(q["opts"], key=lambda k: len(q["opts"][k])) in q["ans"] for q in single), "n": len(single)},
            "services": [{"name": s, "n": c} for s, c in sorted(tags.items(), key=lambda x: -x[1])[:14]]}


def read_template(name):
    with open(os.path.join(P.ROOT, "template", name), encoding="utf-8") as f:
        return f.read()


def build(arg):
    p = P.load(arg)
    cfg, questions = p["config"], p["questions"]
    stats = cue_stats(p)
    chapters = []
    for t in p["topics"]:
        path = os.path.join(p["dir"], "topics", t["id"] + ".html")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                chapters.append(f'<template id="tpl-{t["id"]}">\n{f.read()}\n</template>')

    data = {"config": cfg, "domains": p["domains"], "topics": p["topics"], "questions": questions,
            "cues": p["cues"], "cueStats": stats}
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/").replace("<!--", "<\\u0021--")

    shell = read_template("shell.html")
    if p["cues"]:
        shell = shell.replace("<!--CUES-->", "").replace("<!--/CUES-->", "")
    else:
        shell = re.sub(r"<!--CUES-->.*?<!--/CUES-->", "", shell, flags=re.S)
    parts = {"{{TITLE}}": H.escape(cfg["title"]), "{{CODE}}": H.escape(cfg["code"]), "{{COUNT}}": str(len(questions)),
             "{{DESCRIPTION}}": H.escape(cfg["description"]), "/*__STYLE__*/": read_template("style.css"),
             "<!--__TEMPLATES__-->": "\n".join(chapters), "/*__DATA__*/": blob, "/*__APP__*/": read_template("app.js")}
    # one pass, so text inside the exam data can never be mistaken for a placeholder
    page = re.sub("|".join(map(re.escape, parts)), lambda m: parts[m.group(0)], shell)

    out = os.path.join(P.ROOT, "dist", cfg["id"] + ".html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(page)
    explained = sum(1 for q in questions if q["a"].get("why"))
    print(f"만듦: {out} ({len(page.encode('utf-8')) / 1024:.0f} KB)")
    print(f"문항 {len(questions)}개 · 해설 {explained}개 · 개념 장 {len(chapters)}/{len(p['topics'])} · 패턴 규칙 {len(p['cues'])}개")
    for x in p["problems"][:20]:
        print("!", x)
    if len(p["problems"]) > 20:
        print(f"! ... {len(p['problems']) - 20}건 더 있음 (python build/validate.py {arg})")
    return out, cfg, p["dir"]


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    build(sys.argv[1])
