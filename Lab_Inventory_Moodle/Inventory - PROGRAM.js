/* Digital Factory Lab – Lab inventory PROGRAM. © Dr. Kannan Peesapati
   This is the Custom JavaScript of the "Inventory" database. The lab booking databases and the
   "Inventory access" database only carry a 3-line script that loads this program (js.php?d=INVENTORY_DB),
   so every change is made in ONE place.
   Pages:  Inventory (all items of all labs, availability, Book) · Lab bookings (one database per lab:
   list, approve/reject, booking form) · Inventory access (lab access, expensive items, approvals). */
(function () {
  "use strict";
  /* ====================== SETTINGS (change only here) ====================== */
  var INVENTORY_DB = 0;                       // d= of the "Inventory" database (this one)
  var ADMIN_DB = 0;                           // d= of the "Inventory access" database
  var LAB_DBS = { "F5.31": 0, "C1.01": 0 };   // lab room (as in the items' Lab field; spaces/case don't matter) → d= of its "Inventory list" database
  var LAB_NAMES = { "F5.31": "Automation Lab", "C1.01": "Digital Factory Lab" };   // shown as "F5.31 | Automation Lab"
  var OPEN = 8, CLOSE = 18;                   // hours offered for hourly bookings
  var DAYS = [1, 2, 3, 4, 5, 6];              // days a booking may start or end on, 1 = Monday
  var MAX_DAYS = 14;                          // longest booking in days
  var LEADER_GROUP = "Lab Leaders";           // Competence Field Leaders are in this Moodle group (or have the role below)
  var LEADER_ROLE = /head of competence/i;
  var SUPERVISOR_ROLE = /tutor/i;             // lab supervisors: this role AND member of the group "Lab: <lab>"
  var LAB_GROUP = "Lab: ";
  var SEND_MESSAGES = true;                   // Moodle message (and e-mail, per user settings) to the lab supervisors and the student
  /* ========================================================================== */

  var LABS = Object.keys(LAB_DBS);
  function labKey(s) { return String(s || "").replace(/\s+/g, "").toUpperCase(); }
  function canonLab(s) { var k = labKey(s); for (var i = 0; i < LABS.length; i++) { if (labKey(LABS[i]) === k) { return LABS[i]; } } return String(s || "").trim(); }
  function labTitle(l) { return l + (LAB_NAMES[l] ? " | " + LAB_NAMES[l] : ""); }
  var CFG = window.INV || {}, PAGE = CFG.page || "items", HERE_LAB = canonLab(CFG.lab || "");

  /* ---------------- small helpers ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function txt(e) { return e ? (e.textContent || "").replace(/\s+/g, " ").trim() : ""; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function param(n) { var m = location.search.match(new RegExp("[?&]" + n + "=([^&]*)")); return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : ""; }
  function selfQuery() { var d = param("d"), id = param("id"); if (d) { return "d=" + d; } if (id) { return "id=" + id; } var h = $('input[name="d"]'); return h ? "d=" + h.value : ""; }
  function wwwroot() { return (window.M && M.cfg && M.cfg.wwwroot) || ""; }
  function courseId() { return (document.body.className.match(/\bcourse-(\d+)\b/) || [])[1] || (window.M && M.cfg && M.cfg.courseId) || ""; }
  function myId() { var el = $("[data-userid]"); return el ? +el.getAttribute("data-userid") || 0 : 0; }
  function getDoc(url) {
    return fetch(url, { credentials: "same-origin" }).then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.text(); })
      .then(function (h) { return new DOMParser().parseFromString(h, "text/html"); });
  }
  function dbPage(d) { return getDoc(wwwroot() + "/mod/data/view.php?d=" + d + "&perpage=5000"); }
  function hh(h) { return ("0" + h).slice(-2) + ":00"; }
  function pad(n) { return ("0" + n).slice(-2); }
  function iso(y, m, d) { return y + "-" + pad(m) + "-" + pad(d); }
  function today() { var t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  function dow(s) { var p = s.split("-"); var w = new Date(+p[0], +p[1] - 1, +p[2]).getDay(); return w === 0 ? 7 : w; }
  function addDays(s, n) { var p = s.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  function dayDiff(a, b) { var p = a.split("-"), q = b.split("-"); return Math.round((Date.UTC(+q[0], +q[1] - 1, +q[2]) - Date.UTC(+p[0], +p[1] - 1, +p[2])) / 864e5); }
  var WD = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  function nice(s) { if (!s) { return ""; } var p = s.split("-"); return WD[dow(s)] + " " + p[2] + "." + p[1] + "."; }
  var MON = { jan: 1, feb: 2, mar: 3, "mär": 3, mrz: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
  function parseDay(t) {             // Moodle shows dates as "4 December 2026", "4. Dezember 2026", "04.12.2026" …
    t = norm(t); var m;
    if ((m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) { return iso(+m[1], +m[2], +m[3]); }
    if ((m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/))) { return iso(+m[3], +m[2], +m[1]); }
    if ((m = t.match(/(\d{1,2})\.?\s*([a-zäöü]{3})[a-zäöü]*\.?,?\s*(\d{4})/)) && MON[m[2]]) { return iso(+m[3], MON[m[2]], +m[1]); }
    if ((m = t.match(/([a-zäöü]{3})[a-zäöü]*\.?\s+(\d{1,2}),?\s*(\d{4})/)) && MON[m[1]]) { return iso(+m[3], MON[m[1]], +m[2]); }
    return "";
  }
  function hourOf(t) { var m = String(t || "").match(/(\d{1,2}):\d{2}/); return m ? +m[1] : null; }   // "Whole day" → null
  function hIndex(day, h) { var p = day.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 36e5 + h; }
  function idFromLink(a) { var m = a && (a.getAttribute("href") || "").match(/[?&]id=(\d+)/); return m ? +m[1] : 0; }
  function personOf(s) { var m = String(s || "").match(/^(.*?)\s*\(id\s*(\d+)\)\s*$/); return m ? { name: m[1].trim(), id: +m[2] } : { name: String(s || "").trim(), id: 0 }; }
  function same(a, b) { return !!a && !!b && ((a.id && b.id) ? a.id === b.id : norm(a.name) === norm(b.name)); }

  /* ---------------- styles ---------------- */
  var css = document.createElement("style");
  css.textContent = [
    ".inv-raw,.lb-raw,.ia-raw{display:none!important}",
    ".iv{--iv-a:#1d4e89;--iv-ok:#2e7d4f;--iv-warn:#a86a00;--iv-bad:#b3261e;--iv-line:#d9e0e8;--iv-muted:#5b6775;font-size:15px;color:#1b2430}",
    ".iv h2{font-size:1.5rem;margin:0 0 4px}.iv .iv-sub{color:var(--iv-muted);margin:0 0 14px}",
    ".iv-bar{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:flex-end;margin:0 0 14px}",
    ".iv-bar label{display:flex;flex-direction:column;font-size:.8rem;color:var(--iv-muted);gap:3px}",
    ".iv-bar input,.iv-bar select{min-height:36px;padding:4px 8px;border:1px solid #b9c3cf;border-radius:6px;font-size:.95rem;background:#fff}",
    ".iv-btns{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}",
    ".iv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}",
    ".iv-card{border:1px solid var(--iv-line);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:6px;background:#fff}",
    ".iv-card img{width:100%;height:140px;object-fit:contain;background:#f4f6f8;border-radius:8px}",
    ".iv-name{font-weight:700;font-size:1.05rem}.iv-meta{color:var(--iv-muted);font-size:.85rem}",
    ".iv-badge{display:inline-block;border-radius:999px;padding:2px 10px;font-size:.78rem;font-weight:600;margin-right:4px}",
    ".iv-b-lab{background:#e8eff8;color:#1d4e89}.iv-b-exp{background:#fdf0d5;color:#7a4b00}.iv-b-ok{background:#e3f3e8;color:#1e5b35}",
    ".iv-b-pend{background:#fff1cc;color:#6b4a00}.iv-b-bad{background:#fbe3e1;color:#8a1c16}.iv-b-gray{background:#eef1f4;color:#46505c}",
    ".iv-avail{font-weight:600}.iv-avail.none{color:var(--iv-bad)}.iv-note{font-size:.85rem;color:var(--iv-muted)}",
    ".iv-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}.iv-tabs button{border:1px solid #b9c3cf;background:#fff;border-radius:999px;padding:5px 14px;cursor:pointer}",
    ".iv-tabs button[aria-pressed=true]{background:var(--iv-a);color:#fff;border-color:var(--iv-a)}",
    ".iv-row{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;border:1px solid var(--iv-line);border-radius:10px;padding:10px 14px;margin:0 0 8px;background:#fff}",
    ".iv-row .iv-grow{flex:1 1 260px;min-width:0}.iv-row .iv-acts{display:flex;gap:6px;flex-wrap:wrap}",
    ".iv-msg{border-radius:8px;padding:10px 14px;margin:0 0 12px;font-weight:600}.iv-msg.ok{background:#e3f3e8;color:#1e5b35;border:1px solid #a9d6b7}",
    ".iv-msg.bad{background:#fbe3e1;color:#8a1c16;border:1px solid #f0b4ae}.iv-msg.info{background:#eef4fb;color:#1d4e89;border:1px solid #c5d8ee}",
    ".iv-check{border-radius:8px;padding:10px 14px;margin:12px 0;background:#eef1f4}.iv-check.ok{background:#e3f3e8;color:#1e5b35}.iv-check.bad{background:#fbe3e1;color:#8a1c16}",
    ".iv-section{margin:22px 0 0}.iv-section h3{font-size:1.15rem;margin:0 0 8px}",
    ".iv-pick{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}.iv-pick input{min-height:34px;padding:4px 8px;border:1px solid #b9c3cf;border-radius:6px;min-width:240px}",
    ".iv-chip{display:inline-flex;align-items:center;gap:4px;background:#eef3f8;border-radius:14px;padding:3px 6px 3px 10px;margin:3px 4px 3px 0;font-size:.9rem}",
    ".iv-chip button{border:0;background:none;color:#a33;cursor:pointer;padding:0 4px}",
    ".iv-form-extra{margin:10px 0}.iv-form-extra label{margin-right:16px}",
    ".iv-tidy{margin-top:18px;font-size:.8rem}",
    ".iv-imp{border:1px solid var(--iv-line);border-radius:12px;padding:14px;margin:0 0 16px;background:#fafbfc}",
    ".iv-imp table{border-collapse:collapse;width:100%;font-size:.88rem;margin:10px 0}.iv-imp th,.iv-imp td{border-bottom:1px solid var(--iv-line);padding:4px 8px;text-align:left}",
    ".iv-imp .skip{color:#8a1c16}.iv-imp .new{color:#1e5b35}"
  ].join("\n");
  document.head.appendChild(css);

  /* ---------------- who is who: Participants page (roles + groups) ---------------- */
  var PEOPLE = null;
  function loadPeople() {
    if (PEOPLE) { return PEOPLE; }
    var c = courseId();
    return (PEOPLE = (c ? getDoc(wwwroot() + "/user/index.php?id=" + c + "&perpage=5000") : Promise.reject(new Error("no course"))).then(function (doc) {
      var P = { list: [], leaders: [], sup: {}, byId: {} };
      LABS.forEach(function (l) { P.sup[l] = []; });
      var table = $("table#participants", doc) || $("table.generaltable", doc); if (!table) { return P; }
      var ri = -1, gi = -1;
      $$("thead th", table).forEach(function (th) { var t = txt(th); if (ri < 0 && /^(roles?|rollen?)\b/i.test(t)) { ri = th.cellIndex; } if (gi < 0 && /^(groups?|gruppen?)\b/i.test(t)) { gi = th.cellIndex; } });
      function inGroup(gtext, name) {
        var k = norm(name), i = gtext.indexOf(k);
        while (i >= 0) { var a = gtext.charAt(i + k.length), b = i ? gtext.charAt(i - 1) : ""; if ((a === "" || a === "," || a === " ") && (b === "" || b === "," || b === " ")) { return true; } i = gtext.indexOf(k, i + 1); }
        return false;
      }
      $$("tbody tr", table).forEach(function (tr) {
        var a = $('a[href*="/user/view.php"]', tr), id = idFromLink(a); if (!id) { return; }
        var c2 = a.cloneNode(true); $$(".userinitials, img, .sr-only, .visually-hidden", c2).forEach(function (x) { x.remove(); });
        var u = { id: id, name: txt(c2) }; if (!u.name || P.byId[id]) { return; }
        P.list.push(u); P.byId[id] = u;
        var roles = ri >= 0 && tr.cells[ri] ? txt(tr.cells[ri]) : "", groups = gi >= 0 && tr.cells[gi] ? norm(txt(tr.cells[gi])) : "";
        if (LEADER_ROLE.test(roles) || inGroup(groups, LEADER_GROUP)) { P.leaders.push(id); }
        if (SUPERVISOR_ROLE.test(roles)) { LABS.forEach(function (l) { if (inGroup(groups, LAB_GROUP + l)) { P.sup[l].push(id); } }); }
      });
      P.list.sort(function (x, y) { return x.name.localeCompare(y.name); });
      // whoever may manage the course groups counts as Leader for their own page (the role may be hidden from them)
      return fetch(wwwroot() + "/group/index.php?id=" + c, { credentials: "same-origin" }).then(function (r) { return r.ok ? r.text() : ""; })
        .then(function (h) { if (/id="groups"/.test(h) && myId() && P.leaders.indexOf(myId()) < 0) { P.leaders.push(myId()); } return P; })
        .catch(function () { return P; });
    }).catch(function () { return { list: [], leaders: [], sup: (function () { var s = {}; LABS.forEach(function (l) { s[l] = []; }); return s; })(), byId: {} }; }));
  }

  /* ---------------- data: items, bookings, access entries ---------------- */
  function readItems(doc) {
    return $$(".inv-item", doc).map(function (e) {
      var img = $(".i-photo img", e);
      return { id: +e.getAttribute("data-id"), name: txt($(".i-name", e)), lab: canonLab(txt($(".i-lab", e))), qty: Math.max(0, parseInt(txt($(".i-qty", e)), 10) || 0),
        expensive: /^(yes|ja|true|1)$/i.test(txt($(".i-exp", e))), cat: txt($(".i-cat", e)), invno: txt($(".i-no", e)), desc: txt($(".i-desc", e)),
        img: img ? img.getAttribute("src") : "", edit: $(".i-act a[href*='edit.php']", e) ? $(".i-act a[href*='edit.php']", e).getAttribute("href") : "" };
    }).filter(function (i) { return i.name; });
  }
  function readBookings(doc, lab) {
    return $$(".lb-e", doc).map(function (e) {
      var ua = $(".b-user a", e), df = parseDay(txt($(".b-df", e))), dt = parseDay(txt($(".b-dt", e))) || df;
      var tf = hourOf(txt($(".b-tf", e))), tt = hourOf(txt($(".b-tt", e)));
      var b = { id: +e.getAttribute("data-id"), lab: lab, itemid: +txt($(".b-itemid", e)) || 0, item: txt($(".b-item", e)), qty: Math.max(1, parseInt(txt($(".b-qty", e)), 10) || 1),
        df: df, dt: dt, tf: tf, tt: tt, note: txt($(".b-note", e)), user: txt(ua) || txt($(".b-user", e)), uid: idFromLink(ua),
        edit: $(".b-act a[href*='edit.php']", e) ? $(".b-act a[href*='edit.php']", e).getAttribute("href") : "",
        del: $(".b-act a[href*='delete=']", e) ? $(".b-act a[href*='delete=']", e).getAttribute("href") : "" };
      b.hours = tf !== null && tt !== null && df === dt;
      b.start = df ? hIndex(df, b.hours ? tf : 0) : 0; b.end = dt ? hIndex(dt, b.hours ? tt : 24) : 0;
      return b;
    }).filter(function (b) { return b.df && b.end > b.start; });
  }
  function readAdmin(doc) {
    return $$(".ia-e", doc).map(function (e) {
      var by = $(".ia-by a", e);
      return { id: +e.getAttribute("data-id"), kind: txt($(".ia-kind", e)), target: txt($(".ia-target", e)), person: personOf(txt($(".ia-person", e))),
        note: txt($(".ia-note", e)), by: { id: idFromLink(by), name: txt(by) } };
    });
  }
  var DATA = null;
  function loadAll() {             // everything a page needs: people, items, all labs' bookings, access entries
    if (DATA) { return DATA; }
    var jobs = [loadPeople(),
      INVENTORY_DB ? dbPage(INVENTORY_DB).then(readItems).catch(function () { return []; }) : Promise.resolve(readItems(document)),
      ADMIN_DB ? dbPage(ADMIN_DB).then(readAdmin).catch(function () { return []; }) : Promise.resolve([])];
    LABS.forEach(function (l) { jobs.push(LAB_DBS[l] ? dbPage(LAB_DBS[l]).then(function (d) { return readBookings(d, l); }).catch(function () { return []; }) : Promise.resolve([])); });
    return (DATA = Promise.all(jobs).then(function (r) {
      var S = { people: r[0], items: r[1], admin: r[2], bookings: [].concat.apply([], r.slice(3)), me: { id: myId(), name: "" } };
      S.me.name = (S.people.byId[S.me.id] || {}).name || "";
      rules(S);
      return S;
    }));
  }

  /* ---------------- the rules ----------------
     Leaders: group "Lab Leaders" / role.  Lab supervisors: Tutor + group "Lab: <lab>" (set by the Leaders).
     Lab access (normal items): written by a Leader or a supervisor of that lab.
     Item access (expensive items): written by a Leader only – for supervisors and students.
     Approved / Rejected: written by a Leader or a supervisor of that lab; the newest one counts. */
  function rules(S) {
    var P = S.people;
    S.isLeader = function (u) { return !!u && !!u.id && P.leaders.indexOf(u.id) >= 0; };
    S.isSup = function (lab, u) { return !!u && !!u.id && (P.sup[lab] || []).indexOf(u.id) >= 0; };
    S.supsOf = function (lab) { return (P.sup[lab] || []).map(function (id) { return P.byId[id]; }).filter(Boolean); };
    S.myLabs = function () { return LABS.filter(function (l) { return S.isLeader(S.me) || S.isSup(l, S.me); }); };
    S.admin.forEach(function (r) {
      var lab = r.kind === "Item access" ? r.target.split("|")[0] : r.target.split("#")[0];
      r.lab = lab;
      r.ok = r.kind === "Item access" ? S.isLeader(r.by) : (r.kind === "Lab access" || r.kind === "Approved" || r.kind === "Rejected") ? (S.isLeader(r.by) || S.isSup(lab, r.by)) : false;
      r.why = r.ok ? "" : r.kind === "Item access" ? "only a Leader can give access to expensive items" : r.by.name + " is not a supervisor of " + lab;
    });
    S.itemKey = function (it) { return it.lab + "|" + it.id; };
    S.mayLab = function (u, lab) {
      return S.isLeader(u) || S.isSup(lab, u) || S.admin.some(function (r) { return r.ok && r.kind === "Lab access" && r.target === lab && same(r.person, u); });
    };
    S.mayItem = function (u, it) {
      if (!it) { return false; }
      if (!it.expensive) { return S.mayLab(u, it.lab); }
      return S.isLeader(u) || S.admin.some(function (r) { return r.ok && r.kind === "Item access" && r.target.indexOf(S.itemKey(it) + "|") === 0 && same(r.person, u); });
    };
    S.itemById = function (lab, id) { return S.items.filter(function (i) { return i.lab === lab && i.id === id; })[0]; };
    S.isExp = function (b) { var it = S.itemById(b.lab, b.itemid); return !!it && it.expensive; };
    S.staff = function (u) { return S.isLeader(u) || LABS.some(function (l) { return S.isSup(l, u); }); };   // sees "expensive"
    S.autoOk = function (b) { var u = { id: b.uid, name: b.user }; return S.isLeader(u) || (!S.isExp(b) && S.isSup(b.lab, u)); };
    S.mayDecide = function (b, u) { return S.isLeader(u) || (!S.isExp(b) && S.isSup(b.lab, u)); };   // expensive items: Leaders only
    S.status = function (b) {
      if (S.autoOk(b)) { return "Approved"; }            // Leaders (and supervisors for normal items) need no approval
      var d = S.admin.filter(function (r) { return r.ok && (r.kind === "Approved" || r.kind === "Rejected") && r.target === b.lab + "#" + b.id && S.mayDecide(b, r.by); })
        .sort(function (x, y) { return y.id - x.id; })[0];
      if (d && d.kind === "Approved" && d.note.indexOf(fingerprint(b)) !== 0) { return "Pending"; }   // changed after approval → approve again
      return d ? d.kind : "Pending";
    };
    S.valid = function (b) { var it = S.itemById(b.lab, b.itemid); return !!it && S.mayItem({ id: b.uid, name: b.user }, it); };
    S.reserving = function (b) { return S.valid(b) && S.status(b) !== "Rejected"; };
    S.available = function (it, start, end, exceptId) {       // free units of an item in [start, end)
      var bs = S.bookings.filter(function (b) { return b.lab === it.lab && b.itemid === it.id && b.id !== exceptId && b.start < end && start < b.end && S.reserving(b); });
      var most = 0;
      for (var h = start; h < end; h++) { var n = 0; bs.forEach(function (b) { if (b.start <= h && h < b.end) { n += b.qty; } }); if (n > most) { most = n; } }
      return Math.max(0, it.qty - most);
    };
  }
  function fingerprint(b) { return b.qty + "× " + b.item + " · " + period(b); }
  function period(b) { return b.hours ? nice(b.df) + " " + hh(b.tf) + "–" + hh(b.tt) : (b.df === b.dt ? nice(b.df) + " (whole day)" : nice(b.df) + " – " + nice(b.dt)); }
  function badge(st) { return '<span class="iv-badge ' + (st === "Approved" ? "iv-b-ok" : st === "Rejected" ? "iv-b-bad" : "iv-b-pend") + '">' + esc(st === "Pending" ? "Pending approval" : st) + "</span>"; }

  /* ---------------- write to Moodle (access entries, deletions, messages) ---------------- */
  function addAdmin(kind, target, person, note) {
    return getDoc(wwwroot() + "/mod/data/edit.php?d=" + ADMIN_DB).then(function (doc) {
      var form = ($(".ia-form", doc) || {}).closest ? $(".ia-form", doc).closest("form") : null;
      if (!form) { throw new Error("no form – can you add entries to Inventory access?"); }
      var fd = new FormData(form);
      function set(cls, val) { var el = $(cls + " select, " + cls + " input, " + cls + " textarea", form); if (el) { fd.set(el.name, val); } }
      set(".iaf-kind", kind); set(".iaf-target", target); set(".iaf-person", person); set(".iaf-note", note || "");
      fd.set("saveandview", "1");
      var action = new URL(form.getAttribute("action") || "edit.php?d=" + ADMIN_DB, (wwwroot() || location.origin) + "/mod/data/").href;
      return fetch(action, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) { if (!r.ok) { throw new Error(r.status); } });
    });
  }
  function deleteEntry(d, rid) {
    var fd = new FormData(); fd.set("sesskey", (window.M && M.cfg && M.cfg.sesskey) || "");
    return fetch(wwwroot() + "/mod/data/view.php?d=" + d + "&delete=" + rid + "&confirm=1", { method: "POST", body: fd, credentials: "same-origin" })
      .then(function (r) { if (!r.ok) { throw new Error(r.status); } });
  }
  function sendMessage(toIds, html) {
    var me = myId(), ids = toIds.filter(function (id, i, a) { return id && id !== me && a.indexOf(id) === i; });
    if (!SEND_MESSAGES || !ids.length || !window.M || !M.cfg || !M.cfg.sesskey) { return Promise.resolve(false); }
    return fetch(wwwroot() + "/lib/ajax/service.php?sesskey=" + M.cfg.sesskey + "&info=core_message_send_instant_messages", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ index: 0, methodname: "core_message_send_instant_messages", args: { messages: ids.map(function (id) { return { touserid: id, text: html, textformat: 1 }; }) } }])
    }).then(function (r) { return r.json(); }).then(function (j) { return !!(j && j[0] && !j[0].error); }).catch(function () { return false; });
  }
  function approvers(S, lab, expensive) {
    var L = S.people.leaders.map(function (id) { return S.people.byId[id]; }).filter(Boolean), s = S.supsOf(lab);
    return expensive ? L : (s.length ? s : L);
  }
  function invUrl(file) { return INVENTORY_DB ? wwwroot() + "/mod/data/" + file + "?d=" + INVENTORY_DB : file + "?" + selfQuery(); }
  function labUrl(lab, extra) { return wwwroot() + "/mod/data/view.php?d=" + LAB_DBS[lab] + (extra || ""); }

  /* ---------------- page tidy: hide Moodle's own list controls ---------------- */
  function tidy(app, S) {
    if (param("tidy") === "0") { return; }
    var main = $("#region-main") || document.body, el = app;
    while (el && el !== main && el.parentElement) {
      $$(":scope > *", el.parentElement).forEach(function (sib) { if (sib !== el && !/^(SCRIPT|STYLE)$/.test(sib.tagName) && !sib.contains(app)) { sib.style.display = "none"; } });
      el = el.parentElement;
    }
    if (S && S.isLeader(S.me)) {
      var a = document.createElement("div"); a.className = "iv-tidy";
      a.innerHTML = '<a href="view.php?' + selfQuery() + '&tidy=0">⚙ Show Moodle controls</a>';
      app.parentNode.insertBefore(a, app.nextSibling);
    }
  }
  function flash(app, cls, msg) { var m = document.createElement("div"); m.className = "iv-msg " + cls; m.textContent = msg; app.insertBefore(m, app.firstChild); setTimeout(function () { m.remove(); }, 9000); }

  /* ---------------- Excel (.xlsx) import: read in the browser, one Moodle entry per row ---------------- */
  var XLSX_LIB = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  function loadXlsx() {
    if (window.XLSX) { return Promise.resolve(window.XLSX); }
    return new Promise(function (ok, no) {
      var sc = document.createElement("script"); sc.src = XLSX_LIB;
      sc.onload = function () { window.XLSX ? ok(window.XLSX) : no(new Error("Excel reader not available")); };
      sc.onerror = function () { no(new Error("could not load the Excel reader")); }; document.head.appendChild(sc);
    });
  }
  var COLS = { name: /^(item\s*)?name$|^item$|^bezeichnung$|^name des/i, lab: /^lab|^raum|^room|^location/i, qty: /^(quantity|qty|anzahl|menge|stück|count)/i,
    exp: /^expensive|^teuer|^wertvoll/i, cat: /^categ|^kategorie/i, invno: /^inv|^inventar/i, desc: /^desc|^beschreibung|^note/i };
  function readSheet(XLSX, buf) {
    var wb = XLSX.read(buf, { type: "array" });
    var name = wb.SheetNames.filter(function (n) { return /^items?$|^inventory|^inventar/i.test(n); })[0] || wb.SheetNames[0];
    var rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false });
    var hi = -1, map = {};
    for (var i = 0; i < Math.min(rows.length, 15) && hi < 0; i++) {
      var m = {};
      rows[i].forEach(function (c, j) { var t = String(c).trim(); Object.keys(COLS).forEach(function (k) { if (m[k] === undefined && t && COLS[k].test(t)) { m[k] = j; } }); });
      if (m.name !== undefined && m.lab !== undefined) { hi = i; map = m; }
    }
    if (hi < 0) { throw new Error("no header row with the columns “Item name” and “Lab” found in sheet “" + name + "”"); }
    return rows.slice(hi + 1).map(function (r, k) {
      function g(key) { return map[key] === undefined ? "" : String(r[map[key]] == null ? "" : r[map[key]]).trim(); }
      return { line: hi + k + 2, name: g("name"), lab: g("lab"), qty: g("qty"), exp: g("exp"), cat: g("cat"), invno: g("invno"), desc: g("desc") };
    }).filter(function (x) { return x.name || x.lab || x.invno; });
  }
  function checkRows(rows, S) {
    var seen = {};
    return rows.map(function (x) {
      var why = "", lab = canonLab(x.lab), q = x.qty === "" ? 1 : Number(String(x.qty).replace(",", "."));
      var exp = /^(yes|ja|y|j|x|true|1|wahr)$/i.test(x.exp);
      var key = x.invno ? "#" + norm(x.invno) : norm(x.name) + "@" + lab;
      if (!x.name) { why = "item name missing"; }
      else if (!lab) { why = "lab missing"; }
      else if (!(q >= 0) || Math.floor(q) !== q) { why = "quantity “" + x.qty + "” is not a whole number"; }
      else if (S.items.some(function (i) { return x.invno ? norm(i.invno) === norm(x.invno) : norm(i.name) === norm(x.name) && i.lab === lab; })) { why = "already in the inventory"; }
      else if (seen[key]) { why = "twice in the file"; }
      seen[key] = 1;
      return { line: x.line, name: x.name, lab: lab, qty: /quantity/.test(why) ? x.qty : q, exp: exp, cat: x.cat, invno: x.invno, desc: x.desc, why: why, warn: lab && LABS.indexOf(lab) < 0 ? "lab not in the settings (no booking page)" : "" };
    });
  }
  function addItem(x) {
    return getDoc(invUrl("edit.php")).then(function (doc) {
      var box = $(".inv-form", doc), form = box && box.closest("form");
      if (!form) { throw new Error("no permission to add items"); }
      var fd = new FormData(form);
      function set(cls, val) { var el = $(cls + " input:not([type=radio]):not([type=file]), " + cls + " textarea, " + cls + " select", form); if (el && el.name) { fd.set(el.name, val); } }
      set(".ivf-name", x.name); set(".ivf-lab", x.lab); set(".ivf-qty", String(x.qty)); set(".ivf-cat", x.cat); set(".ivf-no", x.invno); set(".ivf-desc", x.desc);
      var radios = $$(".ivf-exp input[type=radio]", form), want = x.exp ? /^(yes|ja)$/i : /^(no|nein)$/i;
      radios.forEach(function (r) { if (want.test(r.value)) { fd.set(r.name, r.value); } });
      fd.set("saveandview", "1");
      var action = new URL(form.getAttribute("action") || "edit.php", (wwwroot() || location.origin) + "/mod/data/").href;
      return fetch(action, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
        if (!r.ok) { throw new Error("HTTP " + r.status); }
        if (/edit\.php/.test(r.url)) { throw new Error("Moodle did not accept the entry"); }
      });
    });
  }
  function importPanel(box, S) {
    if (!box) { return; }
    if (box.innerHTML) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="iv-imp"><b>Import from Excel</b><p class="iv-note">Use the template <i>inventory_import_template.xlsx</i> (sheet “Items”): one row per item. ' +
      'Rows that are already in the inventory (same inventory number, or same name in the same lab) are skipped.</p>' +
      '<input type="file" id="iv-xfile" accept=".xlsx,.xls,.ods,.csv"> <span id="iv-xstat" class="iv-note"></span><div id="iv-xprev"></div></div>';
    var stat = $("#iv-xstat", box), prev = $("#iv-xprev", box);
    $("#iv-xfile", box).addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) { return; }
      stat.textContent = "Reading…"; prev.innerHTML = "";
      Promise.all([loadXlsx(), f.arrayBuffer()]).then(function (r) {
        var rows = checkRows(readSheet(r[0], r[1]), S), ok = rows.filter(function (x) { return !x.why; });
        stat.textContent = rows.length + " rows: " + ok.length + " new, " + (rows.length - ok.length) + " skipped";
        prev.innerHTML = "<table><thead><tr><th>Row</th><th>Item</th><th>Lab</th><th>Qty</th><th>Expensive</th><th>Inv. no.</th><th></th></tr></thead><tbody>" +
          rows.map(function (x) {
            return "<tr><td>" + x.line + "</td><td>" + esc(x.name) + "</td><td>" + esc(x.lab) + "</td><td>" + esc(x.qty) + "</td><td>" + (x.exp ? "Yes" : "No") + "</td><td>" + esc(x.invno) + "</td><td class='" + (x.why ? "skip" : "new") + "'>" +
              esc(x.why ? "skipped – " + x.why : "new" + (x.warn ? " (" + x.warn + ")" : "")) + "</td></tr>";
          }).join("") + "</tbody></table>" +
          (ok.length ? '<button type="button" class="btn btn-primary" id="iv-xgo">Import ' + ok.length + " item" + (ok.length === 1 ? "" : "s") + "</button>" : "");
        var go = $("#iv-xgo", box); if (!go) { return; }
        go.onclick = function () {
          go.disabled = true; var done = 0, failed = [];
          ok.reduce(function (pr, x) {
            return pr.then(function () {
              return addItem(x).then(function () { done++; }, function (err) { failed.push("row " + x.line + " (" + x.name + "): " + err.message); })
                .then(function () { stat.textContent = "Importing… " + (done + failed.length) + " of " + ok.length; });
            });
          }, Promise.resolve()).then(function () {
            prev.innerHTML = '<div class="iv-msg ' + (failed.length ? "bad" : "ok") + '">✓ ' + done + " item" + (done === 1 ? "" : "s") + " imported." +
              (failed.length ? "<br>Not imported: " + failed.map(esc).join("<br>") : "") + '</div><button type="button" class="btn btn-secondary" onclick="location.reload()">Show the updated list</button>';
            stat.textContent = "";
          });
        };
      }).catch(function (err) { stat.textContent = ""; prev.innerHTML = '<div class="iv-msg bad">Could not read the file: ' + esc(err.message) + "</div>"; });
    });
  }

  /* ======================= PAGE 1: Inventory (all labs) ======================= */
  function itemsPage(app, fixedLab) {
    app.classList.add("iv");
    var st = { lab: fixedLab || "", cat: "", q: "", exp: false, mode: "days", df: today(), dt: today(), tf: 9, tt: 12 };
    app.innerHTML = "<p>Loading inventory…</p>";
    loadAll().then(function (S) {
      if (!fixedLab) { tidy(app, S); }
      var staff = S.staff(S.me);
      var cats = S.items.map(function (i) { return i.cat; }).filter(function (c, i, a) { return c && a.indexOf(c) === i; }).sort();
      var labs = S.items.map(function (i) { return i.lab; }).concat(LABS).filter(function (c, i, a) { return c && a.indexOf(c) === i; }).sort();
      var mgr = S.isLeader(S.me) || S.myLabs().length > 0;
      var pending = S.bookings.filter(function (b) { return S.valid(b) && S.status(b) === "Pending" && S.mayDecide(b, S.me) && b.end > hIndex(today(), 0); });
      function opts(list, v, all) { return '<option value="">' + all + "</option>" + list.map(function (x) { return "<option" + (x === v ? " selected" : "") + ">" + esc(x) + "</option>"; }).join(""); }
      function hours(a, b, v) { var o = ""; for (var x = a; x <= b; x++) { o += '<option value="' + x + '"' + (x === v ? " selected" : "") + ">" + hh(x) + "</option>"; } return o; }
      function win() { return st.mode === "hours" ? [hIndex(st.df, st.tf), hIndex(st.df, st.tt)] : [hIndex(st.df, 0), hIndex(st.dt < st.df ? st.df : st.dt, 24)]; }
      function draw() {
        var w = win(), q = norm(st.q);
        var list = S.items.filter(function (i) {
          return (!st.lab || i.lab === st.lab) && (!st.cat || i.cat === st.cat) && (!st.exp || i.expensive) &&
            (!q || norm(i.name + " " + i.invno + " " + i.cat + " " + i.desc + " " + i.lab).indexOf(q) >= 0);
        });
        var mine = S.bookings.filter(function (b) { return same({ id: b.uid, name: b.user }, S.me) && b.end > hIndex(today(), 0); }).sort(function (a, b) { return a.start - b.start; });
        app.innerHTML =
          (fixedLab ? "<h2>Inventory list – " + esc(labTitle(fixedLab)) + "</h2><p class='iv-sub'>Lab supervisor" + (S.supsOf(fixedLab).length === 1 ? "" : "s") + ": " +
              esc(S.supsOf(fixedLab).map(function (u) { return u.name; }).join(", ") || "none yet – a Leader adds Tutors to the group “" + LAB_GROUP + fixedLab + "”") +
              ". Pick a time to see what is free, then click <b>Book</b>. Bookings wait for approval.</p>"
            : "<h2>All inventory list</h2><p class='iv-sub'>All items of all labs. Pick a time to see what is free, then click <b>Book</b>. Bookings wait for approval.</p>") +
          (mgr ? '<div class="iv-btns">' +
            (ADMIN_DB ? '<a class="btn btn-secondary" href="' + wwwroot() + "/mod/data/view.php?d=" + ADMIN_DB + '">👥 Access &amp; approvals' + (pending.length ? " (" + pending.length + " pending)" : "") + "</a>" : "") +
            '<a class="btn btn-secondary" href="' + esc(invUrl("edit.php")) + '">+ Add item</a>' +
            '<button type="button" class="btn btn-secondary" id="iv-xlsx-btn">📥 Import from Excel (.xlsx)</button></div><div id="iv-xlsx"></div>' : "") +
          (fixedLab && INVENTORY_DB ? '<p><a href="' + esc(invUrl("view.php")) + '">→ All inventory list (all labs)</a></p>' : "") +
          '<div class="iv-bar">' +
            (fixedLab ? "" : '<label>Lab<select id="iv-lab">' + opts(labs, st.lab, "All labs") + "</select></label>") +
            '<label>Category<select id="iv-cat">' + opts(cats, st.cat, "All categories") + "</select></label>" +
            '<label>Search<input type="search" id="iv-q" placeholder="Name, inventory no." value="' + esc(st.q) + '"></label>' +
            '<label>Booking<select id="iv-mode"><option value="days"' + (st.mode === "days" ? " selected" : "") + '>Whole days</option><option value="hours"' + (st.mode === "hours" ? " selected" : "") + ">Hours</option></select></label>" +
            '<label>' + (st.mode === "days" ? "From" : "Date") + '<input type="date" id="iv-df" min="' + today() + '" value="' + st.df + '"></label>' +
            (st.mode === "days" ? '<label>To<input type="date" id="iv-dt" min="' + st.df + '" value="' + st.dt + '"></label>'
              : '<label>From<select id="iv-tf">' + hours(OPEN, CLOSE - 1, st.tf) + '</select></label><label>To<select id="iv-tt">' + hours(OPEN + 1, CLOSE, st.tt) + "</select></label>") +
            (staff ? '<label style="flex-direction:row;align-items:center;gap:6px;color:inherit"><input type="checkbox" id="iv-exp"' + (st.exp ? " checked" : "") + "> only expensive</label>" : "") +
          "</div>" +
          '<div class="iv-grid">' + list.map(function (it) {
            var free = S.available(it, w[0], w[1], 0), may = S.mayItem(S.me, it), sups = S.supsOf(it.lab).map(function (u) { return u.name; });
            var mode = st.mode === "hours" ? "&mode=hours&df=" + st.df + "&tf=" + st.tf + "&tt=" + st.tt : "&mode=days&df=" + st.df + "&dt=" + (st.dt < st.df ? st.df : st.dt);
            var book = LAB_DBS[it.lab] ? wwwroot() + "/mod/data/edit.php?d=" + LAB_DBS[it.lab] + "&itemid=" + it.id + "&item=" + encodeURIComponent(it.name) + mode : "";
            return '<article class="iv-card">' + (it.img ? '<img src="' + esc(it.img) + '" alt="">' : "") +
              '<div class="iv-name">' + esc(it.name) + "</div>" +
              "<div>" + '<span class="iv-badge iv-b-lab">' + esc(labTitle(it.lab)) + "</span>" + (it.expensive && staff ? '<span class="iv-badge iv-b-exp">Expensive</span>' : "") + "</div>" +
              '<div class="iv-meta">' + esc([it.cat, it.invno ? "Inv. no. " + it.invno : ""].filter(Boolean).join(" · ")) + "</div>" +
              (it.desc ? '<div class="iv-note">' + esc(it.desc) + "</div>" : "") +
              '<div class="iv-avail' + (free ? "" : " none") + '">' + free + " of " + it.qty + " free</div>" +
              (!LAB_DBS[it.lab] ? '<div class="iv-note">No booking database for lab “' + esc(it.lab) + "” yet.</div>" :
                !may ? '<div class="iv-note">' + (it.expensive ? (staff ? "Expensive item – a Competence Field Leader must give you access." : "Access to this item is given by a Competence Field Leader.") : "No access yet – ask the supervisor of " + esc(it.lab) + (sups.length ? " (" + esc(sups.join(", ")) + ")" : "") + ".") + "</div>" :
                free ? '<a class="btn btn-primary" href="' + esc(book) + '">Book</a>' : '<div class="iv-note">Not free in this period.</div>') +
              (it.edit ? '<div class="iv-note"><a href="' + esc(it.edit) + '">✎ Edit item</a></div>' : "") + "</article>";
          }).join("") + "</div>" + (list.length ? "" : "<p class='iv-sub'>No items match.</p>") +
          (fixedLab ? "" : '<div class="iv-section"><h3>My bookings</h3>' + (mine.length ? mine.map(function (b) {
            return '<div class="iv-row"><div class="iv-grow"><b>' + b.qty + "× " + esc(b.item) + "</b> · " + esc(b.lab) + " · " + esc(period(b)) + "</div>" + badge(S.status(b)) +
              '<a href="' + esc(labUrl(b.lab)) + '">open</a></div>';
          }).join("") : "<p class='iv-sub'>You have no upcoming bookings.</p>") + "</div>");
        function on(id, ev, fn) { var el = document.getElementById(id); if (el) { el.addEventListener(ev, fn); } }
        on("iv-lab", "change", function (e) { st.lab = e.target.value; draw(); });
        on("iv-cat", "change", function (e) { st.cat = e.target.value; draw(); });
        on("iv-exp", "change", function (e) { st.exp = e.target.checked; draw(); });
        on("iv-mode", "change", function (e) { st.mode = e.target.value; draw(); });
        on("iv-df", "change", function (e) { st.df = e.target.value || today(); if (st.dt < st.df) { st.dt = st.df; } draw(); });
        on("iv-dt", "change", function (e) { st.dt = e.target.value || st.df; draw(); });
        on("iv-tf", "change", function (e) { st.tf = +e.target.value; if (st.tt <= st.tf) { st.tt = st.tf + 1; } draw(); });
        on("iv-tt", "change", function (e) { st.tt = +e.target.value; if (st.tt <= st.tf) { st.tf = st.tt - 1; } draw(); });
        on("iv-xlsx-btn", "click", function () { importPanel(document.getElementById("iv-xlsx"), S); });
        on("iv-q", "input", function (e) { st.q = e.target.value; var p = e.target.selectionStart; draw(); var x = document.getElementById("iv-q"); x.focus(); x.setSelectionRange(p, p); });
      }
      draw();
    });
  }

  /* ======================= PAGE 2: one lab's bookings ======================= */
  function labPage(app) {
    app.classList.add("iv");
    app.innerHTML = '<div id="lb-items"><p>Loading…</p></div><div id="lb-book" class="iv-section"></div>';
    var box = $("#lb-book", app);
    itemsPage($("#lb-items", app), HERE_LAB);
    loadAll().then(function (S) {
      tidy(app, S);
      var lab = HERE_LAB, approver = S.isLeader(S.me) || S.isSup(lab, S.me), staff = S.staff(S.me);
      var tab = approver ? "pending" : "mine", busy = {};
      var saved = +param("saved") || 0, decided = param("decided");
      try { if (saved || decided) { history.replaceState(null, "", "view.php?" + selfQuery()); } } catch (e) {}
      function list() {
        var now = hIndex(today(), 0);
        return S.bookings.filter(function (b) { return b.lab === lab && S.valid(b); }).filter(function (b) {
          var st = S.status(b);
          return tab === "pending" ? st === "Pending" && b.end > now : tab === "mine" ? same({ id: b.uid, name: b.user }, S.me) && b.end > now :
            tab === "upcoming" ? b.end > now && st !== "Rejected" : tab === "past" ? b.end <= now : true;
        }).sort(function (a, b) { return tab === "past" ? b.start - a.start : a.start - b.start; });
      }
      function draw() {
        var sups = S.supsOf(lab).map(function (u) { return u.name; });
        var invalid = S.bookings.filter(function (b) { return b.lab === lab && !S.valid(b); });
        var tabs = (approver ? [["pending", "Pending approval"]] : []).concat([["mine", "My bookings"], ["upcoming", "Upcoming"], ["past", "Past"], ["all", "All"]]);
        box.innerHTML = "<h3>Bookings – " + esc(labTitle(lab)) + "</h3>" +
          '<div class="iv-btns"><a class="btn btn-primary" href="edit.php?' + selfQuery() + '">+ New booking</a>' +
          (approver && ADMIN_DB ? '<a class="btn btn-secondary" href="' + wwwroot() + "/mod/data/view.php?d=" + ADMIN_DB + '">👥 Access &amp; approvals</a>' : "") + "</div>" +
          '<div class="iv-tabs">' + tabs.map(function (t) { return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>" +
          (list().map(function (b) {
            var stt = S.status(b), it = S.itemById(lab, b.itemid) || {}, own = same({ id: b.uid, name: b.user }, S.me);
            var w = '<div class="iv-row" data-rid="' + b.id + '"><div class="iv-grow"><b>' + b.qty + "× " + esc(b.item) + "</b>" + (it.expensive && staff ? ' <span class="iv-badge iv-b-exp">Expensive</span>' : "") +
              "<br><span class='iv-meta'>" + esc(period(b)) + " · " + esc(b.user) + (b.note ? " · " + esc(b.note) : "") + "</span></div>" + badge(stt) + '<div class="iv-acts">';
            if (approver && stt === "Pending" && !S.mayDecide(b, S.me)) { w += "<span class='iv-meta'>waits for a Leader’s approval</span>"; }
            if (S.mayDecide(b, S.me) && !busy[b.id] && b.end > hIndex(today(), 0) && !S.autoOk(b)) {
              if (stt !== "Approved") { w += '<button type="button" class="btn btn-success btn-sm" data-ok="' + b.id + '">Approve</button>'; }
              if (stt !== "Rejected") { w += '<button type="button" class="btn btn-outline-danger btn-sm" data-no="' + b.id + '">Reject</button>'; }
            }
            if (busy[b.id]) { w += "<span class='iv-meta'>saving…</span>"; }
            if (own && b.edit) { w += '<a class="btn btn-secondary btn-sm" href="' + esc(b.edit) + '">✎ Change</a>'; }
            if ((own || S.isLeader(S.me)) && b.del) { w += '<a class="btn btn-outline-secondary btn-sm" href="' + esc(b.del) + '">🗑 Cancel</a>'; }
            return w + "</div></div>";
          }).join("") || "<p class='iv-sub'>Nothing here.</p>") +
          (S.isLeader(S.me) && invalid.length ? "<div class='iv-section'><h3>Ignored bookings</h3><p class='iv-sub'>Booked by people without access to the item – they reserve nothing.</p>" +
            invalid.map(function (b) { return '<div class="iv-row"><div class="iv-grow">' + b.qty + "× " + esc(b.item) + " · " + esc(period(b)) + " · " + esc(b.user) + "</div>" + (b.del ? '<a href="' + esc(b.del) + '">🗑 delete</a>' : "") + "</div>"; }).join("") + "</div>" : "");
        if (saved) { flash(app, "ok", "✓ Booking saved – it waits for approval. The approver has been notified."); saved = 0; }
        if (decided) { flash(app, "ok", "✓ " + decided); decided = ""; }
        $$(".iv-tabs button", app).forEach(function (b) { b.onclick = function () { tab = b.getAttribute("data-t"); draw(); }; });
        $$("[data-ok],[data-no]", app).forEach(function (btn) {
          btn.onclick = function () {
            var ok = btn.hasAttribute("data-ok"), rid = +(btn.getAttribute("data-ok") || btn.getAttribute("data-no"));
            var b = S.bookings.filter(function (x) { return x.lab === lab && x.id === rid; })[0]; if (!b) { return; }
            var reason = ok ? "" : prompt("Reason for rejecting (sent to " + b.user + "):", "") ;
            if (reason === null) { return; }
            busy[rid] = true; draw();
            addAdmin(ok ? "Approved" : "Rejected", lab + "#" + rid, b.user + (b.uid ? " (id " + b.uid + ")" : ""), (fingerprint(b) + (reason ? " – " + reason : "")).slice(0, 250))
              .then(function () {
                return sendMessage([b.uid], "<p>Your booking <b>" + esc(b.qty + "× " + b.item) + "</b> in " + esc(lab) + " (" + esc(period(b)) + ") was <b>" + (ok ? "approved" : "rejected") + "</b> by " + esc(S.me.name || "the lab supervisor") + "." +
                  (reason ? "<br>Reason: " + esc(reason) : "") + '</p><p><a href="' + esc(labUrl(lab)) + '">Open the bookings of ' + esc(lab) + "</a></p>");
              })
              .then(function () { location.href = "view.php?" + selfQuery() + "&decided=" + encodeURIComponent((ok ? "Approved: " : "Rejected: ") + b.qty + "× " + b.item + " for " + b.user); })
              .catch(function (e) { busy[rid] = false; draw(); flash(app, "bad", "Couldn't save the decision (" + e.message + "). Can you add entries to “Inventory access”?"); });
          };
        });
      }
      draw();
    });
  }

  /* after Save Moodle shows the single entry: notify the supervisors once, then go back to the list */
  function labSingle() {
    var e = $(".lb-single .lb-e") || $(".lb-e"); if (!e) { return; }
    var rid = +e.getAttribute("data-id"), key = "inv-new-" + HERE_LAB, isNew = false;
    try { isNew = sessionStorage.getItem(key) === "1"; sessionStorage.removeItem(key); } catch (x) {}
    var back = function () { location.replace("view.php?" + selfQuery() + "&saved=" + rid); };
    if (!isNew) { location.replace("view.php?" + selfQuery()); return; }
    loadAll().then(function (S) {
      var b = readBookings(document, HERE_LAB).filter(function (x) { return x.id === rid; })[0];
      if (!b || S.status(b) === "Approved") { return; }
      var to = approvers(S, HERE_LAB, S.isExp(b)).map(function (u) { return u.id; });     // expensive items: the Leaders approve
      return sendMessage(to, "<p><b>New booking request</b> in " + esc(HERE_LAB) + ":<br>" + esc(b.qty + "× " + b.item) + " · " + esc(period(b)) + "<br>by " + esc(b.user) + (b.note ? " – " + esc(b.note) : "") +
        '</p><p><a href="' + esc(labUrl(HERE_LAB)) + '">Approve or reject it here</a></p>');
    }).catch(function () {}).then(back, back);
  }

  /* ---------------- the booking form (edit page of a lab database) ---------------- */
  function labForm(form) {
    form.classList.add("iv");
    var rid = +param("rid") || 0, box = $("#lb-check", form) || (function () { var d = document.createElement("div"); d.id = "lb-check"; form.appendChild(d); return d; })();
    box.className = "iv-check"; box.textContent = "Checking…";
    function inp(cls) { return $(cls + " input, " + cls + " textarea", form); }
    function sel(cls) { return $(cls + " select", form); }
    function dsel(cls, part) { return $(cls + ' select[name$="_' + part + '"]', form); }
    var idIn = inp(".lbf-itemid"), itemIn = inp(".lbf-item"), qtyIn = inp(".lbf-qty"), tfSel = sel(".lbf-tfrom"), ttSel = sel(".lbf-tto");
    function getDate(cls) { var y = dsel(cls, "year"), m = dsel(cls, "month"), d = dsel(cls, "day"); return y && m && d ? iso(+y.value, +m.value, +d.value) : ""; }
    function setDate(cls, s) { var p = s.split("-"), y = dsel(cls, "year"), m = dsel(cls, "month"), d = dsel(cls, "day"); if (y && m && d) { y.value = String(+p[0]); m.value = String(+p[1]); d.value = String(+p[2]); } }
    function setHour(sl, h) { if (!sl) { return; } $$("option", sl).forEach(function (o) { if (h === null ? hourOf(o.text) === null : hourOf(o.text) === h) { sl.value = o.value; } }); }
    function getHour(sl) { return sl ? hourOf(sl.options[sl.selectedIndex] ? sl.options[sl.selectedIndex].text : "") : null; }
    // prefill from the Inventory page
    if (!rid) {
      if (param("itemid") && idIn) { idIn.value = param("itemid"); }
      if (param("item") && itemIn) { itemIn.value = param("item"); }
      if (/^\d{4}-\d{2}-\d{2}$/.test(param("df"))) { setDate(".lbf-from", param("df")); setDate(".lbf-to", /^\d{4}-\d{2}-\d{2}$/.test(param("dt")) ? param("dt") : param("df")); }
      if (param("mode") === "hours") { setHour(tfSel, +param("tf")); setHour(ttSel, +param("tt")); } else { setHour(tfSel, null); setHour(ttSel, null); }
      if (qtyIn && !qtyIn.value) { qtyIn.value = "1"; }
    }
    // our controls: item picker, days/hours switch
    [".lbf-itemid"].forEach(function (c) { var r = $(c, form); if (r) { r.style.display = "none"; } });
    var extra = document.createElement("div"); extra.className = "iv-form-extra";
    var startMode = rid ? (getHour(tfSel) !== null && getHour(ttSel) !== null && getDate(".lbf-from") === getDate(".lbf-to") ? "hours" : "days") : (param("mode") === "hours" ? "hours" : "days");
    extra.innerHTML = '<div><b>Book for</b> <label><input type="radio" name="iv-mode" value="days"' + (startMode === "days" ? " checked" : "") + '> whole days</label>' +
      '<label><input type="radio" name="iv-mode" value="hours"' + (startMode === "hours" ? " checked" : "") + "> hours (one day)</label></div>" +
      '<div id="iv-itempick" style="margin-top:8px"></div>';
    var first = $(".lbf-item", form) || form.firstChild; form.insertBefore(extra, first);
    function mode() { var r = $('input[name="iv-mode"]:checked', form); return r ? r.value : "days"; }
    function applyMode() {
      var h = mode() === "hours";
      [".lbf-tfrom", ".lbf-tto"].forEach(function (c) { var r = $(c, form); if (r) { r.style.display = h ? "" : "none"; } });
      var to = $(".lbf-to", form); if (to) { to.style.display = h ? "none" : ""; }
      var lf = $(".lbf-from label", form); if (lf) { lf.textContent = h ? "Date" : "From"; }
      if (h) { if (getHour(tfSel) === null) { setHour(tfSel, 9); } if (getHour(ttSel) === null) { setHour(ttSel, 12); } } else { setHour(tfSel, null); setHour(ttSel, null); }
    }
    $$('input[name="iv-mode"]', form).forEach(function (r) { r.addEventListener("change", function () { applyMode(); check(false); }); });
    applyMode();
    var S = null;
    function current() {
      var h = mode() === "hours", df = getDate(".lbf-from"), dt = h ? df : getDate(".lbf-to");
      var b = { itemid: idIn ? +idIn.value || 0 : 0, qty: qtyIn ? parseInt(qtyIn.value, 10) || 0 : 0, df: df, dt: dt, hours: h, tf: h ? getHour(tfSel) : null, tt: h ? getHour(ttSel) : null };
      b.start = df ? hIndex(df, h ? b.tf : 0) : 0; b.end = dt ? hIndex(dt, h ? b.tt : 24) : 0;
      return b;
    }
    function check(final) {
      if (!S) { box.className = "iv-check"; box.textContent = "Checking availability…"; return ["loading"]; }
      var b = current(), it = S.itemById(HERE_LAB, b.itemid), p = [];
      if (!it) { p.push("Choose an item."); }
      if (!b.df || !b.dt) { p.push("Choose the date."); }
      if (b.hours && (b.tf === null || b.tt === null || b.tt <= b.tf)) { p.push("The end time must be after the start time."); }
      if (!b.hours && b.dt < b.df) { p.push("The last day must not be before the first day."); }
      if (b.df && (b.df < today() || (b.hours && b.df === today() && b.tf !== null && b.tf < new Date().getHours()))) { p.push("That time has already passed."); }
      if (b.df && DAYS.indexOf(dow(b.df)) < 0) { p.push("The lab is closed on " + nice(b.df) + "."); }
      if (!b.hours && b.dt && DAYS.indexOf(dow(b.dt)) < 0) { p.push("The lab is closed on " + nice(b.dt) + " (return day)."); }
      if (!b.hours && b.df && b.dt && dayDiff(b.df, b.dt) + 1 > MAX_DAYS) { p.push("At most " + MAX_DAYS + " days per booking."); }
      if (b.qty < 1) { p.push("Quantity must be at least 1."); }
      var free = null;
      if (it) {
        if (!S.mayItem(S.me, it)) {
          var sups = S.supsOf(HERE_LAB).map(function (u) { return u.name; });
          p.unshift(it.expensive ? "Access to " + it.name + " is given by a Competence Field Leader." : "You have no access to " + HERE_LAB + " yet – ask " + (sups.join(" or ") || "the lab supervisor") + ".");
        }
        if (b.end > b.start) { free = S.available(it, b.start, b.end, rid); if (b.qty > free) { p.push(free ? "Only " + free + " of " + it.qty + " are free in this period." : "Not free in this period – all " + it.qty + " are booked."); } }
      }
      if (p.length) { box.className = "iv-check bad"; box.innerHTML = "<b>" + (final ? "Not saved: " : "") + "please fix this first</b>" + p.map(function (x) { return "<div>" + esc(x) + "</div>"; }).join(""); }
      else { box.className = "iv-check ok"; box.innerHTML = "<b>✓ " + b.qty + "× " + esc(it.name) + " is free</b> (" + free + " of " + it.qty + " free) · " + esc(period(b)) + "<div>After saving, " + (it.expensive ? "a Competence Field Leader" : "the lab supervisor") + " gets a message and approves your booking.</div>"; }
      return p;
    }
    $$("select, input", form).forEach(function (el) { el.addEventListener("change", function () { check(false); }); });
    if (qtyIn) { qtyIn.addEventListener("input", function () { check(false); }); }
    var f = form.closest("form");
    if (f) {
      f.addEventListener("submit", function (ev) {
        if (ev.submitter && /cancel/i.test(ev.submitter.name || "")) { return; }
        if (check(true).length) { ev.preventDefault(); box.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
        if (mode() === "hours") { setDate(".lbf-to", getDate(".lbf-from")); } else { setHour(tfSel, null); setHour(ttSel, null); }
        var it = S.itemById(HERE_LAB, +idIn.value); if (it && itemIn) { itemIn.value = it.name; }
        if (!rid) { try { sessionStorage.setItem("inv-new-" + HERE_LAB, "1"); } catch (e) {} }
      });
    }
    check(false);
    loadAll().then(function (s) {
      S = s;
      var it = S.itemById(HERE_LAB, idIn ? +idIn.value : 0), pick = $("#iv-itempick", form);
      if (!rid) {        // choose or change the item: only this lab's items you may book
        var mine = S.items.filter(function (i) { return i.lab === HERE_LAB && S.mayItem(S.me, i); });
        pick.innerHTML = '<label><b>Item</b> <select id="iv-item" class="custom-select"><option value="">Choose…</option>' + mine.map(function (i) {
          return '<option value="' + i.id + '"' + (it && it.id === i.id ? " selected" : "") + ">" + esc(i.name + (i.invno ? " (" + i.invno + ")" : "") + (i.expensive && S.staff(S.me) ? " – expensive" : "")) + "</option>"; }).join("") + "</select></label>" +
          (it && !S.mayItem(S.me, it) ? " <span class='iv-meta'>(" + esc(it.name) + " is not in your list)</span>" : "");
        var r = $(".lbf-item", form); if (r) { r.style.display = "none"; }
        $("#iv-item", form).addEventListener("change", function (e) { var x = S.itemById(HERE_LAB, +e.target.value); if (idIn) { idIn.value = x ? x.id : ""; } if (itemIn) { itemIn.value = x ? x.name : ""; } check(false); });
        if (it && itemIn) { itemIn.value = it.name; }
      } else if (it) { pick.innerHTML = "<b>Item:</b> " + esc(it.name) + (it.expensive && S.staff(S.me) ? ' <span class="iv-badge iv-b-exp">Expensive</span>' : ""); var r2 = $(".lbf-item", form); if (r2) { r2.style.display = "none"; } }
      check(false);
    });
  }

  /* ======================= PAGE 3: Inventory access & approvals ======================= */
  function adminPage(app) {
    app.classList.add("iv");
    app.innerHTML = "<p>Loading…</p>";
    loadAll().then(function (S) {
      tidy(app, S);
      var leader = S.isLeader(S.me), labs = S.myLabs(), busy = false;
      var expItems = S.items.filter(function (i) { return i.expensive; });
      var pending = S.bookings.filter(function (b) { return S.valid(b) && S.status(b) === "Pending" && S.mayDecide(b, S.me) && b.end > hIndex(today(), 0); });
      function pickHtml(id, label) { return '<div class="iv-pick"><input list="iv-people" id="' + id + '" placeholder="' + label + ' – type a name and pick it"><button type="button" class="btn btn-primary btn-sm" data-add="' + id + '">Add</button></div>'; }
      function chips(rows, canRemove) {
        return rows.length ? rows.map(function (r) { return '<span class="iv-chip">' + esc(r.person.name) + (canRemove(r) ? '<button type="button" title="Remove" data-del="' + r.id + '">✕</button>' : "") + "</span>"; }).join("") : "<span class='iv-meta'>nobody yet</span>";
      }
      function draw() {
        var html = "<h2>Inventory access &amp; approvals</h2>";
        if (!leader && !labs.length) {
          html += "<p class='iv-sub'>Only lab supervisors and Competence Field Leaders manage access here. Lab supervisors are Tutors in the Moodle group “" + esc(LAB_GROUP) + "&lt;lab&gt;”.</p>";
          app.innerHTML = html; return;
        }
        html += "<p class='iv-sub'>" + (leader ? "You are a Competence Field Leader: you assign lab supervisors (Participants → Groups → “" + esc(LAB_GROUP) + (LABS[0] || "F5.31") + "”, role Tutor), give access to expensive items and approve their bookings." :
          "You supervise " + esc(labs.map(labTitle).join(", ")) + ": give students access to your labs and approve their bookings (bookings of expensive items are approved by a Leader).") + "</p>";
        html += '<div class="iv-btns"><a class="btn btn-primary" href="' + wwwroot() + "/mod/data/view.php?d=" + INVENTORY_DB + '">← Inventory</a></div>';
        // pending approvals
        html += '<div class="iv-section"><h3>Pending approvals (' + pending.length + ")</h3>" + (pending.length ? pending.map(function (b) {
          return '<div class="iv-row"><div class="iv-grow"><b>' + b.qty + "× " + esc(b.item) + "</b> · " + esc(b.lab) + "<br><span class='iv-meta'>" + esc(period(b)) + " · " + esc(b.user) + (S.isExp(b) ? " · expensive item" : "") + "</span></div>" +
            '<a class="btn btn-secondary btn-sm" href="' + esc(labUrl(b.lab)) + '">Approve / reject</a></div>';
        }).join("") : "<p class='iv-sub'>Nothing waiting.</p>") + "</div>";
        // lab access
        html += '<div class="iv-section"><h3>Lab access (normal items)</h3><p class="iv-sub">Students on a lab’s list may book its normal items.</p>' + labs.map(function (l) {
          var rows = S.admin.filter(function (r) { return r.ok && r.kind === "Lab access" && r.target === l; });
          return '<div class="iv-row" style="display:block"><b>' + esc(labTitle(l)) + "</b> <span class='iv-meta'>· supervisors: " + esc(S.supsOf(l).map(function (u) { return u.name; }).join(", ") || "none") + "</span><div>" +
            chips(rows, function (r) { return leader || S.isSup(l, S.me); }) + "</div>" + pickHtml("lab-" + LABS.indexOf(l), "Add a student to " + l) + "</div>";
        }).join("") + "</div>";
        // expensive items
        html += '<div class="iv-section"><h3>Expensive items</h3><p class="iv-sub">' + (leader ? "Only you (Leaders) can give access – to supervisors or students, per item." : "Only a Competence Field Leader can give access to these.") + "</p>" +
          (expItems.length ? expItems.map(function (it) {
            var rows = S.admin.filter(function (r) { return r.ok && r.kind === "Item access" && r.target.indexOf(S.itemKey(it) + "|") === 0; });
            return '<div class="iv-row" style="display:block"><b>' + esc(it.name) + "</b> <span class='iv-meta'>· " + esc(it.lab) + (it.invno ? " · " + esc(it.invno) : "") + "</span><div>" +
              chips(rows, function () { return leader; }) + "</div>" + (leader ? pickHtml("item-" + it.id, "Give access to " + it.name) : "") + "</div>";
          }).join("") : "<p class='iv-sub'>No item is marked as expensive.</p>") + "</div>";
        // ignored entries (leaders)
        var bad = S.admin.filter(function (r) { return !r.ok && /access|approved|rejected/i.test(r.kind); });
        if (leader && bad.length) {
          html += '<div class="iv-section"><h3>Ignored entries</h3><p class="iv-sub">Written by someone not allowed to – they have no effect.</p>' + bad.map(function (r) {
            return '<div class="iv-row"><div class="iv-grow">' + esc(r.kind + ": " + r.person.name + " → " + r.target) + " <span class='iv-meta'>by " + esc(r.by.name) + " – " + esc(r.why) + "</span></div><button type='button' class='btn btn-outline-secondary btn-sm' data-del='" + r.id + "'>Delete</button></div>";
          }).join("") + "</div>";
        }
        html += '<datalist id="iv-people">' + S.people.list.map(function (u) { return '<option value="' + esc(u.name + " (id " + u.id + ")") + '">'; }).join("") + "</datalist>";
        app.innerHTML = html;
        $$("[data-add]", app).forEach(function (btn) {
          btn.onclick = function () {
            if (busy) { return; }
            var key = btn.getAttribute("data-add"), field = document.getElementById(key), who = personOf(field.value);
            if (!who.id || !S.people.byId[who.id]) { flash(app, "bad", "Pick the person from the list (type a name and click it)."); return; }
            var kind, target;
            if (key.indexOf("lab-") === 0) { kind = "Lab access"; target = LABS[+key.slice(4)]; }
            else { var it = S.items.filter(function (i) { return i.id === +key.slice(5); })[0]; kind = "Item access"; target = S.itemKey(it) + "|" + it.name; }
            busy = true; btn.textContent = "Saving…";
            addAdmin(kind, target, who.name + " (id " + who.id + ")", "").then(function () { location.reload(); })
              .catch(function (e) { busy = false; btn.textContent = "Add"; flash(app, "bad", "Couldn't save (" + e.message + ")."); });
          };
        });
        $$("[data-del]", app).forEach(function (btn) {
          btn.onclick = function () {
            var r = S.admin.filter(function (x) { return x.id === +btn.getAttribute("data-del"); })[0];
            if (!r || !confirm("Remove " + r.person.name + " (" + r.kind + ")?")) { return; }
            deleteEntry(ADMIN_DB, r.id).then(function () { location.reload(); }).catch(function (e) { flash(app, "bad", "Couldn't remove (" + e.message + ") – only the person who added it or a Leader can."); });
          };
        });
      }
      draw();
    });
  }

  /* add/edit item: the lab is chosen from a drop-down (labs from the settings), so the name is always exact */
  function itemForm(box) {
    var inp = $(".ivf-lab input", box); if (!inp) { return; }
    var cur = canonLab(inp.value), sel = document.createElement("select");
    sel.className = "custom-select"; sel.required = true;
    var labs = LABS.slice(); if (cur && labs.indexOf(cur) < 0) { labs.push(cur); }
    sel.innerHTML = '<option value="">Choose the lab…</option>' + labs.map(function (l) { return '<option value="' + esc(l) + '"' + (l === cur ? " selected" : "") + ">" + esc(labTitle(l)) + "</option>"; }).join("");
    inp.type = "hidden"; inp.value = cur; inp.parentNode.insertBefore(sel, inp);
    sel.addEventListener("change", function () { inp.value = sel.value; });
    var help = $(".ivf-lab .ivf-help", box); if (help) { help.textContent = "A new lab is added by the Leader in the program settings (LAB_DBS and LAB_NAMES)."; }
    var f = box.closest("form");
    if (f) { f.addEventListener("submit", function (ev) { if (ev.submitter && /cancel/i.test(ev.submitter.name || "")) { return; } if (!sel.value) { ev.preventDefault(); sel.focus(); sel.style.borderColor = "#b3261e"; if (help) { help.textContent = "Please choose the lab."; help.style.color = "#b3261e"; } } }); }
  }

  /* ---------------- start ---------------- */
  function run() {
    if (PAGE === "items") {
      var single = $(".inv-single");
      if (single && param("rid") && param("tidy") !== "0") { location.replace("view.php?" + selfQuery()); return; }   // after Save: back to the list
      var app = $("#inv-app"); if (app) { itemsPage(app); }
      var itf = $(".inv-form"); if (itf) { itemForm(itf); }
    } else if (PAGE === "lab") {
      if ($(".lb-single") && param("rid") && param("tidy") !== "0") { labSingle(); return; }
      var form = $(".lb-form"); if (form) { labForm(form); return; }
      var la = $("#lb-app"); if (la) { labPage(la); }
    } else if (PAGE === "admin") {
      if ($(".ia-single") && param("rid")) { location.replace("view.php?" + selfQuery()); return; }
      var aa = $("#ia-app"); if (aa) { adminPage(aa); }
      var af = $(".ia-form"); if (af) { af.insertAdjacentHTML("afterbegin", "<p class='iv-msg info'>Please give access on the <a href='view.php?" + selfQuery() + "'>Inventory access page</a> instead of this form.</p>"); }
    }
  }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", run); } else { run(); }
})();
