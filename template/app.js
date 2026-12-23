(function () {
  "use strict";
  var DATA = JSON.parse(document.getElementById("study-data").textContent);
  // CFG comes from exams/<id>/exam.json (defaults filled in by build/pack.py). See docs/FORMAT.md.
  var CFG = DATA.config, L = CFG.labels, SP = CFG.storagePrefix + ":", HAS = CFG.features;
  var D = {}, T = {}, Q = {};
  DATA.domains.forEach(function (d) { D[d.id] = d; d.topics = []; });
  DATA.topics.forEach(function (t, i) { T[t.id] = t; t.idx = i; t.qs = []; t.qs2 = []; D[t.domain].topics.push(t); });
  DATA.questions.forEach(function (q) {
    Q[q.n] = q;
    var a = q.a || {};
    if (a.topic && T[a.topic]) T[a.topic].qs.push(q);
    if (a.topic2 && T[a.topic2] && a.topic2 !== a.topic) T[a.topic2].qs2.push(q);
  });
  var maxQ = Math.max.apply(null, DATA.topics.map(function (t) { return t.qs.length; }));
  var CUES = DATA.cues || [];
  DATA.topics.forEach(function (t) { t.cues = []; });
  CUES.forEach(function (r) { if (T[r.topic]) T[r.topic].cues.push(r); });

  /* ---------- storage (per-viewer convenience only) ---------- */
  // On the hosted site, build/site.py sets window.STUDY_SYNC; records then sync through the server (see "sync" below).
  // Opened as a local file there is no server, and everything stays in this browser.
  var SYNC_URL = window.STUDY_SYNC || "", syncApplying = false;
  function synced(k) { return !!SYNC_URL && !syncApplying && (k === "exams" || k === "bm" || k === "exam-run" || k.indexOf("check:") === 0); }
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(SP + k)); } catch (e) { return null; } },
    set: function (k, v) {
      var s = synced(k), prev = s ? store.get(k) : null;
      try { localStorage.setItem(SP + k, JSON.stringify(v)); } catch (e) { return false; }
      if (s) syncNote(k, prev, v);
      return true;
    },
    del: function (k) {
      var s = synced(k), prev = s ? store.get(k) : null;
      try { localStorage.removeItem(SP + k); } catch (e) { /* storage unavailable */ }
      if (s) syncNote(k, prev, null);
    }
  };
  function checks(tid) { return store.get("check:" + tid) || {}; }
  function checkItems(tid) {
    var tpl = document.getElementById("tpl-" + tid);
    if (!tpl) return [];
    var ol = tpl.content.querySelector("[data-check]");
    return ol ? Array.prototype.map.call(ol.querySelectorAll("li"), function (li) { return li.innerHTML; }) : [];
  }
  function progress(tid) {
    var items = checkItems(tid), c = checks(tid), done = 0;
    items.forEach(function (_, i) { if (c[i]) done++; });
    return { done: done, total: items.length };
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function pad(n) { return CFG.numberPrefix + String(n).padStart(CFG.numberPad, "0"); }
  function dvar(did) { var d = D[did]; return "--dc: " + (d.color || "var(--d" + (DATA.domains.indexOf(d) % 10 + 1) + ")"); }
  var $main = document.getElementById("main");

  /* ---------- rail ---------- */
  function buildRail() {
    var h = "";
    DATA.domains.forEach(function (d) {
      h += '<div class="rail-dom" style="' + dvar(d.id) + '"><h4><i></i>' + d.no + ". " + esc(d.title) + "</h4>";
      d.topics.forEach(function (t) {
        h += '<a href="#/t/' + t.id + '" data-route="/t/' + t.id + '"><span>' + esc(t.title) + "</span><small>" + t.qs.length + "</small></a>";
      });
      h += "</div>";
    });
    document.getElementById("rail-topics").innerHTML = h;
  }
  function markRail(route) {
    document.querySelectorAll(".rail [data-route]").forEach(function (a) {
      var r = a.getAttribute("data-route");
      if (r === route || (r === "/q" && route.indexOf("/q") === 0)) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  /* ---------- question card ---------- */
  function qCard(q, opts) {
    opts = opts || {};
    var a = q.a || {}, t = T[a.topic];
    var h = '<article class="q" id="q-' + q.n + '">';
    h += '<div class="q-top"><a class="q-no" href="#/q/' + q.n + '" title="문항 색인에서 보기">' + pad(q.n) + '</a><div class="q-title">' + esc(a.title || q.q.slice(0, 60)) + "</div>" + bmBtn(q.n) + "</div>";
    if (a.signal) h += '<div class="q-sig"><span class="hl">' + esc(a.signal) + "</span></div>";
    if (a.why) h += '<p class="q-why">' + esc(a.why) + "</p>";
    if (a.concept) h += '<p class="q-concept">' + esc(a.concept) + "</p>";
    h += '<div class="q-foot">';
    h += '<span class="chip" title="정답">정답 ' + esc(ansTxt(q)) + "</span>";
    (a.services || []).forEach(function (s) { h += '<span class="chip">' + esc(s) + "</span>"; });
    if (opts.showTopic && t) h += '<a class="chip" style="' + dvar(t.domain) + ';color:var(--dc)" href="#/t/' + t.id + '">' + esc(t.title) + "</a>";
    h += "</div>";
    h += '<details data-n="' + q.n + '"' + (opts.open ? " open" : "") + '><summary>원문 문항 · 해설</summary><div class="q-body">' + (opts.open ? qBody(q) : "") + "</div></details>";
    h += "</article>";
    return h;
  }
  function isShort(q) { return q.type === "short"; }
  function ansTxt(q) { return isShort(q) ? q.accept.join(" / ") : q.ans.join(", "); }
  // Extra material around a stem: shared passage, code block, picture. Images are inlined as data URIs by the build.
  function qMedia(q) {
    var h = "";
    if (q.passage) h += '<div class="q-passage">' + esc(q.passage) + "</div>";
    if (q.code) h += '<pre class="q-code"><code>' + esc(q.code) + "</code></pre>";
    if (q.image) h += '<img class="q-img" src="' + esc(q.image) + '" alt="' + esc(q.imageAlt || "문항 그림") + '">';
    return h;
  }
  function optHtml(q, k) {
    var im = q.optImages && q.optImages[k];
    return esc(q.opts[k]) + (im ? '<img class="q-img" src="' + esc(im) + '" alt="보기 ' + esc(k) + '">' : "");
  }
  // Compare typed answers without caring about spaces, case or surrounding punctuation.
  function normAns(s) { return String(s).normalize("NFKC").toLowerCase().replace(/[\s.,;:'"“”‘’`]/g, ""); }
  function shortOk(q, v) { var x = normAns(v); return !!x && q.accept.some(function (a) { return normAns(a) === x; }); }
  function qBody(q, mine) {
    var a = q.a || {}, traps = a.traps || {};
    mine = mine || "";
    var h = '<p class="q-stem">' + esc(q.q) + "</p>" + qMedia(q);
    if (isShort(q)) h += '<p class="q-short"><b>정답</b> ' + esc(ansTxt(q)) + (mine ? " · 내 답 " + esc(mine) : "") + "</p>";
    if (q.note) h += '<p class="note">' + esc(q.note) + "</p>";
    var keys = Object.keys(q.opts || {});
    if (keys.length) {
      h += '<ul class="opts">';
      keys.forEach(function (k) {
        var right = q.ans.indexOf(k) >= 0, my = mine.indexOf(k) >= 0;
        h += '<li class="opt' + (right ? " right" : my ? " mine" : "") + '"><b>' + esc(k) + "</b><div>" + optHtml(q, k);
        if (right) h += '<span class="tick">✓ 정답' + (my ? " · 내 선택" : "") + "</span>";
        else {
          if (my) h += '<span class="mine-l">내 선택</span>';
          if (traps[k]) h += '<span class="trap">' + esc(traps[k]) + "</span>";
        }
        h += "</div></li>";
      });
      h += "</ul>";
    }
    if (a.doubt) h += '<p class="q-doubt"><b>검토 메모</b> · ' + esc(a.doubt) + "</p>";
    if (q.exp) h += '<p class="q-en">' + esc(q.exp) + "</p>";
    return h;
  }
  document.addEventListener("toggle", function (e) {
    var d = e.target;
    if (d.tagName === "DETAILS" && d.open && d.dataset.n) {
      var body = d.querySelector(".q-body");
      if (!body.innerHTML) body.innerHTML = qBody(Q[d.dataset.n], d.dataset.mine);
    }
  }, true);

  /* ---------- pattern rules ---------- */
  function cueRow(r, opts) {
    opts = opts || {};
    var h = '<div class="cue' + (r.qs.length > 1 ? " rep" : "") + '">';
    h += '<div class="cue-q"><span class="cue-lbl">문제에</span>' + r.cue.map(function (c) { return "<mark>" + esc(c) + "</mark>"; }).join('<span class="cue-plus">+</span>') + "</div>";
    h += '<div class="cue-arrow" aria-hidden="true">→</div>';
    h += '<div class="cue-a"><span class="cue-lbl">정답 보기에</span><b>' + esc(r.answer) + "</b>" + (r.answer_en && r.answer_en !== r.answer ? '<span class="cue-en">' + esc(r.answer_en) + "</span>" : "") + "</div>";
    h += '<div class="cue-meta">';
    if (r.qs.length > 1) h += '<span class="cue-rep">' + r.qs.length + "문항 반복</span>";
    if (r.hook) h += '<span class="cue-hook">' + esc(r.hook) + "</span>";
    if (r.trap) h += '<span class="cue-trap"><span>함정</span> ' + esc(r.trap) + "</span>";
    h += '<span class="cue-qs">' + r.qs.map(function (n) { return '<a href="#/q/' + n + '">' + pad(n) + "</a>"; }).join(" ") + "</span>";
    if (opts.showTopic && T[r.topic]) h += '<a class="cue-topic" style="' + dvar(T[r.topic].domain) + '" href="#/t/' + r.topic + '">' + esc(T[r.topic].title) + "</a>";
    if (r.shared) h += '<span class="cue-shared" title="오답 보기에도 같은 단어가 들어 있습니다. 단어만 보고 고르지 말고 함정과 문항 해설을 확인하세요.">오답 보기에도 같은 단어</span>';
    if (r.doubt) h += '<span class="cue-doubt" title="이 규칙에 묶인 문항 중 정답 키가 의심스러운 문항이 있습니다. 문항 카드의 검토 메모를 확인하세요.">정답 키 검토 필요</span>';
    h += "</div></div>";
    return h;
  }

  var cstate = { text: "", domain: "", rep: false };
  function viewCues() {
    var S = DATA.cueStats, base = S.base, axis = Math.max(0.7, base, Math.max.apply(null, S.keywords.map(function (k) { return k.right / k.n; }).concat(0)));
    var covered = {};
    CUES.forEach(function (r) { r.qs.forEach(function (n) { covered[n] = 1; }); });
    var repCount = CUES.filter(function (r) { return r.qs.length > 1; }).length;
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Pattern drill</span><h1>패턴 암기 노트</h1>';
    h += '<p class="dek">문제에서 이 단어를 보면, 정답 보기에는 이 단어가 들어 있습니다. ' + DATA.questions.length + "문항에서 뽑은 대응 규칙 " + CUES.length + "개이며, 그중 " + repCount + "개는 두 문항 이상에서 반복된 패턴입니다. 형광펜 부분은 문제 원문에, 굵은 글씨는 정답 보기 원문에 그대로 나오는 표현입니다.</p>";
    h += '<div class="stats"><span><b>' + CUES.length + "</b>규칙</span><span><b>" + repCount + "</b>반복 패턴</span><span><b>" + Object.keys(covered).length + "</b>/" + DATA.questions.length + " 문항 포함</span></div></header>";

    if (S.keywords.length) {
    h += '<section class="prose"><h2>보기만 보고 거르는 법</h2>';
    h += "<p>전체 보기 " + S.options + "개 중 정답 보기는 " + (100 * base).toFixed(1) + "%입니다. 아래 막대는 보기 문장에 해당 표현이 들어 있을 때 그 보기가 정답이었던 비율입니다. 세로선(기준 " + (100 * base).toFixed(0) + "%)보다 길면 정답 쪽, 짧으면 오답 쪽 표현입니다.</p></section>";
    h += '<section class="rate" aria-label="보기 표현별 정답 비율">';
    S.keywords.forEach(function (k) {
      var r = k.right / k.n, cls = r > base + 0.04 ? "up" : r < base - 0.04 ? "down" : "flat";
      h += '<div class="rrow ' + cls + '"><span class="rlbl">' + esc(k.label) + '</span><span class="rtrack"><span class="rbar" style="width:' + (Math.min(r, axis) / axis * 100).toFixed(1) + '%"></span><span class="rbase" style="left:' + (base / axis * 100).toFixed(1) + '%"></span></span><span class="rval">' + (100 * r).toFixed(0) + "% · " + k.right + "/" + k.n + "</span></div>";
    });
    h += '<div class="legend"><span><i class="sw-tick"></i>기준선: 아무 보기나 정답일 비율 ' + (100 * base).toFixed(1) + "%</span><span>축 0–" + (100 * axis).toFixed(0) + "% · 숫자는 정답 보기 수 / 해당 표현이 든 보기 수</span></div></section>";

    h += '<section class="prose"><aside class="rule"><b>데이터로 확인한 거르기 규칙</b><ul>';
    var never = S.keywords.filter(function (k) { return !k.right; }).map(function (k) { return k.label; });
    if (never.length) h += "<li><b>" + esc(never.join(", ")) + "</b>이(가) 들어간 보기는 이 자료에서 한 번도 정답이 아니었습니다.</li>";
    CFG.cueTips.forEach(function (x) { h += "<li>" + x + "</li>"; });
    if (S.longest.n) h += "<li>가장 긴 보기가 정답인 비율은 " + S.longest.right + "/" + S.longest.n + "(" + (100 * S.longest.right / S.longest.n).toFixed(0) + "%)입니다. 이 값이 기준선과 비슷하면 길이는 단서가 되지 않습니다.</li>";
    if (S.services.length) h += "<li>자주 나오는 " + esc(L.tag) + ": " + S.services.map(function (s) { return "<code>" + esc(s.name) + "</code> " + s.n; }).join(", ") + "</li>";
    h += "</ul></aside></section>";
    }

    h += '<section class="qsec"><div class="qsec-head"><h2>문제 키워드 → 정답 키워드</h2><span class="count" id="c-count"></span></div>';
    h += '<div class="filters"><div class="frow"><label class="count" for="c-text">검색</label><input class="search" id="c-text" type="search" placeholder="' + esc(CFG.searchHint) + '" value="' + esc(cstate.text) + '"></div>';
    h += '<div class="frow"><select class="sel" id="c-domain" aria-label="' + esc(L.domain) + '"><option value="">모든 ' + esc(L.domain) + '</option>' + DATA.domains.map(function (d) { return '<option value="' + d.id + '"' + (cstate.domain === d.id ? " selected" : "") + ">" + d.no + ". " + esc(d.title) + "</option>"; }).join("") + "</select>";
    h += '<button class="chip" id="c-rep" aria-pressed="' + cstate.rep + '">반복 출제만</button></div></div>';
    h += '<div id="c-list" class="cue-groups"></div></section></div>';
    $main.innerHTML = h;

    function apply() {
      var txt = cstate.text.trim().toLowerCase().replace(/^q0*/, "");
      var list = CUES.filter(function (r) {
        if (cstate.domain && (!T[r.topic] || T[r.topic].domain !== cstate.domain)) return false;
        if (cstate.rep && r.qs.length < 2) return false;
        if (!txt) return true;
        if (/^\d+$/.test(txt)) return r.qs.indexOf(+txt) >= 0;
        var hay = (r.cue.join(" ") + " " + r.answer + " " + (r.answer_en || "") + " " + (r.hook || "") + " " + (r.trap || "") + " " + (T[r.topic] ? T[r.topic].title : "")).toLowerCase();
        return txt.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
      });
      document.getElementById("c-count").textContent = list.length + "개 규칙";
      if (!list.length) { document.getElementById("c-list").innerHTML = '<div class="empty">맞는 규칙이 없습니다. 검색어를 줄이거나 필터를 해제하세요.</div>'; return; }
      var out = "", cur = null;
      list.forEach(function (r) {
        if (r.topic !== cur) {
          if (cur) out += "</div>";
          cur = r.topic;
          var t = T[r.topic];
          out += '<div class="cue-group" style="' + dvar(t.domain) + '"><h3><a href="#/t/' + t.id + '"><i></i>' + esc(t.title) + "</a></h3>";
        }
        out += cueRow(r);
      });
      out += "</div>";
      document.getElementById("c-list").innerHTML = out;
    }
    var timer;
    document.getElementById("c-text").addEventListener("input", function (e) { cstate.text = e.target.value; clearTimeout(timer); timer = setTimeout(apply, 120); });
    document.getElementById("c-domain").addEventListener("change", function (e) { cstate.domain = e.target.value; apply(); });
    document.getElementById("c-rep").addEventListener("click", function (e) { cstate.rep = !cstate.rep; e.currentTarget.setAttribute("aria-pressed", cstate.rep); apply(); });
    apply();
  }

  /* ---------- views ---------- */
  function viewHome() {
    var total = DATA.questions.length;
    var h = '<div class="page wide">';
    h += '<header class="hero"><span class="eyebrow">' + esc(CFG.subtitle) + "</span>";
    h += "<h1>" + esc(CFG.title) + "</h1>";
    h += "<p>" + esc(CFG.intro) + "</p>";
    h += '<div class="stats"><span><b>' + total + "</b>문항</span><span><b>" + DATA.topics.length + "</b>개념 장</span><span><b>" + DATA.domains.length + "</b>" + esc(L.domain) + "</span><span><b>" + DATA.questions.filter(function (q) { return q.ans.length > 1; }).length + "</b>복수 정답 문항</span></div></header>";

    h += '<section class="dmap" aria-label="도메인별 개념 지도">';
    DATA.domains.forEach(function (d) {
      var dq = d.topics.reduce(function (s, t) { return s + t.qs.length; }, 0);
      h += '<div class="dcol" style="' + dvar(d.id) + '"><header><span class="eyebrow">' + esc(L.domain) + " " + d.no + "</span><b>" + esc(d.title) + "</b><small>" + dq + "문항" + (d.weight ? " · 시험 비중 " + d.weight + "%" : "") + "</small></header>";
      d.topics.forEach(function (t) {
        var p = progress(t.id);
        h += '<a class="tile" href="#/t/' + t.id + '"><span class="tile-h"><span>' + esc(t.title) + "</span><small>" + t.qs.length + '</small></span><span class="bar"><i style="width:' + (100 * t.qs.length / maxQ).toFixed(1) + '%"></i></span>';
        if (p.total) h += '<span class="prog">확인 ' + p.done + "/" + p.total + "</span>";
        h += "</a>";
      });
      h += "</div>";
    });
    h += "</section>";
    if (!HAS.guide) { h += "</div>"; return h; }
    h += '<p class="count">막대 길이 = 해당 개념으로 분류된 문항 수 (최대 ' + maxQ + "문항 기준)</p>";

    h += '<section class="prose" style="max-width:none"><h2>읽는 순서</h2></section>';
    h += '<section class="howto">';
    h += '<div class="step"><span class="eyebrow">1 · 개념</span><b>그림과 비교표로 원리 잡기</b><span>장마다 원리를 먼저 봅니다. 비슷한 선택지를 가르는 기준이 비교표에 모여 있습니다.</span></div>';
    h += '<div class="step"><span class="eyebrow">2 · 신호어</span><b>요구사항 문장 → 해법 대응</b><span>지문의 어떤 문구가 어떤 답으로 이어지는지 <span class="hl">형광펜</span>으로 표시했습니다.</span></div>';
    h += '<div class="step"><span class="eyebrow">3 · 문항 해설</span><b>정답 이유와 오답 함정</b><span>문항 카드는 정답의 동작 원리와 함께, 펼치면 오답 선택지마다 왜 틀렸는지 한 줄씩 보여 줍니다.</span></div>';
    h += '<div class="step"><span class="eyebrow">4 · 확인</span><b>설명할 수 있는지 체크</b><span>장 끝의 확인 목록과 <a href="#/review">핵심 규칙 모음</a>으로 빠진 개념을 찾습니다. ' + (SYNC_URL ? "체크 상태는 서버에 저장되어 다른 기기에서도 보입니다." : "체크 상태는 이 브라우저에만 저장됩니다.") + '</span></div>';
    if (CUES.length) h += '<div class="step"><span class="eyebrow">5 · 암기</span><b>문제 단어 → 정답 단어</b><span><a href="#/cues">패턴 암기 노트</a>에서 “문제에 이 단어가 나오면 정답 보기엔 이 단어” 규칙 ' + CUES.length + "개와 보기 거르는 법을 외웁니다.</span></div>";
    h += '<div class="step"><span class="eyebrow">' + (CUES.length ? 6 : 5) + ' · 시험</span><b>모의시험과 오답 노트</b><span><a href="#/exam">모의시험</a>을 유형별 또는 무작위로 풀고 문제마다 바로 채점합니다. 틀린 문항과 책갈피는 시험마다 <a href="#/notes">오답·책갈피 노트</a>에 쌓입니다.</span></div>';
    h += "</section>";

    if (DATA.domains.some(function (d) { return d.weight; })) {
    h += '<section class="prose" style="max-width:none"><h2>' + esc(L.domain) + '별 문항 분포와 시험 비중</h2></section>';
    var axis = Math.min(100, 10 * Math.ceil(Math.max.apply(null, DATA.domains.map(function (d) {
      return Math.max(d.weight || 0, 100 * d.topics.reduce(function (s, t) { return s + t.qs.length; }, 0) / total);
    })) / 10));
    h += '<section class="distro" aria-label="도메인별 문항 비율과 시험 가이드 비중 비교">';
    DATA.domains.forEach(function (d) {
      var dq = d.topics.reduce(function (s, t) { return s + t.qs.length; }, 0), pct = 100 * dq / total;
      h += '<div class="drow" style="' + dvar(d.id) + '"><span class="lbl"><i></i>' + d.no + ". " + esc(d.title) + '</span><span class="track"><span class="q-bar" style="width:' + (pct / axis * 100).toFixed(1) + '%"></span><span class="w-tick" style="left:' + (d.weight / axis * 100).toFixed(1) + '%"></span></span><span class="val">' + pct.toFixed(0) + "% / " + d.weight + "%</span></div>";
    });
    h += '<div class="legend"><span><i class="sw-bar"></i>이 자료의 문항 비율</span><span><i class="sw-tick"></i>시험 가이드 비중</span><span>축 0–' + axis + '%</span></div>';
    h += "</section>";
    }
    h += "</div>";
    return h;
  }

  function viewTopic(tid) {
    var t = T[tid];
    if (!t) { $main.innerHTML = viewHome(); return null; }
    var d = D[t.domain], tpl = document.getElementById("tpl-" + tid);
    var svc = {};
    t.qs.forEach(function (q) { ((q.a || {}).services || []).forEach(function (s) { svc[s] = (svc[s] || 0) + 1; }); });
    var svcList = Object.keys(svc).sort(function (a, b) { return svc[b] - svc[a]; }).slice(0, 10);
    var h = '<div class="page">';
    h += '<header class="ph"><span class="dom-tag" style="' + dvar(d.id) + '"><i></i>' + esc(L.domain) + " " + d.no + " · " + esc(d.title) + "</span>";
    h += "<h1>" + esc(t.title) + "</h1>";
    h += '<div class="meta"><span>' + t.qs.length + "문항" + (t.qs2.length ? " · 보조 연관 " + t.qs2.length + "문항" : "") + '</span><a href="#/q?topic=' + t.id + '">문항 색인에서 보기</a><button type="button" class="btn" data-start-topic="' + t.id + '">이 장 문제로 시험 보기</button></div>';
    if (svcList.length) h += '<div class="chips">' + svcList.map(function (s) { return '<span class="chip">' + esc(s) + " · " + svc[s] + "</span>"; }).join("") + "</div>";
    h += "</header>";
    h += '<div class="prose" id="chapter"></div>';

    if (t.cues.length) {
      h += '<section class="qsec"><div class="qsec-head"><h2>이 장의 출제 패턴</h2><a class="count" href="#/cues">전체 암기 노트 →</a></div>';
      h += '<div class="cue-group" style="' + dvar(t.domain) + '">' + t.cues.map(function (r) { return cueRow(r); }).join("") + "</div></section>";
    }
    h += '<section class="qsec"><div class="qsec-head"><h2>이 개념이 나온 문항</h2><span class="count">' + t.qs.length + "문항 · 번호순</span></div>";
    h += '<div class="qlist">' + t.qs.map(function (q) { return qCard(q); }).join("") + "</div>";
    if (t.qs2.length) {
      h += '<div class="qsec-head"><h3>다른 장이 주제지만 이 개념도 쓰는 문항</h3><span class="count">' + t.qs2.length + "문항</span></div>";
      h += '<div class="qlist">' + t.qs2.map(function (q) { return qCard(q, { showTopic: true }); }).join("") + "</div>";
    }
    h += "</section>";

    var items = checkItems(tid);
    if (items.length) {
      var c = checks(tid);
      h += '<section class="check" aria-labelledby="ck-h"><h2 id="ck-h">설명할 수 있나요?</h2><p class="count">스스로 설명할 수 있는 항목을 체크하세요. ' + (SYNC_URL ? "진행 상황은 서버에 저장되어 다른 기기에서도 보입니다." : "진행 상황은 이 브라우저에만 저장됩니다.") + '</p><ul>';
      items.forEach(function (it, i) {
        h += '<li><label for="ck-' + tid + "-" + i + '"><input type="checkbox" id="ck-' + tid + "-" + i + '" data-topic="' + tid + '" data-i="' + i + '"' + (c[i] ? " checked" : "") + "><span>" + it + "</span></label></li>";
      });
      h += "</ul></section>";
    }
    var prev = DATA.topics[t.idx - 1], next = DATA.topics[t.idx + 1];
    h += '<nav class="pager" aria-label="이전·다음 장">';
    if (prev) h += '<a href="#/t/' + prev.id + '"><small>← 이전 장</small>' + esc(prev.title) + "</a>";
    if (next) h += '<a class="next" href="#/t/' + next.id + '"><small>다음 장 →</small>' + esc(next.title) + "</a>";
    h += "</nav></div>";
    $main.innerHTML = h;
    var ch = document.getElementById("chapter");
    if (tpl) {
      ch.appendChild(tpl.content.cloneNode(true));
      var src = ch.querySelector("[data-check]");
      if (src) src.remove();
    } else ch.innerHTML = '<p class="note">이 장의 개념 설명은 준비 중입니다. 아래 문항 해설로 학습하세요.</p>';
    return null;
  }

  var qstate = { text: "", domain: "", topic: "", multi: false };
  function viewExplorer(params, focusN) {
    if (params.topic) { qstate.topic = params.topic; qstate.domain = ""; }
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Question index</span><h1>문항 색인</h1><p class="dek">전체 ' + DATA.questions.length + "문항을 번호·개념·태그·키워드로 찾아봅니다. 카드를 펼치면 원문과 선택지별 해설이 나옵니다.</p></header>";
    h += '<div class="filters"><div class="frow"><label class="count" for="f-text">검색</label><input class="search" id="f-text" type="search" placeholder="' + esc(CFG.searchHint) + '" value="' + esc(qstate.text) + '"></div>';
    h += '<div class="frow"><select class="sel" id="f-domain" aria-label="' + esc(L.domain) + '"><option value="">모든 ' + esc(L.domain) + '</option>' + DATA.domains.map(function (d) { return '<option value="' + d.id + '"' + (qstate.domain === d.id ? " selected" : "") + ">" + d.no + ". " + esc(d.title) + "</option>"; }).join("") + "</select>";
    h += '<select class="sel" id="f-topic" aria-label="개념"><option value="">모든 개념</option>' + DATA.topics.map(function (t) { return '<option value="' + t.id + '"' + (qstate.topic === t.id ? " selected" : "") + ">" + esc(t.title) + " (" + t.qs.length + ")</option>"; }).join("") + "</select>";
    h += '<button class="chip" id="f-multi" aria-pressed="' + qstate.multi + '">복수 정답만</button>';
    h += '<span class="count" id="f-count"></span></div></div>';
    h += '<div class="qlist" id="qlist"></div></div>';
    $main.innerHTML = h;
    function apply() {
      var txt = qstate.text.trim().toLowerCase();
      var list = DATA.questions.filter(function (q) {
        var a = q.a || {};
        if (qstate.topic && a.topic !== qstate.topic && a.topic2 !== qstate.topic) return false;
        if (qstate.domain && (!T[a.topic] || T[a.topic].domain !== qstate.domain)) return false;
        if (qstate.multi && q.ans.length < 2) return false;
        if (!txt) return true;
        if (/^q?\d+$/.test(txt)) return String(q.n) === txt.replace("q", "").replace(/^0+/, "");
        var hay = (q.q + " " + Object.values(q.opts).join(" ") + " " + (q.accept || []).join(" ") + " " + (q.passage || "") + " " + (q.code || "") + " " + (a.title || "") + " " + (a.why || "") + " " + (a.signal || "") + " " + (a.services || []).join(" ") + " " + q.exp).toLowerCase();
        return txt.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
      });
      document.getElementById("f-count").textContent = list.length + "문항";
      document.getElementById("qlist").innerHTML = list.length ? list.map(function (q) { return qCard(q, { showTopic: true, open: q.n === focusN }); }).join("") : '<div class="empty">조건에 맞는 문항이 없습니다. 검색어를 줄이거나 필터를 해제하세요.</div>';
    }
    var timer;
    document.getElementById("f-text").addEventListener("input", function (e) { qstate.text = e.target.value; clearTimeout(timer); timer = setTimeout(apply, 120); });
    document.getElementById("f-domain").addEventListener("change", function (e) { qstate.domain = e.target.value; apply(); });
    document.getElementById("f-topic").addEventListener("change", function (e) { qstate.topic = e.target.value; apply(); });
    document.getElementById("f-multi").addEventListener("click", function (e) { qstate.multi = !qstate.multi; e.currentTarget.setAttribute("aria-pressed", qstate.multi); apply(); });
    apply();
  }

  function viewReview() {
    var all = 0, done = 0;
    DATA.topics.forEach(function (t) { var p = progress(t.id); all += p.total; done += p.done; });
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Review sheet</span><h1>핵심 규칙 모음</h1><p class="dek">문항마다 뽑은 “기억할 규칙”을 개념별로 모았습니다. 시험 직전에 위에서 아래로 훑어 읽고, 설명이 막히는 줄은 문항 번호를 눌러 해설로 돌아가세요.</p>';
    h += '<div class="rv-prog" style="max-width:24rem"><span>확인 체크 ' + done + "/" + all + '</span><span class="meter"><i style="width:' + (all ? 100 * done / all : 0).toFixed(1) + '%"></i></span></div>';
    h += '<div class="frow"><button class="btn" id="rv-reset">체크 기록 지우기</button><span class="count" id="rv-msg"></span></div></header>';
    DATA.domains.forEach(function (d) {
      h += '<section style="' + dvar(d.id) + ';display:flex;flex-direction:column;gap:1rem"><span class="dom-tag"><i></i>' + esc(L.domain) + " " + d.no + " · " + esc(d.title) + "</span>";
      d.topics.forEach(function (t) {
        var p = progress(t.id);
        h += '<div class="rv-topic"><header><a href="#/t/' + t.id + '">' + esc(t.title) + "</a>";
        if (p.total) h += '<span class="rv-prog"><span>확인 ' + p.done + "/" + p.total + '</span><span class="meter"><i style="width:' + (100 * p.done / p.total).toFixed(1) + '%"></i></span></span>';
        h += "</header><ol>";
        t.qs.forEach(function (q) { if (q.a && q.a.concept) h += '<li><a href="#/q/' + q.n + '">' + pad(q.n) + "</a><span>" + esc(q.a.concept) + "</span></li>"; });
        h += "</ol></div>";
      });
      h += "</section>";
    });
    h += "</div>";
    $main.innerHTML = h;
    var armed = false;
    document.getElementById("rv-reset").addEventListener("click", function (e) {
      if (!armed) { armed = true; e.target.textContent = "한 번 더 누르면 지웁니다"; return; }
      DATA.topics.forEach(function (t) { store.set("check:" + t.id, {}); });
      route();
      document.getElementById("rv-msg").textContent = "체크 기록을 지웠습니다.";
    });
  }

  /* ---------- mock exam: bookmarks, records, runner (kept in this browser's localStorage) ---------- */
  var BM_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 3.5h11v17l-5.5-3.9-5.5 3.9z"/></svg>';
  var LET = "ABCDEFGHIJ";
  // Button label for the i-th option: letters and digits are renumbered by position (so shuffling hides the
  // original order); any other key set (O/X, ㄱㄴㄷ) keeps its own mark.
  function lab(keys, i) {
    if (keys.every(function (k) { return LET.indexOf(k) >= 0; })) return LET[i];
    if (keys.every(function (k) { return /\d/.test(k); })) return String(i + 1);
    return keys[i];
  }
  var POOL = DATA.questions.filter(function (q) { return (isShort(q) || q.ans.length && Object.keys(q.opts || {}).length > 1) && q.a && T[q.a.topic]; });
  var INPOOL = {};
  POOL.forEach(function (q) { INPOOL[q.n] = 1; });
  var CUE_OF = {}, RULE_IX = {};
  CUES.forEach(function (r, i) { r.qs.forEach(function (n) { (CUE_OF[n] = CUE_OF[n] || []).push(r); if (RULE_IX[n] == null) RULE_IX[n] = i; }); });
  var RUN = null, xsel = [], xtext = "", xgrid = false, xconfirm = false, tick = null, curView = "", xnotice = "";
  var COUNTS = CFG.counts;
  var xform = (function () {
    var f = store.get("exam-form") || {};
    return { mode: f.mode === "random" ? "random" : "type", scope: typeof f.scope === "string" ? f.scope : "all", count: COUNTS.indexOf(f.count) >= 0 ? f.count : COUNTS.indexOf(20) >= 0 ? 20 : COUNTS[0], shuffle: !!f.shuffle, fresh: f.fresh !== false };
  })();

  function p2(n) { return String(n).padStart(2, "0"); }
  function fmtDate(t) { var d = new Date(t); return d.getFullYear() + "." + p2(d.getMonth() + 1) + "." + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); }
  function fmtDur(ms) { var s = Math.floor((ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ":" + p2(m) : m) + ":" + p2(s % 60); }
  function fmtMin(ms) { var m = Math.round((ms || 0) / 60000); return m < 1 ? "1분 미만" : m < 60 ? m + "분" : Math.floor(m / 60) + "시간 " + (m % 60) + "분"; }
  function pct(r, n) { return n ? Math.round(100 * r / n) : 0; }
  function modeName(m) { return m === "random" ? "무작위" : "유형별"; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function sameSet(a, b) { return a.split("").sort().join("") === b.slice().sort().join(""); }

  /* bookmarks */
  var _bm = null;
  function bms() { if (!_bm) { var v = store.get("bm"); _bm = v && typeof v === "object" && !Array.isArray(v) ? v : {}; } return _bm; }
  function isBm(n) { return !!bms()[n]; }
  function setBm(n, on) {
    var b = bms();
    if (on) b[n] = Date.now(); else delete b[n];
    store.set("bm", b);
    document.querySelectorAll('[data-bm="' + n + '"]').forEach(function (el) { el.setAttribute("aria-pressed", on ? "true" : "false"); });
    railNotes();
  }
  function bmBtn(n, label) {
    return '<button type="button" class="bm" data-bm="' + n + '" aria-pressed="' + isBm(n) + '" title="책갈피: 오답·책갈피 노트에 모아 둡니다">' + BM_SVG + "<span" + (label ? "" : ' class="sr"') + ">책갈피</span></button>";
  }

  /* records */
  function exams() {
    var v = store.get("exams");
    return Array.isArray(v) ? v.filter(function (s) { return s && typeof s.id === "string" && Array.isArray(s.qs) && s.ok && typeof s.ok === "object"; }) : [];
  }
  function saveExams(list) { return store.set("exams", list); }
  function attempts() {
    var at = {};
    exams().forEach(function (s) {
      s.qs.forEach(function (n) {
        if (!(n in s.ok) || !Q[n]) return;
        (at[n] = at[n] || []).push({ ok: !!s.ok[n], t: s.t1 || 0, pick: (s.pick || {})[n] || "" });
      });
    });
    return at;
  }
  // Note = every question ever answered wrong in a finished exam + every question bookmarked now.
  function noteItems() {
    var at = attempts(), b = bms(), ns = {};
    Object.keys(at).forEach(function (k) { if (at[k].some(function (x) { return !x.ok; })) ns[k] = 1; });
    Object.keys(b).forEach(function (k) { if (Q[k]) ns[k] = 1; });
    return Object.keys(ns).map(function (k) {
      var a = at[k] || [], wrong = a.filter(function (x) { return !x.ok; }), last = a[a.length - 1];
      return {
        n: +k, q: Q[k], att: a, wrong: wrong.length, right: a.length - wrong.length,
        lastWrong: wrong[wrong.length - 1] || null, bm: !!b[k],
        status: !wrong.length ? "bm" : last.ok ? "fixed" : "open",
        t: Math.max(last ? last.t : 0, b[k] || 0)
      };
    });
  }
  function notePool(f) {
    return noteItems().filter(function (it) { return f === "bm" ? it.bm : f === "open" ? it.status === "open" : true; })
      .map(function (it) { return it.q; }).filter(function (q) { return INPOOL[q.n]; });
  }
  // A finished exam's collection: what was answered wrong + what was bookmarked when it ended.
  function sessionSet(s) {
    var set = [], seen = {};
    s.qs.forEach(function (n) { if (!s.ok[n] && !seen[n]) { seen[n] = 1; set.push(n); } });
    (s.bm || []).forEach(function (n) { if (Q[n] && !seen[n]) { seen[n] = 1; set.push(n); } });
    return set;
  }
  function sessionRight(s) { return s.qs.filter(function (n) { return s.ok[n]; }).length; }
  function railNotes() { var el = document.getElementById("rail-notes-n"); if (el) el.textContent = noteItems().length || ""; }

  /* scope + question order */
  function scopeOf(v) {
    var m = String(v || "all").split(":"), id = m[1];
    if (m[0] === "d" && D[id]) return { label: L.domain + " " + D[id].no + " · " + D[id].title, pool: POOL.filter(function (q) { return T[q.a.topic].domain === id; }) };
    if (m[0] === "t" && T[id]) return { label: T[id].title, pool: POOL.filter(function (q) { return q.a.topic === id; }) };
    if (m[0] === "n") return { label: { open: "노트 · 아직 못 맞힌 문항", bm: "노트 · 책갈피" }[id] || "오답·책갈피 노트", pool: notePool(id) };
    return { label: "전체 문항", pool: POOL };
  }
  function clusterKey(q) { return RULE_IX[q.n] != null ? RULE_IX[q.n] : 100000 + q.n; }
  function compose(pool, mode, count, fresh) {
    var at = fresh ? attempts() : {}, N = count ? Math.min(count, pool.length) : pool.length;
    function unseen(q) { return !at[q.n]; }
    if (mode === "random") {
      return shuffle(pool.filter(unseen)).concat(shuffle(pool.filter(function (q) { return !unseen(q); }))).slice(0, N).map(function (q) { return q.n; });
    }
    // "type": questions of one chapter stay together, and questions sharing a pattern rule sit next to each other.
    var topics = {}, order = [];
    pool.forEach(function (q) {
      var t = q.a.topic, k = clusterKey(q);
      if (!topics[t]) { topics[t] = {}; order.push(t); }
      (topics[t][k] = topics[t][k] || []).push(q);
    });
    var first = [], later = [];
    shuffle(order).forEach(function (t) {
      shuffle(Object.keys(topics[t])).forEach(function (k) { (topics[t][k].some(unseen) ? first : later).push(topics[t][k]); });
    });
    var pick = [];
    first.concat(later).forEach(function (c) { c.forEach(function (q) { if (pick.length < N) pick.push(q); }); });
    pick.sort(function (x, y) { return T[x.a.topic].idx - T[y.a.topic].idx || clusterKey(x) - clusterKey(y) || x.n - y.n; });
    return pick.map(function (q) { return q.n; });
  }

  /* run lifecycle */
  function loadRun() {
    var r = store.get("exam-run");
    if (!r || !Array.isArray(r.qs)) return null;
    r.qs = r.qs.filter(function (n) { return INPOOL[n]; });
    if (!r.qs.length) return null;
    r.pick = r.pick || {}; r.ok = r.ok || {}; r.el = r.el || 0;
    r.cur = Math.max(0, Math.min(r.cur || 0, r.qs.length - 1));
    return r;
  }
  function saveRun() { if (RUN) store.set("exam-run", RUN); }
  function startExam(o) {
    var qs = compose(o.pool, o.mode, o.count, o.fresh);
    if (!qs.length) return false;
    if (RUN) finishRun();
    RUN = { id: "e" + Date.now().toString(36), t0: Date.now(), el: 0, mode: o.mode, scope: o.label, qs: qs, pick: {}, ok: {}, cur: 0 };
    if (o.shuffle) { RUN.ord = {}; qs.forEach(function (n) { RUN.ord[n] = shuffle(Object.keys(Q[n].opts)).join(""); }); }
    saveRun(); xsel = []; xtext = ""; xgrid = false; xconfirm = false;
    location.hash = "#/exam/run";
    return true;
  }
  function finishRun() {
    var r = RUN;
    RUN = null; store.del("exam-run"); stopTick(); xconfirm = false;
    if (!r) return null;
    var done = r.qs.filter(function (n) { return n in r.ok; });
    var list = exams(), at = -1, dropped = 0;
    // r.of: this run continues an earlier, unfinished exam; its record is updated in place.
    if (r.of) list.forEach(function (x, i) { if (x.id === r.of) at = i; });
    if (at >= 0 && done.length <= (r.base || 0)) return list[at]; // continued but nothing new answered
    if (!done.length) return null;
    var b = bms(), rest = r.qs.filter(function (n) { return !(n in r.ok); });
    var s = { id: r.of || r.id, t0: r.t0, t1: Date.now(), el: r.el || 0, mode: r.mode, scope: r.scope, total: r.qs.length, shuffle: !!r.ord, qs: done, pick: {}, ok: {}, bm: r.qs.filter(function (n) { return b[n]; }) };
    done.forEach(function (n) { s.pick[n] = r.pick[n]; s.ok[n] = r.ok[n]; });
    // Keep the unanswered questions (and their shuffled order) so the exam can be continued exactly later.
    if (rest.length) {
      s.rest = rest;
      if (r.ord) { s.ord = {}; rest.forEach(function (n) { if (r.ord[n]) s.ord[n] = r.ord[n]; }); }
    }
    if (at >= 0) list[at] = s; else list.push(s);
    while (!saveExams(list) && list.length > 1) { list.shift(); dropped++; }
    if (dropped) xnotice = "브라우저 저장 공간이 가득 차서 가장 오래된 시험 기록 " + dropped + "개를 지웠습니다. 모의시험 화면에서 기록을 파일로 저장해 두세요.";
    return s;
  }
  /* continuing an exam that was ended early */
  // How many questions an ended exam still has open.
  function restLeft(s) {
    if (Array.isArray(s.rest)) return s.rest.filter(function (n) { return INPOOL[n] && !(n in s.ok); }).length;
    return Math.max(0, (s.total || 0) - s.qs.length);
  }
  // Records from before the open list was saved only know the range (by its label) and how many were left.
  function poolOfSession(s) {
    var l = s.scope || "", m, vals = ["all"];
    DATA.domains.forEach(function (d) { vals.push("d:" + d.id); });
    DATA.topics.forEach(function (t) { vals.push("t:" + t.id); });
    for (var i = 0; i < vals.length; i++) { var sc = scopeOf(vals[i]); if (sc.label === l) return sc.pool; }
    if ((m = /^모음 다시 풀기 · (.+)$/.exec(l))) {
      var src = exams().filter(function (x) { return fmtDate(x.t1) === m[1]; })[0];
      if (src) return sessionSet(src).map(function (n) { return Q[n]; }).filter(function (q) { return q && INPOOL[q.n]; });
    }
    m = /^노트(?: 전체| · (아직 못 맞힌 문항|아직 못 맞힘|다시 맞힘|책갈피))?(?: · \S+ (\d+))?$/.exec(l);
    if (m || l === "오답·책갈피 노트") {
      var st = m && m[1], dno = m && m[2];
      return noteItems().filter(function (it) {
        if (st === "책갈피" ? !it.bm : st === "다시 맞힘" ? it.status !== "fixed" : st ? it.status !== "open" : false) return false;
        return !dno || String(D[T[it.q.a.topic].domain].no) === dno;
      }).map(function (it) { return it.q; }).filter(function (q) { return INPOOL[q.n]; });
    }
    return POOL;
  }
  function restOf(s) {
    var had = {};
    s.qs.forEach(function (n) { had[n] = 1; });
    if (Array.isArray(s.rest)) return s.rest.filter(function (n) { return INPOOL[n] && !had[n]; });
    var left = restLeft(s);
    if (!left) return [];
    return compose(poolOfSession(s).filter(function (q) { return !had[q.n]; }), s.mode, left, true);
  }
  function continueExam(id) {
    if (RUN && RUN.of === id) { location.hash = "#/exam/run"; return; }
    if (RUN) finishRun();
    var s = exams().filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    var rest = restOf(s);
    if (!rest.length) { location.hash = "#/exam/s/" + id; return; }
    var pick = {}, ok = {};
    s.qs.forEach(function (n) { pick[n] = s.pick[n]; ok[n] = s.ok[n]; });
    RUN = { id: "e" + Date.now().toString(36), of: s.id, base: s.qs.length, t0: s.t0, el: s.el || 0, mode: s.mode, scope: s.scope, qs: s.qs.concat(rest), pick: pick, ok: ok, cur: s.qs.length };
    if (s.shuffle) { RUN.ord = {}; rest.forEach(function (n) { RUN.ord[n] = (s.ord && s.ord[n]) || shuffle(Object.keys(Q[n].opts)).join(""); }); }
    saveRun(); xsel = []; xtext = ""; xgrid = false; xconfirm = false;
    if (location.hash === "#/exam/run") route(); else location.hash = "#/exam/run";
  }
  function contButton(s, primary) {
    var left = restLeft(s);
    if (!left) return "";
    if (RUN && RUN.of === s.id) return '<a class="btn' + (primary ? " primary" : "") + '" href="#/exam/run">이어 푸는 중 · 계속하기</a>';
    return '<button type="button" class="btn' + (primary ? " primary" : "") + '" data-cont="' + esc(s.id) + '">남은 ' + left + "문항 이어서 풀기</button>";
  }

  // The clock only records pace; it never limits anything. It counts while the runner is on screen,
  // stops while paused, in another tab or view, and after IDLE ms with no input (stepping away).
  var IDLE = 180000, lastInput = Date.now();
  ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, function () { lastInput = Date.now(); }, { passive: true, capture: true });
  });
  function timeTxt(r, idle) { return fmtDur(r.el) + (r.paused ? " · 멈춤" : idle ? " · 자리 비움, 멈춤" : ""); }
  function startTick() {
    stopTick();
    var last = Date.now(), c = 0;
    tick = setInterval(function () {
      var now = Date.now();
      if (RUN && document.visibilityState === "visible") {
        var idle = now - lastInput > IDLE;
        if (!RUN.paused && !idle) {
          RUN.el = (RUN.el || 0) + Math.min(now - last, 3000);
          if (++c % 5 === 0) saveRun();
        }
        var el = document.getElementById("x-time");
        if (el) { el.textContent = timeTxt(RUN, idle); el.classList.toggle("stop", !!RUN.paused || idle); }
      }
      last = now;
    }, 1000);
  }
  function stopTick() { if (tick) { clearInterval(tick); tick = null; saveRun(); } }
  window.addEventListener("pagehide", saveRun);

  /* shared pieces */
  function cueLine(r) {
    return '<div class="cue-line">' + r.cue.map(function (c) { return "<mark>" + esc(c) + "</mark>"; }).join('<span class="cue-plus">+</span>') +
      '<span class="arrow" aria-hidden="true">→</span><b>' + esc(r.answer) + "</b>" + (r.hook ? "<small>" + esc(r.hook) + "</small>" : "") + "</div>";
  }
  function pickTxt(p, q) { if (isShort(q)) return (p ? "“" + esc(p) + "” 입력 · " : "") + "정답 " + esc(ansTxt(q));
    return (p ? p.split("").join(", ") + " 고름 · " : "") + "정답 " + q.ans.join(", "); }
  function domRows(tal) {
    return DATA.domains.map(function (d) {
      var x = tal[d.id];
      if (!x || !x.n) return "";
      var p = pct(x.r, x.n);
      return '<div class="xd" style="' + dvar(d.id) + '"><span class="lbl"><i></i><span>' + d.no + ". " + esc(d.title) + (x.sub ? "<small>" + x.sub + "</small>" : "") + '</span></span><span class="track"><i style="width:' + p + '%"></i></span><span class="val">' + p + "% · " + x.r + "/" + x.n + "</span></div>";
    }).join("");
  }
  // it: { q, ... } from noteItems(), or { q } with ctx = { ok, pick } for one exam's collection
  function noteCard(it, ctx) {
    var q = it.q, a = q.a || {}, mine = "";
    var h = '<article class="q nq" id="q-' + q.n + '"><div class="q-top"><a class="q-no" href="#/q/' + q.n + '" title="문항 색인에서 보기">' + pad(q.n) + '</a><div class="q-title">' + esc(a.title || q.q.slice(0, 60)) + "</div>" + bmBtn(q.n) + "</div>";
    h += '<div class="nq-st">';
    if (ctx) {
      mine = ctx.pick || "";
      if (ctx.ok == null) h += '<span class="st st-skip">안 풂</span>';
      else if (ctx.ok) h += '<span class="st st-fixed">정답</span>';
      else h += '<span class="st st-open">오답</span><span>' + pickTxt(ctx.pick, q) + "</span>";
    } else {
      h += '<span class="st st-' + it.status + '">' + { open: "아직 못 맞힘", fixed: "다시 맞힘", bm: "책갈피" }[it.status] + "</span>";
      if (it.att.length) h += '<span class="tries" title="시험별 결과 · 왼쪽이 처음">' + it.att.map(function (x) { return x.ok ? '<i class="o">✓</i>' : '<i class="x">✕</i>'; }).join("") + "</span><span>오답 " + it.wrong + " · 정답 " + it.right + "</span>";
      if (it.lastWrong) { mine = it.lastWrong.pick; h += "<span>최근 오답 " + pickTxt(mine, q) + "</span>"; }
    }
    h += "</div>";
    if (a.concept) h += '<p class="q-concept">' + esc(a.concept) + "</p>";
    var cs = CUE_OF[q.n] || [];
    if (cs.length) h += '<div class="xcues">' + cs.map(cueLine).join("") + "</div>";
    h += '<details data-n="' + q.n + '" data-mine="' + esc(mine) + '"><summary>원문 문항 · 해설</summary><div class="q-body"></div></details>';
    return h + "</article>";
  }

  /* exam home */
  function xmode(v, title, desc) {
    return '<label class="xm" for="x-mode-' + v + '"><input type="radio" name="x-mode" id="x-mode-' + v + '" value="' + v + '"' + (xform.mode === v ? " checked" : "") + "><span><b>" + title + "</b><small>" + desc + "</small></span></label>";
  }
  function scopeOptions() {
    function o(v, label, n) { return '<option value="' + v + '"' + (xform.scope === v ? " selected" : "") + (n ? "" : " disabled") + ">" + esc(label) + " (" + n + ")</option>"; }
    var h = o("all", "전체 문항", POOL.length);
    h += '<optgroup label="' + esc(L.domain) + '">' + DATA.domains.map(function (d) { return o("d:" + d.id, d.no + ". " + d.title, scopeOf("d:" + d.id).pool.length); }).join("") + "</optgroup>";
    h += '<optgroup label="개념 장">' + DATA.topics.map(function (t) { return o("t:" + t.id, t.title, scopeOf("t:" + t.id).pool.length); }).join("") + "</optgroup>";
    h += '<optgroup label="오답·책갈피 노트">' + o("n:all", "노트 전체", notePool("all").length) + o("n:open", "아직 못 맞힌 문항", notePool("open").length) + o("n:bm", "책갈피한 문항", notePool("bm").length) + "</optgroup>";
    return h;
  }
  function trendHtml(list) {
    var L = list.slice(-30);
    if (L.length < 2) return "";
    var ps = L.map(function (s) { return pct(sessionRight(s), s.qs.length); });
    var bars = L.map(function (s, i) { return '<span style="height:' + Math.max(ps[i], 1.5) + '%" title="' + fmtDate(s.t1) + " · " + ps[i] + "% (" + sessionRight(s) + "/" + s.qs.length + ')"></span>'; }).join("");
    return '<figure class="xtrend"><div class="xt-plot"><div class="xt-y" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div><div class="xt-bars" role="img" aria-label="최근 ' + L.length + "회 시험 정답률. 가장 최근 " + ps[ps.length - 1] + '%">' + bars + "</div></div>" +
      "<figcaption>최근 " + L.length + "회 정답률 · 가장 최근 " + ps[ps.length - 1] + "% · 최고 " + Math.max.apply(null, ps) + "% · 왼쪽이 오래된 시험</figcaption></figure>";
  }
  function viewExam() {
    curView = "exam";
    if (!scopeOf(xform.scope).pool.length) xform.scope = "all";
    var list = exams(), at = attempts(), notes = noteItems();
    var tried = 0, lastOk = 0, tal = {}, open = 0, fixed = 0, marked = 0;
    Object.keys(at).forEach(function (k) {
      if (!INPOOL[k]) return;
      var d = T[Q[k].a.topic].domain, ok = at[k][at[k].length - 1].ok;
      tried++; if (ok) lastOk++;
      tal[d] = tal[d] || { n: 0, r: 0 }; tal[d].n++; if (ok) tal[d].r++;
    });
    notes.forEach(function (it) { if (it.status === "open") open++; if (it.status === "fixed") fixed++; if (it.bm) marked++; });
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Mock exam</span><h1>모의시험</h1>';
    h += '<p class="dek">' + POOL.length + "문항으로 시험을 봅니다" + (POOL.length < DATA.questions.length ? "(정답이나 보기가 없는 " + (DATA.questions.length - POOL.length) + "문항은 제외)" : "") + ". 한 문제를 풀 때마다 바로 채점하고 해설을 보여 줍니다. 시험이 끝나면 그 시험에서 틀린 문항과 책갈피한 문항이 모음으로 저장되고, 모든 모음은 <a href=\"#/notes\">오답·책갈피 노트</a>에 계속 쌓입니다.</p>";
    h += '<div class="stats"><span><b>' + list.length + "</b>회 응시</span><span><b>" + tried + "</b>/" + POOL.length + " 문항 풀어 봄</span><span><b>" + (tried ? pct(lastOk, tried) + "%" : "–") + "</b>마지막 시도 정답률</span><span><b>" + notes.length + "</b>노트 문항</span></div></header>";

    if (RUN) {
      var ra = RUN.qs.filter(function (n) { return n in RUN.ok; }).length;
      h += '<section class="xresume"><div><b>진행 중인 시험</b><span>' + modeName(RUN.mode) + " · " + esc(RUN.scope) + (RUN.of ? " · 이어 풀기" : "") + " · " + ra + "/" + RUN.qs.length + "문항 풀이 · " + fmtDur(RUN.el) + (RUN.paused ? " · 쉬는 중" : "") + '</span></div><a class="btn primary" href="#/exam/run" data-unpause>이어서 풀기</a></section>';
    }

    h += '<section class="xform" aria-labelledby="xf-h"><h2 id="xf-h">새 시험</h2>';
    h += '<fieldset><legend>출제 방식</legend><div class="xmodes">';
    h += xmode("type", "유형별로 이어서", "같은 개념 장의 문제를 모으고, 같은 출제 패턴 문제끼리 붙여서 냅니다.");
    h += xmode("random", "무작위", "범위 안의 문제를 섞어서 냅니다.");
    h += "</div></fieldset>";
    h += '<div class="xfield"><label for="x-scope">범위</label><select class="sel" id="x-scope">' + scopeOptions() + "</select></div>";
    h += '<fieldset><legend>문항 수</legend><div class="seg">' + COUNTS.map(function (c) { return '<label for="x-count-' + c + '"><input type="radio" name="x-count" id="x-count-' + c + '" value="' + c + '"' + (xform.count === c ? " checked" : "") + "><span>" + (c || "범위 전체") + "</span></label>"; }).join("") + "</div></fieldset>";
    h += '<div class="xchecks"><label for="x-fresh"><input type="checkbox" id="x-fresh"' + (xform.fresh ? " checked" : "") + "><span>아직 안 푼 문항부터<small>이전 시험에 나오지 않은 문항을 먼저 냅니다</small></span></label>";
    h += '<label for="x-shuffle"><input type="checkbox" id="x-shuffle"' + (xform.shuffle ? " checked" : "") + "><span>보기 순서 섞기<small>보기 위치로 외우지 않도록 순서를 바꿉니다</small></span></label></div>";
    h += '<div class="xstart"><button type="button" class="btn primary lg" id="x-start">시험 시작</button><span class="count" id="x-note"></span></div><p class="count">제한 시간은 없습니다. 푼 시간은 문항당 속도를 보려고 기록만 하며, 시험 중 ‘잠시 쉬기’(P 키)로 멈출 수 있습니다. 다른 탭에 가 있거나 3분 넘게 아무 조작이 없을 때도 세지 않습니다.</p></section>';

    h += '<section class="xnote"><div><h2>오답·책갈피 노트</h2><p>' + (notes.length ? "시험마다 만들어진 모음을 합친 노트입니다. 아직 못 맞힘 <b>" + open + "</b> · 다시 맞힘 <b>" + fixed + "</b> · 책갈피 <b>" + marked + "</b>" : "아직 비어 있습니다. 시험에서 틀리거나 책갈피한 문항이 여기에 쌓입니다.") + '</p></div><div class="frow"><a class="btn" href="#/notes">노트 열기</a>' + (notePool("open").length ? '<button type="button" class="btn primary" id="x-open">아직 못 맞힌 ' + notePool("open").length + "문항 다시 풀기</button>" : "") + "</div></section>";

    h += '<section class="qsec"><div class="qsec-head"><h2>시험 기록과 모음</h2><span class="count">' + list.length + "회 · 최근 순</span></div>";
    if (!list.length) h += '<div class="empty">아직 본 시험이 없습니다. 위에서 방식과 범위를 고르고 시작하세요. 끝난 시험은 여기에 쌓이고, 시험마다 오답·책갈피 모음이 만들어집니다.</div>';
    else {
      h += trendHtml(list);
      h += '<ol class="xhist">' + list.slice().reverse().map(function (s) {
        var r = sessionRight(s), w = s.qs.length - r, p = pct(r, s.qs.length);
        return '<li><a class="xh" href="#/exam/s/' + s.id + '"><span class="xh-date">' + fmtDate(s.t1) + '</span><span class="xh-what"><b>' + modeName(s.mode) + " · " + esc(s.scope) + "</b><small>" + s.qs.length + (s.total > s.qs.length ? "/" + s.total : "") + "문항 풀이 · " + fmtMin(s.el) + '</small></span><span class="xh-score"><b>' + p + '%</b><span class="meter"><i style="width:' + p + '%"></i></span><small>정답 ' + r + "/" + s.qs.length + '</small></span><span class="xh-set"><b>' + sessionSet(s).length + "</b>문항 모음<small>오답 " + w + " · 책갈피 " + (s.bm || []).length + "</small></span></a>" + (restLeft(s) ? '<div class="xh-cont"><span>' + restLeft(s) + "문항을 풀지 않고 끝냄</span>" + contButton(s) + "</div>" : "") + "</li>";
      }).join("") + "</ol>";
    }
    h += "</section>";

    if (tried) {
      DATA.domains.forEach(function (d) { if (tal[d.id]) tal[d.id].sub = "풀어 봄 " + tal[d.id].n + "/" + scopeOf("d:" + d.id).pool.length; });
      h += '<section class="qsec"><div class="qsec-head"><h2>' + esc(L.domain) + '별 실력</h2><span class="count">풀어 본 문항의 마지막 시도 기준</span></div><div class="xdoms">' + domRows(tal) + '</div><div class="legend"><span>막대 = 마지막 시도에서 맞힌 비율, 축 0–100%</span><span>숫자 = 맞힘 / 풀어 본 문항</span></div></section>';
    }

    h += '<section class="qsec"><div class="qsec-head"><h2>기록 보관</h2></div>' + (SYNC_URL
      ? '<p class="count" style="font-family:var(--f-body);font-size:var(--s-sm)">시험 기록, 책갈피, 확인 목록, 진행 중인 시험은 서버에 자동으로 저장되어 이 사이트를 여는 모든 기기(PC·휴대폰)에서 같이 보입니다. 오프라인일 때는 이 기기에 두었다가 연결되면 올립니다. 파일 저장은 따로 보관하고 싶을 때만 쓰면 됩니다.</p><p id="x-sync" class="sync" role="status"></p>'
      : '<p class="count" style="font-family:var(--f-body);font-size:var(--s-sm)">시험 기록과 책갈피는 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우거나 다른 브라우저·기기에서 열면 보이지 않으니, 가끔 파일로 저장해 두세요. 저장한 파일은 다른 곳에서 불러와 이어 쌓을 수 있습니다.</p>');
    h += '<div class="frow"><button type="button" class="btn" id="x-export">기록을 파일로 저장</button><button type="button" class="btn" id="x-import-btn">기록 파일 불러오기</button><input type="file" id="x-import" accept=".json,application/json" hidden><button type="button" class="btn" id="x-wipe">모든 기록 지우기</button></div><p class="count" id="x-msg" role="status"></p></section>';
    h += "</div>";
    $main.innerHTML = h;

    function upd() {
      var sc = scopeOf(xform.scope), size = sc.pool.length, N = xform.count ? Math.min(xform.count, size) : size;
      var fresh = sc.pool.filter(function (q) { return !at[q.n]; }).length;
      var btn = document.getElementById("x-start");
      btn.disabled = !N;
      btn.textContent = N ? "시험 시작 · " + N + "문항" : "범위에 문항이 없습니다";
      document.getElementById("x-note").textContent = "범위 " + size + "문항 · 아직 안 푼 문항 " + fresh + "개" + (RUN ? " · 진행 중인 시험은 푼 문항까지 채점해 기록에 남깁니다" : "");
      store.set("exam-form", xform);
    }
    document.querySelectorAll('input[name="x-mode"]').forEach(function (el) { el.addEventListener("change", function () { xform.mode = el.value; upd(); }); });
    document.querySelectorAll('input[name="x-count"]').forEach(function (el) { el.addEventListener("change", function () { xform.count = +el.value; upd(); }); });
    document.getElementById("x-scope").addEventListener("change", function (e) { xform.scope = e.target.value; upd(); });
    document.getElementById("x-fresh").addEventListener("change", function (e) { xform.fresh = e.target.checked; upd(); });
    document.getElementById("x-shuffle").addEventListener("change", function (e) { xform.shuffle = e.target.checked; upd(); });
    document.getElementById("x-start").addEventListener("click", function () {
      var sc = scopeOf(xform.scope);
      startExam({ mode: xform.mode, pool: sc.pool, label: sc.label, count: xform.count, shuffle: xform.shuffle, fresh: xform.fresh });
    });
    var xo = document.getElementById("x-open");
    if (xo) xo.addEventListener("click", function () { var sc = scopeOf("n:open"); startExam({ mode: xform.mode, pool: sc.pool, label: sc.label, count: 0, shuffle: xform.shuffle, fresh: false }); });
    bindData();
    upd();
    syncShow();
  }

  function bindData() {
    var msg = document.getElementById("x-msg");
    document.getElementById("x-export").addEventListener("click", function () {
      var d = new Date(), name = CFG.id + "-exam-records-" + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + ".json";
      var blob = new Blob([JSON.stringify({ app: CFG.id, v: 1, saved: d.toISOString(), exams: exams(), bm: bms() }, null, 1)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      msg.textContent = "시험 기록 " + exams().length + "개와 책갈피 " + Object.keys(bms()).length + "개를 " + name + " 파일로 저장했습니다.";
    });
    var file = document.getElementById("x-import");
    document.getElementById("x-import-btn").addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var d = null;
        try { d = JSON.parse(rd.result); } catch (e) { d = null; }
        file.value = "";
        if (!d || !Array.isArray(d.exams)) { msg.textContent = "시험 기록 파일이 아닙니다. ‘기록을 파일로 저장’으로 만든 .json 파일을 고르세요."; return; }
        var list = exams(), have = {}, add = 0, bmAdd = 0, b = bms();
        list.forEach(function (s) { have[s.id] = 1; });
        d.exams.forEach(function (s) {
          if (s && typeof s.id === "string" && Array.isArray(s.qs) && s.ok && typeof s.ok === "object" && !have[s.id]) { list.push(s); have[s.id] = 1; add++; }
        });
        list.sort(function (x, y) { return (x.t0 || 0) - (y.t0 || 0); });
        Object.keys(d.bm && typeof d.bm === "object" ? d.bm : {}).forEach(function (k) { if (Q[k] && !b[k]) { b[k] = +d.bm[k] || Date.now(); bmAdd++; } });
        if (!saveExams(list) || !store.set("bm", b)) { _bm = null; msg.textContent = "브라우저 저장 공간이 부족해 불러오지 못했습니다."; return; }
        viewExam(); railNotes();
        document.getElementById("x-msg").textContent = add + bmAdd ? "시험 기록 " + add + "개, 책갈피 " + bmAdd + "개를 불러와 합쳤습니다." : "새로 합칠 기록이 없습니다. 이미 모두 들어 있습니다.";
      };
      rd.readAsText(f);
    });
    var armed = false;
    document.getElementById("x-wipe").addEventListener("click", function (e) {
      if (!armed) { armed = true; e.currentTarget.textContent = "한 번 더 누르면 모두 지웁니다"; msg.textContent = "시험 기록, 진행 중인 시험, 책갈피가 모두 지워집니다. 먼저 파일로 저장해 두면 다시 불러올 수 있습니다."; return; }
      store.del("exams"); store.del("bm"); store.del("exam-run");
      _bm = null; RUN = null;
      viewExam(); railNotes();
      document.getElementById("x-msg").textContent = "모든 시험 기록과 책갈피를 지웠습니다.";
    });
  }

  /* exam runner */
  function viewRun() {
    if (!RUN) { location.replace("#/exam"); return; }
    curView = "run";
    lastInput = Date.now();
    renderRun();
    startTick();
  }
  function curKeys(r, n) { return r.ord && r.ord[n] ? r.ord[n].split("") : Object.keys(Q[n].opts); }
  function renderRun(nav) {
    var r = RUN;
    if (!r) return;
    if (r.paused) {
      $main.innerHTML = '<div class="page exam">' + xBar(r) + xPause(r) + '<p class="xkeys">키보드 · P 또는 Enter 이어서 풀기</p></div>';
      return;
    }
    var act = document.activeElement, was = act && act.dataset ? { x: act.dataset.x, k: act.dataset.k, id: act.id } : {};
    var ks = curKeys(r, r.qs[r.cur]), h = '<div class="page exam">' + xBar(r) + (xgrid ? xGrid(r) : "") + xQuestion(r);
    h += '<p class="xkeys">키보드 · ' + (ks.length ? "1–" + ks.length + " 또는 A–" + LET[ks.length - 1] + " 보기 선택 · " : "") + "Enter 정답 확인/다음 · ← → 이전/다음 · M 책갈피 · P 잠시 쉬기</p></div>";
    $main.innerHTML = h;
    var target = null;
    if (nav) { window.scrollTo(0, 0); target = document.getElementById("x-q"); }
    else if (was.id === "x-short") target = document.getElementById("x-short");
    else if (was.id === "x-go") target = document.getElementById("x-go");
    else if (was.x === "opt") target = $main.querySelector('[data-x="opt"][data-k="' + was.k + '"]');
    else if (was.x) target = $main.querySelector('[data-x="' + was.x + '"]');
    if (target && target.disabled) target = document.getElementById("x-go");
    if (target) target.focus({ preventScroll: true });
  }
  function xBar(r) {
    var n = r.qs.length, ans = 0, ok = 0;
    r.qs.forEach(function (m) { if (m in r.ok) { ans++; if (r.ok[m]) ok++; } });
    var h = '<div class="xbar"><div class="xbar-row">';
    h += '<span class="xb-mode">' + modeName(r.mode) + " · " + esc(r.scope) + (r.of ? " · 이어 풀기" : "") + (r.ord ? " · 보기 섞음" : "") + "</span>";
    h += '<span class="xb-pos"><b>' + (r.cur + 1) + "</b> / " + n + "</span>";
    h += '<span class="xb-score"><span class="ok">정답 ' + ok + '</span> · <span class="bad">오답 ' + (ans - ok) + "</span> · 남음 " + (n - ans) + "</span>";
    h += '<span class="xb-time' + (r.paused ? " stop" : "") + '" id="x-time" title="푼 시간 기록입니다. 제한 시간은 없습니다. 쉬는 동안, 다른 탭이나 화면에 있는 동안, 3분 넘게 아무 조작이 없을 때는 세지 않습니다.">' + timeTxt(r, false) + "</span>";
    h += '<span class="xb-btns">' + (r.paused ? '<button type="button" class="btn primary" data-x="pause">이어서 풀기</button>' : '<button type="button" class="btn" data-x="pause" title="시간을 멈추고 쉬기 (P)">잠시 쉬기</button><button type="button" class="btn" data-x="grid" aria-expanded="' + xgrid + '">문항표</button>') + '<button type="button" class="btn" data-x="end">끝내기</button></span></div>';
    h += '<div class="xtrack" aria-hidden="true">' + r.qs.map(function (m, i) { var c = (m in r.ok ? (r.ok[m] ? "ok" : "bad") : "") + (i === r.cur ? " cur" : ""); return c ? '<i class="' + c.trim() + '"></i>' : "<i></i>"; }).join("") + "</div>";
    if (xconfirm) {
      h += '<div class="xconfirm" role="alert"><span>' + (ans ? "안 푼 " + (n - ans) + "문항은 빼고 " + ans + "문항으로 채점합니다." : "푼 문항이 없어 기록을 남기지 않고 끝냅니다.") + '</span><button type="button" class="btn primary" data-x="finish">' + (ans ? "채점하기" : "끝내기") + '</button><button type="button" class="btn" data-x="cancel">계속 풀기</button></div>';
    }
    return h + "</div>";
  }
  function xGrid(r) {
    var b = bms();
    return '<nav class="xgrid" aria-label="문항표">' + r.qs.map(function (m, i) {
      var st = m in r.ok ? (r.ok[m] ? "ok" : "bad") : "";
      var c = [st, i === r.cur ? "cur" : "", b[m] ? "bmk" : ""].filter(Boolean).join(" ");
      return '<button type="button"' + (c ? ' class="' + c + '"' : "") + ' data-x="jump" data-i="' + i + '" aria-label="' + (i + 1) + "번 " + (st === "ok" ? "정답" : st === "bad" ? "오답" : "안 풂") + (b[m] ? ", 책갈피" : "") + '"' + (i === r.cur ? ' aria-current="true"' : "") + ">" + (i + 1) + "</button>";
    }).join("") + "</nav>";
  }
  function xQuestion(r) {
    var n = r.qs[r.cur], q = Q[n], a = q.a || {}, t = T[a.topic], done = n in r.ok;
    var mine = done ? (isShort(q) ? [r.pick[n]] : r.pick[n].split("")) : xsel, keys = curKeys(r, n), need = q.ans.length;
    var h = '<article class="xq" id="x-q" tabindex="-1" aria-labelledby="x-stem"><div class="xq-head"><span class="xq-no">문항 ' + (r.cur + 1) + "</span>";
    // The concept name is a hint, so it stays hidden until the answer is checked (both modes).
    if (t && done) {
      var same = r.qs.filter(function (m) { return Q[m].a.topic === a.topic; });
      h += '<span class="dom-tag" style="' + dvar(t.domain) + '"><i></i>' + esc(t.title) + (r.mode === "type" ? " <small>" + (same.indexOf(n) + 1) + "/" + same.length + "</small>" : "") + "</span>";
    }
    if (done) h += '<a class="q-no" href="#/q/' + n + '" title="문항 색인에서 보기">' + pad(n) + "</a>";
    h += bmBtn(n, true) + "</div>";
    h += '<p class="xq-stem" id="x-stem">' + esc(q.q) + "</p>" + qMedia(q);
    if (q.note) h += '<p class="note">' + esc(q.note) + "</p>";
    if (need > 1) h += '<p class="xq-need">정답 <b>' + need + "개</b>를 고르세요" + (done ? "" : " · " + mine.length + "/" + need + " 선택") + "</p>";
    if (isShort(q)) {
      h += '<div class="xshort"><label for="x-short">답 입력</label><input id="x-short" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(done ? r.pick[n] : xtext) + '"' + (done ? " disabled" : "") + "></div>";
    } else h += '<div class="xopts" role="group" aria-labelledby="x-stem">';
    keys.forEach(function (k, i) {
      var right = q.ans.indexOf(k) >= 0, picked = mine.indexOf(k) >= 0;
      var cls = "xopt" + (done ? (right ? " right" : picked ? " wrong" : " other") : picked ? " picked" : "");
      h += '<button type="button" class="' + cls + '" data-x="opt" data-k="' + k + '" aria-pressed="' + picked + '"' + (done ? " disabled" : "") + "><b>" + esc(lab(keys, i)) + "</b><span>" + optHtml(q, k);
      if (done) {
        if (right) h += '<em class="tick">✓ 정답' + (picked ? " · 내 선택" : "") + "</em>";
        else {
          if (picked) h += '<em class="mine-l">내 선택</em>';
          if (a.traps && a.traps[k]) h += '<em class="trap">' + esc(a.traps[k]) + "</em>";
        }
        if (r.ord) h += '<i class="xorig">원문 보기 ' + k + "</i>";
      }
      h += "</span></button>";
    });
    if (!isShort(q)) h += "</div>";
    var last = r.cur === r.qs.length - 1;
    h += '<div class="xact">';
    if (done) {
      var okNow = !!r.ok[n], disp = isShort(q) ? esc(ansTxt(q)) : q.ans.map(function (k) { return lab(keys, keys.indexOf(k)); }).sort().join(", ");
      h += '<p class="verdict ' + (okNow ? "ok" : "bad") + '" role="status">' + (okNow ? "정답" : "오답") + "<small>" + (okNow ? "" : "정답은 " + disp) + "</small></p>";
    }
    if (done && isShort(q) && !shortOk(q, r.pick[n])) h += '<button type="button" class="btn" data-x="mark">' + (r.ok[n] ? "다시 오답으로" : "맞은 걸로 처리") + "</button>";
    h += '<span class="sp"></span><button type="button" class="btn" data-x="prev"' + (r.cur ? "" : " disabled") + ">← 이전</button>";
    if (!done) {
      if (!last) h += '<button type="button" class="btn" data-x="next">건너뛰기</button>';
      h += '<button type="button" class="btn primary lg" id="x-go" data-x="go"' + ((isShort(q) ? xtext.trim() : mine.length === need) ? "" : " disabled") + ">정답 확인</button>";
    } else h += '<button type="button" class="btn primary lg" id="x-go" data-x="next">' + (last ? "채점하고 끝내기" : "다음 문제 →") + "</button>";
    h += "</div>";
    if (done) {
      h += '<section class="xexp" aria-label="해설">';
      if (a.title) h += '<p class="xexp-title">' + esc(a.title) + "</p>";
      if (a.signal) h += '<div class="q-sig"><span class="hl">' + esc(a.signal) + "</span></div>";
      if (a.why) h += '<p class="q-why">' + esc(a.why) + "</p>";
      if (a.concept) h += '<p class="q-concept">' + esc(a.concept) + "</p>";
      var cs = CUE_OF[n] || [];
      if (cs.length) h += '<div class="xcues"><span class="xlab">이 문제의 출제 패턴</span>' + cs.map(cueLine).join("") + "</div>";
      if (a.doubt) h += '<p class="q-doubt"><b>검토 메모</b> · ' + esc(a.doubt) + "</p>";
      if (q.exp) h += '<details class="xen"><summary>원문 해설' + (r.ord ? " (보기 기호는 원문 기준)" : "") + '</summary><p class="q-en">' + esc(q.exp) + "</p></details>";
      h += '<div class="q-foot">' + (t ? '<a class="chip" style="' + dvar(t.domain) + ';color:var(--dc)" href="#/t/' + t.id + '">' + esc(t.title) + " 장 읽기</a>" : "") + (a.services || []).map(function (s) { return '<span class="chip">' + esc(s) + "</span>"; }).join("") + "</div>";
      h += "</section>";
    }
    return h + "</article>";
  }
  function xPause(r) {
    var ans = r.qs.filter(function (m) { return m in r.ok; }).length;
    return '<section class="xpause" id="x-q" tabindex="-1" aria-labelledby="x-pause-h"><h2 id="x-pause-h">쉬는 중</h2>' +
      "<p>시간이 멈춰 있습니다. 지금까지 " + fmtMin(r.el) + " 동안 " + ans + "문항을 풀었고 " + (r.qs.length - ans) + "문항이 남았습니다.</p>" +
      '<button type="button" class="btn primary lg" id="x-resume" data-x="pause">이어서 풀기</button>' +
      '<p class="count">창을 닫아도 진행 상태는 남습니다. 다시 열면 <a href="#/exam">모의시험</a> 화면 맨 위의 ‘이어서 풀기’로 돌아옵니다.</p></section>';
  }
  var pauseY = 0;
  function xPauseSet(on) {
    var r = RUN;
    if (!r || !!r.paused === on) return;
    if (on) { pauseY = window.scrollY; r.paused = 1; xgrid = false; xconfirm = false; }
    else { delete r.paused; lastInput = Date.now(); }
    saveRun(); renderRun();
    if (on) { window.scrollTo(0, 0); document.getElementById("x-resume").focus({ preventScroll: true }); }
    else { window.scrollTo(0, pauseY); var q = document.getElementById("x-q"); if (q) q.focus({ preventScroll: true }); }
  }
  function xEnd() {
    var left = RUN.qs.filter(function (m) { return !(m in RUN.ok); }).length;
    if (!left) { xDo("finish"); return; }
    xconfirm = true; renderRun(); window.scrollTo(0, 0);
  }
  function xDo(x, ds) {
    var r = RUN;
    if (!r) return;
    ds = ds || {};
    if (x === "pause") { xPauseSet(!r.paused); return; }
    if (r.paused && x !== "end" && x !== "cancel" && x !== "finish") return;
    var n = r.qs[r.cur], q = Q[n], done = n in r.ok;
    if (x === "opt") {
      if (done) return;
      var i = xsel.indexOf(ds.k);
      if (q.ans.length === 1) xsel = [ds.k];
      else if (i >= 0) xsel.splice(i, 1);
      else { if (xsel.length >= q.ans.length) xsel.shift(); xsel.push(ds.k); }
      renderRun();
    } else if (x === "go") {
      if (done || (isShort(q) ? !xtext.trim() : xsel.length !== q.ans.length)) return;
      r.pick[n] = isShort(q) ? xtext.trim() : xsel.slice().sort().join("");
      r.ok[n] = (isShort(q) ? shortOk(q, r.pick[n]) : sameSet(r.pick[n], q.ans)) ? 1 : 0;
      xtext = "";
      saveRun(); renderRun();
    } else if (x === "mark") {
      if (!done || !isShort(q)) return;
      r.ok[n] = r.ok[n] ? 0 : 1; saveRun(); renderRun();
    } else if (x === "next") {
      if (r.cur < r.qs.length - 1) { r.cur++; xsel = []; xtext = ""; saveRun(); renderRun(true); } else xEnd();
    } else if (x === "prev") {
      if (r.cur > 0) { r.cur--; xsel = []; xtext = ""; saveRun(); renderRun(true); }
    } else if (x === "jump") {
      r.cur = Math.max(0, Math.min(+ds.i, r.qs.length - 1)); xsel = []; xtext = ""; saveRun(); renderRun(true);
    } else if (x === "grid") { xgrid = !xgrid; renderRun(); }
    else if (x === "end") xEnd();
    else if (x === "cancel") { xconfirm = false; renderRun(); }
    else if (x === "finish") { var s = finishRun(); location.hash = s ? "#/exam/s/" + s.id : "#/exam"; }
  }
  $main.addEventListener("click", function (e) {
    if (curView !== "run" || !RUN) return;
    var el = e.target.closest("[data-x]");
    if (el && !el.disabled) xDo(el.dataset.x, el.dataset);
  });
  $main.addEventListener("input", function (e) {
    if (e.target.id !== "x-short") return;
    xtext = e.target.value;
    document.getElementById("x-go").disabled = !xtext.trim();
  });
  document.addEventListener("keydown", function (e) {
    if (e.target.id === "x-short" && e.key === "Enter" && !e.isComposing && curView === "run") { e.preventDefault(); xDo("go"); return; }
    if (curView !== "run" || !RUN || e.ctrlKey || e.metaKey || e.altKey) return;
    var tg = e.target, tag = tg && tg.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    var r = RUN, n = r.qs[r.cur], keys = curKeys(r, n), m;
    if (e.code === "KeyP") { e.preventDefault(); xDo("pause"); return; }
    if (r.paused) {
      if (e.key === "Enter" && !(tg.closest && tg.closest("button, a, summary"))) { e.preventDefault(); xDo("pause"); }
      return;
    }
    if ((m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)) || (m = /^Key([A-J])$/.exec(e.code))) {
      var i = /\d/.test(m[1]) ? +m[1] - 1 : LET.indexOf(m[1]);
      if (keys[i] && !(n in r.ok)) { e.preventDefault(); xDo("opt", { k: keys[i] }); }
    } else if (e.key === "Enter") {
      if (tg.closest && tg.closest("button, a, summary")) return;
      e.preventDefault(); xDo(n in r.ok ? "next" : "go");
    } else if (e.key === "ArrowRight") { if (r.cur < r.qs.length - 1) { e.preventDefault(); xDo("next"); } }
    else if (e.key === "ArrowLeft") { e.preventDefault(); xDo("prev"); }
    else if (e.code === "KeyM") { e.preventDefault(); setBm(n, !isBm(n)); renderRun(); }
  });

  /* one exam's result + collection */
  function viewSession(id) {
    curView = "session";
    var list = exams(), s = null;
    list.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) {
      $main.innerHTML = '<div class="page"><header class="ph"><span class="eyebrow">Exam result</span><h1>시험 기록을 찾을 수 없습니다</h1><p class="dek">지워진 기록이거나 다른 브라우저에서 본 시험입니다. <a href="#/exam">모의시험</a>에서 기록 목록을 확인하세요.</p></header></div>';
      return;
    }
    var r = 0, tal = {}, wt = {}, tot = s.qs.length;
    s.qs.forEach(function (n) {
      var q = Q[n]; if (!q || !T[q.a.topic]) return;
      var t = T[q.a.topic], ok = !!s.ok[n];
      if (ok) r++;
      tal[t.domain] = tal[t.domain] || { n: 0, r: 0 }; tal[t.domain].n++; if (ok) tal[t.domain].r++;
      wt[t.id] = wt[t.id] || { w: 0, n: 0 }; wt[t.id].n++; if (!ok) wt[t.id].w++;
    });
    var set = sessionSet(s), bN = (s.bm || []).length;
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Exam result · ' + fmtDate(s.t1) + "</span><h1>시험 결과</h1>";
    if (xnotice) { h += '<p class="note">' + esc(xnotice) + "</p>"; xnotice = ""; }
    h += '<div class="xres"><div class="xbig">' + pct(r, tot) + '<small>%</small></div><div class="xres-meta"><b>정답 ' + r + " / 푼 문항 " + tot + "</b>";
    if (CFG.passPercent) h += '<span class="' + (pct(r, tot) >= CFG.passPercent ? "xpass" : "xfail") + '">합격 기준 ' + CFG.passPercent + "% " + (pct(r, tot) >= CFG.passPercent ? "이상입니다" : "미만입니다") + "</span>";
    if (restLeft(s)) h += "<span>출제 " + s.total + "문항 중 " + restLeft(s) + "문항은 풀지 않고 끝냄</span>";
    h += "<span>" + modeName(s.mode) + " · " + esc(s.scope) + (s.shuffle ? " · 보기 섞음" : "") + "</span>";
    h += "<span>푼 시간 " + fmtMin(s.el) + (tot && s.el ? " · 문항당 평균 " + Math.round(s.el / tot / 1000) + "초" : "") + "</span></div></div></header>";

    if (restLeft(s)) {
      h += '<div class="xcont">' + contButton(s, true) + '<span class="count">남은 문항을 풀고 끝내면 이 기록의 점수와 모음이 바뀝니다. 이미 푼 문항은 그대로 둡니다.' +
        (Array.isArray(s.rest) ? "" : " 이 기록은 남은 문항 목록을 저장하기 전에 끝낸 시험이라, 같은 범위에서 이 시험에 없던 문항으로 남은 수만큼 채웁니다.") + "</span></div>";
    }
    h += '<section class="qsec"><div class="qsec-head"><h2>' + esc(L.domain) + '별 정답률</h2><span class="count">이 시험 기준</span></div><div class="xdoms">' + domRows(tal) + '</div><div class="legend"><span>막대 = 맞힌 비율, 축 0–100%</span><span>숫자 = 맞힘 / 푼 문항</span></div></section>';
    var weak = Object.keys(wt).filter(function (k) { return wt[k].w; }).sort(function (a, b) { return wt[b].w - wt[a].w || T[a].idx - T[b].idx; });
    if (weak.length) {
      h += '<section class="qsec"><div class="qsec-head"><h2>다시 읽을 개념 장</h2><span class="count">오답이 나온 장 · 오답 많은 순</span></div><ul class="xweak">';
      h += weak.map(function (k) { return '<li style="' + dvar(T[k].domain) + '"><a href="#/t/' + k + '"><i></i>' + esc(T[k].title) + "</a><span>오답 " + wt[k].w + " / " + wt[k].n + "</span></li>"; }).join("") + "</ul></section>";
    }

    h += '<section class="qsec"><div class="qsec-head"><h2>이번 시험의 오답·책갈피 모음</h2><span class="count">' + set.length + "문항 · 오답 " + (tot - r) + " · 책갈피 " + bN + "</span></div>";
    if (set.length) {
      h += '<div class="frow"><button type="button" class="btn primary" data-retake="type">이 모음 유형별로 다시 풀기</button><button type="button" class="btn" data-retake="random">섞어서 다시 풀기</button><span class="count">이 모음은 <a href="#/notes">오답·책갈피 노트</a>에도 합쳐져 있습니다</span></div>';
      h += '<div class="qlist">' + set.map(function (n) { return noteCard({ q: Q[n] }, { ok: n in s.ok ? !!s.ok[n] : null, pick: (s.pick || {})[n] || "" }); }).join("") + "</div>";
    } else h += '<div class="empty">틀린 문항도 책갈피한 문항도 없습니다.</div>';
    h += "</section>";
    h += '<nav class="pager" aria-label="시험 기록"><a href="#/exam"><small>← 모의시험</small>기록 목록과 새 시험</a><button type="button" class="btn" id="x-del">이 기록 지우기</button></nav></div>';
    $main.innerHTML = h;

    $main.querySelectorAll("[data-retake]").forEach(function (b) {
      b.addEventListener("click", function () {
        var pool = set.map(function (n) { return Q[n]; }).filter(function (q) { return INPOOL[q.n]; });
        startExam({ mode: b.dataset.retake, pool: pool, label: "모음 다시 풀기 · " + fmtDate(s.t1), count: 0, shuffle: xform.shuffle, fresh: false });
      });
    });
    var armed = false;
    document.getElementById("x-del").addEventListener("click", function (e) {
      if (!armed) { armed = true; e.currentTarget.textContent = "한 번 더 누르면 이 기록을 지웁니다"; return; }
      saveExams(exams().filter(function (x) { return x.id !== s.id; }));
      railNotes();
      location.hash = "#/exam";
    });
  }

  /* accumulated wrong + bookmark notebook */
  var nstate = { f: "all", domain: "", sort: "wrong" };
  function viewNotes() {
    curView = "notes";
    var items = noteItems(), list = exams(), c = { open: 0, fixed: 0, bm: 0, mark: 0 };
    items.forEach(function (it) { c[it.status]++; if (it.bm) c.mark++; });
    var h = '<div class="page">';
    h += '<header class="ph"><span class="eyebrow">Wrong-answer notebook</span><h1>오답·책갈피 노트</h1>';
    h += '<p class="dek">모의시험 ' + list.length + "회에서 틀린 문항과 책갈피한 문항을 모두 모았습니다. 시험을 볼 때마다 그 시험의 모음이 여기에 더해집니다. 나중 시험에서 맞히면 ‘다시 맞힘’으로 바뀌고, 마지막 시도가 오답이면 ‘아직 못 맞힘’에 남습니다. 시험별 모음은 <a href=\"#/exam\">모의시험</a>의 기록 목록에서 봅니다.</p>";
    h += '<div class="stats"><span><b>' + items.length + "</b>노트 문항</span><span><b>" + c.open + "</b>아직 못 맞힘</span><span><b>" + c.fixed + "</b>다시 맞힘</span><span><b>" + c.mark + "</b>책갈피</span></div></header>";
    if (!items.length) {
      $main.innerHTML = h + '<div class="empty">노트가 비어 있습니다. <a href="#/exam">모의시험</a>을 보면 틀린 문항이 여기에 쌓이고, 문항 카드의 책갈피 단추를 누르면 바로 추가됩니다.</div></div>';
      return;
    }
    if (nstate.domain && !D[nstate.domain]) nstate.domain = "";
    h += '<div class="filters"><div class="frow" role="group" aria-label="상태">' + [["all", "전체", items.length], ["open", "아직 못 맞힘", c.open], ["fixed", "다시 맞힘", c.fixed], ["mark", "책갈피", c.mark]].map(function (f) {
      return '<button type="button" class="chip" data-nf="' + f[0] + '" aria-pressed="' + (nstate.f === f[0]) + '">' + f[1] + " " + f[2] + "</button>";
    }).join("") + "</div>";
    h += '<div class="frow"><select class="sel" id="n-domain" aria-label="' + esc(L.domain) + '"><option value="">모든 ' + esc(L.domain) + '</option>' + DATA.domains.map(function (d) { return '<option value="' + d.id + '"' + (nstate.domain === d.id ? " selected" : "") + ">" + d.no + ". " + esc(d.title) + "</option>"; }).join("") + "</select>";
    h += '<select class="sel" id="n-sort" aria-label="정렬">' + [["wrong", "많이 틀린 순"], ["recent", "최근 순"], ["num", "번호순"]].map(function (o) { return '<option value="' + o[0] + '"' + (nstate.sort === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>";
    h += '<span class="count" id="n-count"></span></div>';
    h += '<div class="frow"><button type="button" class="btn primary" data-nretake="type">이 목록 유형별로 풀기</button><button type="button" class="btn" data-nretake="random">섞어서 풀기</button></div></div>';
    h += '<div class="qlist" id="n-list"></div></div>';
    $main.innerHTML = h;
    var cur = [];
    function apply() {
      cur = items.filter(function (it) {
        if (nstate.f === "mark" ? !it.bm : nstate.f !== "all" && it.status !== nstate.f) return false;
        return !nstate.domain || T[it.q.a.topic].domain === nstate.domain;
      });
      cur.sort(function (x, y) {
        if (nstate.sort === "num") return x.n - y.n;
        if (nstate.sort === "recent") return y.t - x.t || x.n - y.n;
        return y.wrong - x.wrong || (x.status === "open" ? 0 : 1) - (y.status === "open" ? 0 : 1) || x.n - y.n;
      });
      var playable = cur.filter(function (it) { return INPOOL[it.n]; }).length;
      document.getElementById("n-count").textContent = cur.length + "문항";
      $main.querySelectorAll("[data-nretake]").forEach(function (b) { b.disabled = !playable; });
      document.getElementById("n-list").innerHTML = cur.length ? cur.map(function (it) { return noteCard(it); }).join("") : '<div class="empty">이 조건에 맞는 문항이 없습니다. 필터를 바꿔 보세요.</div>';
    }
    $main.querySelectorAll("[data-nf]").forEach(function (b) {
      b.addEventListener("click", function () {
        nstate.f = b.dataset.nf;
        $main.querySelectorAll("[data-nf]").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        apply();
      });
    });
    document.getElementById("n-domain").addEventListener("change", function (e) { nstate.domain = e.target.value; apply(); });
    document.getElementById("n-sort").addEventListener("change", function (e) { nstate.sort = e.target.value; apply(); });
    $main.querySelectorAll("[data-nretake]").forEach(function (b) {
      b.addEventListener("click", function () {
        var label = { all: "노트 전체", open: "노트 · 아직 못 맞힘", fixed: "노트 · 다시 맞힘", mark: "노트 · 책갈피" }[nstate.f] + (nstate.domain ? " · " + L.domain + " " + D[nstate.domain].no : "");
        startExam({ mode: b.dataset.nretake, pool: cur.map(function (it) { return it.q; }).filter(function (q) { return INPOOL[q.n]; }), label: label, count: 0, shuffle: xform.shuffle, fresh: false });
      });
    });
    apply();
  }

  document.addEventListener("click", function (e) {
    if (RUN && RUN.paused && e.target.closest && e.target.closest("[data-unpause]")) { delete RUN.paused; saveRun(); }
    var b = e.target.closest && e.target.closest("[data-bm]");
    if (b) { setBm(+b.dataset.bm, b.getAttribute("aria-pressed") !== "true"); if (curView === "run") renderRun(); return; }
    var ct = e.target.closest && e.target.closest("[data-cont]");
    if (ct) { continueExam(ct.dataset.cont); return; }
    var s = e.target.closest && e.target.closest("[data-start-topic]");
    if (s) { var sc = scopeOf("t:" + s.dataset.startTopic); startExam({ mode: "type", pool: sc.pool, label: sc.label, count: 0, shuffle: xform.shuffle, fresh: false }); }
  });

  /* ---------- sync: one record set shared by every device that opens the hosted site ----------
     Each record is a document: exam:<id> (a finished exam), bm:<n> (a bookmark), check:<tid> (a checklist),
     run (the exam in progress). Local edits are noted as "dirty" with their time; a sync pushes them and pulls
     everything the server changed since the last cursor. The newest edit wins; deletions are kept as empty docs. */
  var sync = { st: null, timer: null, first: 0, busy: false, again: false, err: "" };
  function syncSt() {
    if (!sync.st) {
      var v = store.get("sync");
      sync.st = v && typeof v === "object" && v.dirty && typeof v.dirty === "object" ? v : { cursor: 0, dirty: {}, init: false, at: 0 };
    }
    return sync.st;
  }
  function syncSave() { try { localStorage.setItem(SP + "sync", JSON.stringify(syncSt())); } catch (e) { /* storage full */ } }
  function syncNote(k, prev, next) {
    var d = {}, onlyRun = k === "exam-run";
    if (k === "exams") {
      var a = {}, b = {}, sig = function (s) { return [s.t1, s.qs && s.qs.length, s.rest ? s.rest.length : 0].join("|"); };
      (Array.isArray(prev) ? prev : []).forEach(function (s) { if (s && s.id) a[s.id] = sig(s); });
      (Array.isArray(next) ? next : []).forEach(function (s) { if (s && s.id) b[s.id] = sig(s); });
      Object.keys(a).forEach(function (id) { if (!(id in b)) d["exam:" + id] = 1; });
      Object.keys(b).forEach(function (id) { if (a[id] !== b[id]) d["exam:" + id] = 1; });
    } else if (k === "bm") {
      var p = prev || {}, n = next || {};
      Object.keys(p).forEach(function (q) { if (!(q in n)) d["bm:" + q] = 1; });
      Object.keys(n).forEach(function (q) { if (p[q] !== n[q]) d["bm:" + q] = 1; });
    } else if (onlyRun) {
      // Clock-only saves (every few seconds, and on closing the page) are not edits; the time rides along with the next real change.
      if (runSig(prev) !== runSig(next)) d.run = 1;
    } else if (JSON.stringify(prev || {}) !== JSON.stringify(next || {})) d[k] = 1;
    var keys = Object.keys(d);
    if (!keys.length) return;
    var st = syncSt(), now = Date.now();
    keys.forEach(function (key) { st.dirty[key] = now; });
    syncSave();
    // Moving through a running exam is batched a little; bookmarks and finished exams go up quickly.
    syncSoon(onlyRun ? 5000 : 1500);
  }
  function runSig(r) { return r && r.qs ? JSON.stringify([r.id, r.qs, r.pick, r.ok, r.cur, r.ord || null, r.paused || 0]) : ""; }
  function finishedId(id) { return exams().some(function (s) { return s.id === id; }); }
  function docVal(k) {
    if (k === "run") { var r = store.get("exam-run"); return r && Array.isArray(r.qs) && !finishedId(r.id) ? r : null; }
    if (k.indexOf("exam:") === 0) { var id = k.slice(5), l = exams(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
    if (k.indexOf("bm:") === 0) return bms()[k.slice(3)] || null;
    return store.get(k);
  }
  function docApply(k, v) {
    syncApplying = true;
    try {
      if (k === "run") {
        if (v && (typeof v !== "object" || !Array.isArray(v.qs) || finishedId(v.id))) v = null;
        if (v) {
          store.set("exam-run", v);
          RUN = loadRun();
          if (curView === "run") { xsel = []; xtext = ""; renderRun(); }
        } else {
          store.del("exam-run");
          if (RUN) {
            var here = curView === "run";
            RUN = null; stopTick();
            if (here) { xnotice = "다른 기기에서 이 시험을 끝냈거나 지웠습니다."; location.hash = "#/exam"; }
          }
        }
      } else if (k.indexOf("exam:") === 0) {
        var id = k.slice(5), list = exams().filter(function (s) { return s.id !== id; });
        if (v && typeof v === "object" && Array.isArray(v.qs)) {
          list.push(v);
          list.sort(function (x, y) { return (x.t0 || 0) - (y.t0 || 0); });
        }
        saveExams(list);
        if (v && RUN && (RUN.id === id || RUN.of === id)) {
          // This exam was finished on another device: show its result instead of the stale copy.
          var wasHere = curView === "run";
          RUN = null; stopTick(); store.del("exam-run");
          if (wasHere) { xnotice = "다른 기기에서 끝낸 시험입니다."; location.hash = "#/exam/s/" + id; }
        }
      } else if (k.indexOf("bm:") === 0) {
        var b = bms();
        if (v) b[k.slice(3)] = v; else delete b[k.slice(3)];
        store.set("bm", b);
      } else if (k.indexOf("check:") === 0) {
        if (v && typeof v === "object") store.set(k, v); else store.del(k);
      }
    } finally { syncApplying = false; }
  }
  // First sync on this device: offer everything it already has. Its old checklists yield to the server's.
  function syncSeed(st) {
    exams().forEach(function (s) { if (s && s.id) st.dirty["exam:" + s.id] = st.dirty["exam:" + s.id] || s.t1 || s.t0 || 1; });
    var b = bms();
    Object.keys(b).forEach(function (n) { st.dirty["bm:" + n] = st.dirty["bm:" + n] || +b[n] || 1; });
    DATA.topics.forEach(function (t) { var c = store.get("check:" + t.id); if (c && Object.keys(c).length) st.dirty["check:" + t.id] = st.dirty["check:" + t.id] || 1; });
    if (RUN) st.dirty.run = st.dirty.run || Date.now();
    st.init = true;
  }
  function syncSoon(ms) {
    if (!SYNC_URL) return;
    var now = Date.now();
    if (!sync.first) sync.first = now;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(syncNow, Math.max(0, Math.min(ms == null ? 1500 : ms, sync.first + 15000 - now)));
  }
  function syncNow(leaving) {
    if (!SYNC_URL) return;
    clearTimeout(sync.timer); sync.first = 0;
    if (sync.busy) { sync.again = true; return; }
    var st = syncSt();
    if (!st.init) { syncSeed(st); syncSave(); }
    var sent = {}, changes = Object.keys(st.dirty).slice(0, 400).map(function (k) {
      sent[k] = st.dirty[k];
      return { k: k, v: docVal(k), t: st.dirty[k] };
    });
    var body = JSON.stringify({ since: st.cursor || 0, changes: changes });
    sync.busy = true; syncShow();
    fetch(SYNC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, credentials: "same-origin", keepalive: !!leaving && body.length < 60000 })
      .then(function (res) {
        if (res.status === 401) throw new Error("auth");
        if (!res.ok) throw new Error("http " + res.status);
        return res.json();
      })
      .then(function (d) {
        st = syncSt();
        Object.keys(sent).forEach(function (k) { if (st.dirty[k] === sent[k]) delete st.dirty[k]; });
        if (d.reset) { st.cursor = 0; st.init = false; sync.again = true; syncSave(); return; }
        var touched = false;
        // Finished exams first, so a runner whose exam was finished elsewhere can jump to that result.
        (d.docs || []).slice().sort(function (x, y) { return (x.k === "run") - (y.k === "run"); }).forEach(function (doc) {
          if (sent[doc.k] === doc.t) return; // our own change coming back
          if (st.dirty[doc.k] && st.dirty[doc.k] > doc.t) return; // a newer local edit is waiting to go up
          var v = null;
          try { v = doc.v == null ? null : JSON.parse(doc.v); } catch (e) { return; }
          docApply(doc.k, v); touched = true;
        });
        st.cursor = d.cursor || st.cursor; st.at = Date.now(); sync.err = "";
        syncSave();
        if (d.more || Object.keys(st.dirty).length) sync.again = true;
        if (touched) syncRefresh();
      })
      .catch(function (e) {
        sync.err = e && e.message === "auth" ? "auth" : navigator.onLine === false ? "offline" : "error";
      })
      .then(function () {
        sync.busy = false; syncShow();
        if (sync.err) { if (sync.err !== "auth" && Object.keys(syncSt().dirty).length) syncSoon(30000); }
        else if (sync.again) { sync.again = false; syncSoon(300); }
      });
  }
  // Redraw record pages after changes arrived from another device; the runner redraws itself in docApply.
  function syncRefresh() {
    railNotes();
    if (curView === "exam" || curView === "notes" || curView === "session") {
      var y = window.scrollY;
      route();
      window.scrollTo(0, y);
    }
  }
  function syncShow() {
    var el = document.getElementById("x-sync");
    if (!el) return;
    var st = syncSt(), wait = Object.keys(st.dirty).length;
    el.className = "sync" + (sync.err ? " bad" : "");
    el.textContent = sync.busy ? "서버와 맞추는 중…"
      : sync.err === "auth" ? "로그인이 풀려 서버에 저장하지 못했습니다. 페이지를 새로 고쳐 비밀번호를 다시 입력하세요."
      : sync.err === "offline" ? "오프라인입니다. 이 기기에 저장해 두었다가 연결되면 서버에 올립니다" + (wait ? " (대기 " + wait + "건)." : ".")
      : sync.err ? "서버와 맞추지 못했습니다. 30초 뒤 다시 시도합니다" + (wait ? " (대기 " + wait + "건)." : ".")
      : st.at ? "서버에 저장됨 · 마지막 확인 " + fmtDate(st.at) + (wait ? " · 올릴 변경 " + wait + "건" : "")
      : "서버와 처음 맞추는 중…";
  }
  if (SYNC_URL) {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") syncSoon(0);
      else if (Object.keys(syncSt().dirty).length) syncNow(true);
    });
    window.addEventListener("online", function () { syncSoon(0); });
    setInterval(function () { if (document.visibilityState === "visible" && !sync.busy) syncNow(); }, 60000);
  }

  /* ---------- router ---------- */
  function route() {
    var raw = location.hash.replace(/^#/, "") || "/";
    var parts = raw.split("?"), path = parts[0], params = {};
    (parts[1] || "").split("&").forEach(function (kv) { if (kv) { var p = kv.split("="); params[p[0]] = decodeURIComponent(p[1] || ""); } });
    var m;
    stopTick(); curView = "";
    if ((m = path.match(/^\/t\/([\w-]+)$/))) { viewTopic(m[1]); markRail(path); document.title = (T[m[1]] ? T[m[1]].title + " · " : "") + CFG.title; }
    else if ((m = path.match(/^\/q\/(\d+)$/))) {
      var n = +m[1]; qstate.text = String(n); qstate.domain = ""; qstate.topic = ""; qstate.multi = false;
      viewExplorer({}, n); markRail("/q"); document.title = pad(n) + " · " + CFG.title;
    }
    else if (path === "/q") { viewExplorer(params); markRail("/q"); document.title = "문항 색인 · " + CFG.title; }
    else if (path === "/cues") { viewCues(); markRail("/cues"); document.title = "패턴 암기 노트 · " + CFG.title; }
    else if (path === "/exam") { viewExam(); markRail("/exam"); document.title = "모의시험 · " + CFG.title; }
    else if (path === "/exam/run") { viewRun(); markRail("/exam"); document.title = "시험 중 · " + CFG.title; }
    else if ((m = path.match(/^\/exam\/s\/([\w-]+)$/))) { viewSession(m[1]); markRail("/exam"); document.title = "시험 결과 · " + CFG.title; }
    else if (path === "/notes") { viewNotes(); markRail("/notes"); document.title = "오답·책갈피 노트 · " + CFG.title; }
    else if (path === "/review") { viewReview(); markRail("/review"); document.title = "핵심 규칙 모음 · " + CFG.title; }
    else { $main.innerHTML = viewHome(); markRail("/"); document.title = CFG.title; }
    railNotes();
    closeRail();
    window.scrollTo(0, 0);
  }

  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el.matches && el.matches("input[data-topic]")) {
      var c = checks(el.dataset.topic); c[el.dataset.i] = el.checked; store.set("check:" + el.dataset.topic, c);
    }
  });

  var rail = document.querySelector(".rail"), scrim = document.querySelector(".scrim");
  function closeRail() { rail.classList.remove("open"); scrim.hidden = true; document.getElementById("menu-btn").setAttribute("aria-expanded", "false"); }
  document.getElementById("menu-btn").addEventListener("click", function () { rail.classList.add("open"); scrim.hidden = false; this.setAttribute("aria-expanded", "true"); });
  scrim.addEventListener("click", closeRail);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeRail(); });

  buildRail();
  RUN = loadRun();
  railNotes();
  window.addEventListener("hashchange", route);
  route();
  if (SYNC_URL) syncNow();
})();
