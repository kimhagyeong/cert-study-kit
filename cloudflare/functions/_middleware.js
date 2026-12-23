// Password gate for the whole site.
// The password lives in the Pages secret SITE_PASSWORD (never in this repo).
// A correct password sets a year-long HttpOnly cookie holding a hash of the password,
// so changing the secret and redeploying logs every device out.

import { TITLE } from "../site.generated.js"; // written by build/site.py from exam.json

const COOKIE = "study_auth";
const MAX_AGE = 60 * 60 * 24 * 365;
// Files a browser may fetch without cookies (home-screen manifest and icons). They reveal nothing.
const PUBLIC = new Set(["/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/robots.txt"]);

async function token(pw) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("study-v1:" + pw));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Where to go after logging in: only a plain path on this site.
function safePath(p) {
  p = typeof p === "string" ? p : "";
  return /^\/(?!\/)[\w.\/-]*$/.test(p) && p !== "/login" ? p : "/";
}

function cookie(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
  return m ? m[1] : "";
}

function loginPage(wrong, next) {
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#f2f5f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1518" media="(prefers-color-scheme: dark)">
<title>${TITLE}</title>
<style>
:root { --paper:#f2f5f4; --surface:#fff; --ink:#15242a; --muted:#5d6f74; --line:#d3dcdb; --accent:#0c6878; --accent-ink:#fff; --bad:#b23a3a; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root { --paper:#0f1518; --surface:#161f23; --ink:#e1e9ea; --muted:#92a4a8; --line:#2a373b; --accent:#5cc1d1; --accent-ink:#0b1a1e; --bad:#f08a83; color-scheme: dark; } }
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.55 "IBM Plex Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif;
  display: grid; place-items: center; padding: 24px max(16px, env(safe-area-inset-right, 0px)) 24px max(16px, env(safe-area-inset-left, 0px)); }
form { width: 100%; max-width: 22rem; display: flex; flex-direction: column; gap: 14px; padding: 28px 24px; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; }
h1 { margin: 0; font-size: 1.45rem; letter-spacing: -0.01em; }
p { margin: 0; color: var(--muted); font-size: 0.92rem; }
label { font-size: 0.85rem; font-weight: 600; }
input { font: inherit; padding: 12px 14px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper); color: var(--ink); width: 100%; }
input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
button { font: inherit; font-weight: 600; padding: 12px; border: 0; border-radius: 6px; background: var(--accent); color: var(--accent-ink); cursor: pointer; }
.err { color: var(--bad); font-weight: 600; }
</style></head>
<body><form method="post" action="/login">
<input type="hidden" name="next" value="${next || "/"}">
<h1>${TITLE}</h1>
<p>개인 학습용 사이트입니다. 비밀번호를 한 번 입력하면 이 브라우저에서는 1년 동안 다시 묻지 않습니다.</p>
<label for="pw">비밀번호</label>
<input id="pw" name="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required autofocus>
${wrong ? '<p class="err" role="alert">비밀번호가 맞지 않습니다. 다시 입력하세요.</p>' : ""}
<button type="submit">열기</button>
</form></body></html>`;
  return new Response(html, {
    status: 401,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Login": "1" },
  });
}

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  if (PUBLIC.has(url.pathname)) return next();

  const pw = env.SITE_PASSWORD;
  if (!pw) return new Response("SITE_PASSWORD secret is not set for this Pages project.", { status: 503, headers: { "Cache-Control": "no-store" } });
  const want = await token(pw);
  const authed = same(cookie(request, COOKIE), want);

  if (url.pathname === "/login") {
    if (request.method === "POST") {
      const form = await request.formData().catch(() => null);
      const given = form ? String(form.get("pw") || "") : "";
      const back = safePath(form && form.get("next"));
      if (same(await token(given), want)) {
        const secure = url.protocol === "https:" ? "; Secure" : ""; // plain http only in local `wrangler pages dev`
        return new Response(null, {
          status: 303,
          headers: { Location: back, "Cache-Control": "no-store", "Set-Cookie": `${COOKIE}=${want}; Max-Age=${MAX_AGE}; Path=/; HttpOnly${secure}; SameSite=Lax` },
        });
      }
      await new Promise((r) => setTimeout(r, 700)); // slow down guessing
      return loginPage(true, back);
    }
    return authed ? Response.redirect(new URL("/", url), 303) : loginPage(false, "/");
  }

  return authed ? next() : loginPage(false, safePath(url.pathname));
}
