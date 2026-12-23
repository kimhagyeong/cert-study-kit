"""Assemble the Cloudflare Pages site for one exam, and optionally upload it.

    python build/site.py <exam-id>            # build, then assemble cloudflare/public
    python build/site.py <exam-id> --deploy   # ...and upload with wrangler (log in once first)

Account settings live in exams/<id>/deploy.local.json (never committed):
    {"project": "my-exam-notes", "database_id": "..."}
Leave database_id out to run without record sync; records then stay in each browser.
"""
import html as H
import json
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402
import pack as P  # noqa: E402

CF = os.path.join(P.ROOT, "cloudflare")
PUBLIC = os.path.join(CF, "public")

HEAD = """<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="%(short)s">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#f2f5f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1518" media="(prefers-color-scheme: dark)">
%(sync)s<script>if ("serviceWorker" in navigator && location.protocol === "https:") addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });</script>
"""


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def wrangler_toml(project, db):
    text = f'# build/site.py가 만든 파일입니다. 고치려면 exams/<id>/deploy.local.json을 바꾸세요.\nname = "{project}"\npages_build_output_dir = "public"\ncompatibility_date = "2025-09-01"\n'
    if db:
        text += f'\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "{project}"\ndatabase_id = "{db}"\n'
    return text


def assemble(arg):
    out, cfg, folder = B.build(arg)
    dep = P.read_json(os.path.join(folder, "deploy.local.json"), {}) or {}
    project, db = dep.get("project", ""), dep.get("database_id", "")
    if project and not re.fullmatch(r"[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?", project):
        sys.exit("deploy.local.json: project는 영문 소문자, 숫자, -만 씁니다")
    if db and not re.fullmatch(r"[0-9a-f-]{36}", db):
        sys.exit("deploy.local.json: database_id 형식이 맞지 않습니다")

    with open(out, encoding="utf-8") as f:
        page = f.read()
    sync = '<script>window.STUDY_SYNC = "/api/sync";</script>\n' if db else ""
    page = page.replace("</head>", HEAD % {"short": H.escape(cfg["shortTitle"]), "sync": sync} + "</head>", 1)

    if os.path.isdir(PUBLIC):
        shutil.rmtree(PUBLIC)
    shutil.copytree(os.path.join(CF, "static"), PUBLIC)
    write(os.path.join(PUBLIC, "index.html"), page)
    write(os.path.join(PUBLIC, "manifest.webmanifest"), json.dumps({
        "name": cfg["title"], "short_name": cfg["shortTitle"], "description": cfg["description"], "lang": "ko",
        "start_url": "/", "scope": "/", "display": "standalone", "background_color": "#f2f5f4", "theme_color": "#0c6878",
        "icons": [{"src": f"/icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png", "purpose": u}
                  for n, u in ((192, "any"), (512, "any"), (512, "maskable"))]}, ensure_ascii=False, indent=2))
    write(os.path.join(CF, "site.generated.js"), "export const TITLE = " + json.dumps(H.escape(cfg["title"]), ensure_ascii=False) + ";\n")
    write(os.path.join(CF, "wrangler.toml"), wrangler_toml(project or "local-preview", db))
    print(f"조립함: {PUBLIC} · 기록 동기화 {'켬' if db else '끔'}")
    return project


def deploy(project):
    if not project:
        sys.exit('배포하려면 exams/<id>/deploy.local.json에 {"project": "..."}가 필요합니다. .claude/skills/deploy-exam/SKILL.md 참고')
    npx = "npx.cmd" if os.name == "nt" else "npx"
    cmd = [npx, "--yes", "wrangler@4", "pages", "deploy", "--branch", "main", "--commit-dirty=true"]
    print("실행:", " ".join(cmd), flush=True)
    sys.exit(subprocess.call(cmd, cwd=CF))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--deploy"]
    if len(args) != 1:
        sys.exit(__doc__)
    name = assemble(args[0])
    if "--deploy" in sys.argv[1:]:
        deploy(name)
