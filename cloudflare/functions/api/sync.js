// POST /api/sync — one round trip of record sync between a device and D1.
// Request:  { since: <cursor>, changes: [{ k, v, t }] }   v = record (null = deleted), t = edit time (ms)
// Response: { docs: [{ k, v, t, seq }], cursor, more, reset }
// The newest t wins per key. seq is a server-side change counter, so cursors never depend on device clocks.
// The password gate in ../_middleware.js runs before this.

const KEY = /^(run|exam:[\w.-]{1,64}|bm:\d{1,6}|check:[\w-]{1,64})$/;
const MAX_CHANGES = 400;
const MAX_VALUE = 200000; // bytes of JSON per record
const PAGE = 1000;

const UPSERT = `
INSERT INTO docs (k, v, t, seq)
SELECT json_extract(j.value, '$.k'), json_extract(j.value, '$.v'), json_extract(j.value, '$.t'),
       (SELECT COALESCE(MAX(seq), 0) FROM docs) + j.key + 1
FROM json_each(?1) AS j WHERE true
ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t, seq = excluded.seq WHERE excluded.t > docs.t`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "D1 binding DB is missing" }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "body must be JSON" }, 400); }

  const rows = [];
  const seen = new Set();
  for (const c of Array.isArray(body.changes) ? body.changes.slice(0, MAX_CHANGES) : []) {
    if (!c || typeof c.k !== "string" || !KEY.test(c.k) || seen.has(c.k)) continue;
    const t = Math.floor(Number(c.t));
    if (!Number.isFinite(t) || t <= 0) continue;
    const v = c.v == null ? null : JSON.stringify(c.v);
    if (v && v.length > MAX_VALUE) continue;
    seen.add(c.k);
    rows.push({ k: c.k, v, t });
  }

  const db = env.DB;
  const top = (await db.prepare("SELECT COALESCE(MAX(seq), 0) AS m FROM docs").first()).m;
  let since = Math.max(0, Math.floor(Number(body.since) || 0));
  // The cursor is ahead of the server (database was recreated): start this device over.
  const reset = since > top;
  if (reset) since = 0;

  if (rows.length) await db.prepare(UPSERT).bind(JSON.stringify(rows)).run();

  const changed = await db.prepare("SELECT k, v, t, seq FROM docs WHERE seq > ?1 ORDER BY seq LIMIT ?2").bind(since, PAGE).all();
  const docs = changed.results;
  const more = docs.length === PAGE;
  const cursor = docs.length ? docs[docs.length - 1].seq : Math.max(since, top);

  // Pushed records the server kept a newer version of: send that version back even if the cursor is past it.
  if (rows.length) {
    const have = new Set(docs.map((d) => d.k));
    const back = await db.prepare("SELECT d.k, d.v, d.t, d.seq FROM docs d JOIN json_each(?1) j ON d.k = json_extract(j.value, '$.k') WHERE d.t <> json_extract(j.value, '$.t')")
      .bind(JSON.stringify(rows.map((r) => ({ k: r.k, t: r.t })))).all();
    for (const d of back.results) if (!have.has(d.k)) docs.push(d);
  }

  return json({ docs, cursor, more, reset });
}
