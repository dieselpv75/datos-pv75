(function () {
  "use strict";
  if (window.top !== window.self) { document.body.textContent = "Esta app no se puede abrir dentro de otra página."; return; }
  // ---------- Esquema de la ficha ----------
  var COLS = ["Inicial", "30 min", "60 min"];
  function R(k, l, u, o) { o = o || {}; return { k: k, l: l, u: u || "", lo: o.lo, hi: o.hi, ref: o.ref || "", panel: !!o.panel, calc: o.calc }; }

  var ALT = [
    R("kw", "Potencia", "kW", { panel: true }),
    R("kvar", "Potencia reactiva", "kVAr", { panel: true }),
    R("tcsh", "Temp. cojinete SH", "°C"),
    R("tcsih", "Temp. cojinete SIH", "°C"),
    R("pac", "Presión aceite cojinetes alternador", "kg/cm²"),
    R("tac", "Temp. aceite", "°C")
  ];
  var MOTOR = [
    R("paa", "Presión aceite antes filtro", "kg/cm²", { lo: 6.1, hi: 7.8, ref: "6,1 a 7,8" }),
    R("pad", "Presión aceite después de filtro", "kg/cm²", { lo: 5.8, hi: 7.4, ref: "5,8 a 7,4" }),
    R("pda", "Presión diferencial aceite", "kg/cm²", { hi: 0.6, ref: "< 0,6", calc: ["paa", "pad"] }),
    R("taa", "Temp. aceite antes de cambiador", "°C"),
    R("tad", "Temp. aceite después de cambiador", "°C", { lo: 50, hi: 70, ref: "50 a 70" }),
    R("pwa", "Presión agua alta temperatura", "kg/cm²", { lo: 3.4, hi: 5, ref: "3,4 a 5" }),
    R("twa", "Temp. agua alta temperatura [1]", "°C", { lo: 65, hi: 85, ref: "65 a 85" }),
    R("pwb", "Presión agua baja temperatura", "kg/cm²", { lo: 3.8, hi: 5.1, ref: "3,8 a 5,1" }),
    R("twb", "Temp. agua baja temperatura", "°C", { hi: 45, ref: "≤ 45" }),
    R("pga", "Presión gasoil antes filtro", "kg/cm²"),
    R("pgd", "Presión gasoil después filtro", "kg/cm²", { lo: 2, hi: 4.5, ref: "2 a 4,5" }),
    R("pdg", "Presión diferencial gasoil", "kg/cm²", { hi: 1, ref: "< 1", calc: ["pga", "pgd"] }),
    R("pas", "Presión aire sobrealimentación", "kg/cm²", { lo: 0.9, hi: 1.4, ref: "0,9 a 1,4" }),
    R("tava", "Temp. aire admisión lado A (volante)", "°C"),
    R("tadA", "Temp. aire admisión lado A (distribución)", "°C"),
    R("tbd", "Temp. aire admisión lado B (distribución)", "°C"),
    R("tbv", "Temp. aire admisión lado B (volante)", "°C"),
    R("pca", "Presión cárter", "mm c.a.", { lo: 5, hi: 23, ref: "5 a 23" }),
    R("crem", "Pos. cremallera bomba inyección", "mm", { lo: 11.8, hi: 15.8, ref: "11,8 a 15,8", panel: true })
  ];
  var CYL = [], i;
  for (i = 1; i <= 8; i++) CYL.push(R("a" + i, "Temp. cilindro A" + i + " (" + i + ")", "°C", { hi: 550, ref: "≤ 550" }));
  CYL.push(R("ta", "Temp. turbo lado A", "°C", { hi: 610, ref: "≤ 610" }));
  for (i = 1; i <= 8; i++) CYL.push(R("b" + i, "Temp. cilindro B" + i + " (" + (8 + i) + ")", "°C", { hi: 550, ref: "≤ 550" }));
  CYL.push(R("tb", "Temp. turbo lado B", "°C", { hi: 610, ref: "≤ 610" }));
  CYL.push(R("media", "Media motor", "°C"));
  var CYL_ONLY = CYL.filter(function (r) { return /^[ab]\d$/.test(r.k); }).map(function (r) { return r.k; });

  var VIB_ALT = [["alsh", "Cojinete alternador lado SH"], ["alsih", "Cojinete alternador lado SIH"]];
  var VIB_MOT = [["td", "Turbo distribución", ["Horiz.", "Axial"]], ["tv", "Turbo volante", ["Horiz.", "Axial"]]];
  for (i = 1; i <= 8; i++) VIB_MOT.push(["c" + i, "Bancada C" + i, ["Horiz."]]);

  var SECTIONS = [
    { id: "arr", t: "Arranque" }, { id: "alt", t: "Alternador" }, { id: "m1", t: "Motor 1 SH" },
    { id: "m2", t: "Motor 2 SIH" }, { id: "vib", t: "Vibraciones" }, { id: "fin", t: "Fugas" }
  ];

  // ---------- Estado ----------
  var cur = null;          // PV abierto: {id,g,d,fecha,ot,obs,v,updated,section}
  var view = { n: "home" };
  var db = null, dbDocs = {}, dbReady = false, timer = null, saving = false, queue = null, localOnly = false, lastStatus = "Cargando…", lastErr = false;
  var section = "arr", resetArmed = 0, delArmed = 0;
  var $ = function (s) { return document.querySelector(s); };

  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function today() { var n = new Date(); return n.getFullYear() + "-" + p2(n.getMonth() + 1) + "-" + p2(n.getDate()); }
  function hms(ms) { var d = new Date(ms); return p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }
  function dur(ms, tenths) { var t = Math.max(0, ms), s = Math.floor(t / 1000); return p2(Math.floor(s / 3600)) + ":" + p2(Math.floor(s / 60) % 60) + ":" + p2(s % 60) + (tenths ? "." + Math.floor((t % 1000) / 100) : ""); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(s) { if (s == null || s === "") return NaN; return parseFloat(String(s).replace(",", ".")); }
  function hex(s) { return s.split("").map(function (c) { return c.charCodeAt(0).toString(16); }).join(""); }
  function unhex(h) { var o = ""; for (var j = 0; j + 1 < h.length; j += 2) o += String.fromCharCode(parseInt(h.substr(j, 2), 16)); return o; }
  // Solo deja pasar PV con la forma esperada: lo que no encaja se descarta.
  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/, KEY_RE = /^[A-Za-z0-9_.]{1,64}$/;
  function clean(p) {
    if (!p || typeof p !== "object") return null;
    var g = Number(p.grupo), dz = String(p.diesel || "").toUpperCase();
    if ((g !== 1 && g !== 2) || (dz !== "A" && dz !== "B")) return null;
    var f = typeof p.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.fecha) ? p.fecha : null;
    if (!f) return null;
    var v = Object.create(null), src = p.v && typeof p.v === "object" ? p.v : {};
    Object.keys(src).forEach(function (k) { if (KEY_RE.test(k) && (typeof src[k] === "string" || typeof src[k] === "number")) v[k] = String(src[k]).slice(0, 2000); });
    return { grupo: g, diesel: dz, fecha: f, ot: String(p.ot == null ? "" : p.ot).slice(0, 40), obs: String(p.obs == null ? "" : p.obs).slice(0, 5000), v: Object.assign({}, v), updated: Number(p.updated) || 0 };
  }
  // ---------- Almacén cifrado ----------
  // Los PV viven descifrados solo en memoria (store) mientras la app está desbloqueada.
  // En el aparato se guardan cifrados con AES-256-GCM; la clave sale del PIN (PBKDF2-SHA-256)
  // y nunca se guarda. Claves en localStorage: gdx_meta (sal + verificador), gdx_fails
  // (intentos fallidos), gdv_<id> (cada PV cifrado). gde_<id> = formato antiguo sin cifrar.
  var storageOk = true, vkey = null, vmeta = null, unlocked = false, store = Object.create(null);
  var ITER = 600000, TE = new TextEncoder(), TD = new TextDecoder();
  function b64(buf) { var x = "", u = new Uint8Array(buf); for (var j = 0; j < u.length; j++) x += String.fromCharCode(u[j]); return btoa(x); }
  function unb64(t) { var x = atob(String(t)), u = new Uint8Array(x.length); for (var j = 0; j < x.length; j++) u[j] = x.charCodeAt(j); return u; }
  function lsRaw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsKeys(prefix) { var o = []; try { for (var j = 0; j < localStorage.length; j++) { var k = localStorage.key(j); if (k && k.indexOf(prefix) === 0) o.push(k); } } catch (e) {} return o; }
  function deriveKey(pin, salt, iter) {
    return crypto.subtle.importKey("raw", TE.encode(pin), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function encObj(key, obj, aad) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: TE.encode(aad) }, key, TE.encode(JSON.stringify(obj))).then(function (ct) { return { iv: b64(iv), ct: b64(ct) }; });
  }
  function decObj(key, box, aad) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: TE.encode(aad) }, key, unb64(box.ct)).then(function (pt) { return JSON.parse(TD.decode(pt)); });
  }
  function readMeta() { try { var m = JSON.parse(lsRaw("gdx_meta") || "null"); return m && m.salt && m.check && m.iter ? m : null; } catch (e) { return null; } }
  // Guardado cifrado en cola: cada PV se escribe en orden y la última versión gana.
  var pq = Promise.resolve(), pending = Object.create(null);
  function persist(id) {
    pending[id] = true;
    pq = pq.then(function () {
      if (!pending[id] || !vkey) return; delete pending[id];
      var d = store[id];
      if (!d) { try { localStorage.removeItem("gdv_" + id); localStorage.removeItem("gde_" + id); } catch (e) {} return; }
      return encObj(vkey, d, "gdv_" + id).then(function (box) {
        try { localStorage.setItem("gdv_" + id, JSON.stringify(box)); localStorage.removeItem("gde_" + id); storageOk = true; }
        catch (e) { storageOk = false; setStatus("No se puede guardar", true); }
      });
    }).catch(function () { storageOk = false; setStatus("Error al cifrar", true); });
    return pq;
  }
  function lsGet(id) { return ID_RE.test(id) && store[id] ? JSON.parse(JSON.stringify(store[id])) : null; }
  function lsSet(id, o) { if (!unlocked || !ID_RE.test(id)) return; var c = clean(o); if (!c) return; store[id] = c; persist(id); }
  function lsDel(id) { delete store[id]; persist(id); }
  function lsAll() { var o = {}; Object.keys(store).forEach(function (k) { o[k] = store[k]; }); return o; }
  function legacyAll() { var o = {}; lsKeys("gde_").forEach(function (k) { var id = k.slice(4); if (!ID_RE.test(id)) return; try { var d = clean(JSON.parse(lsRaw(k))); if (d) o[id] = d; } catch (e) {} }); return o; }
  // Carga y descifra todos los PV; pasa al formato cifrado lo que quede sin cifrar.
  function loadVault() {
    store = Object.create(null);
    var keys = lsKeys("gdv_");
    return Promise.all(keys.map(function (k) {
      var id = k.slice(4); if (!ID_RE.test(id)) return null;
      var box; try { box = JSON.parse(lsRaw(k)); } catch (e) { return null; }
      return decObj(vkey, box, k).then(function (d) { var c = clean(d); if (c) store[id] = c; }, function () { /* manipulado o ilegible: se ignora */ });
    })).then(function () {
      var old = legacyAll();
      Object.keys(old).forEach(function (id) { if (!store[id] || (old[id].updated || 0) > (store[id].updated || 0)) store[id] = old[id]; persist(id); });
      return pq;
    });
  }
  function allDocs() { return dbReady ? dbDocs : lsAll(); }
  function gTag(g) { return g === 1 ? "I" : "II"; }
  function fmtDate(f) { return f.split("-").reverse().join("/"); }

  // ---------- Guardado ----------
  function payload() { return { fecha: cur.fecha, grupo: cur.g, diesel: cur.d, ot: cur.ot, obs: cur.obs, v: cur.v, updated: Date.now() }; }
  function setStatus(t, err) { lastStatus = t; lastErr = !!err; var s = $("#status"); if (s) { s.textContent = t; s.className = "status" + (err ? " err" : ""); } }
  function touch() {
    cur.updated = Date.now();
    lsSet(cur.id, payload());
    setStatus("Guardando…");
    clearTimeout(timer);
    timer = setTimeout(function () { timer = null; enqueue(); }, 600);
  }
  function enqueue() {
    queue = { id: cur.id, data: payload() };
    if (!db) { setStatus(storageOk ? "Guardado" : "No se puede guardar", !storageOk); return; }
    drain();
  }
  function drain() {
    if (saving || !queue || !db) return;
    saving = true;
    var q = queue; queue = null;
    db.doc("tomas/" + q.id).set(q.data).then(function () { if (!queue && !timer) setStatus("Guardado"); }, function () { setStatus("Error al guardar", true); }).then(function () { saving = false; if (queue) drain(); });
  }
  function flushNow() { if (timer && cur) { clearTimeout(timer); timer = null; enqueue(); } }
  function setVal(k, val) { if (val === "" || val == null) delete cur.v[k]; else cur.v[k] = val; touch(); }
  function val(k) { return cur.v[k] == null ? "" : cur.v[k]; }

  // ---------- Navegación ----------
  function route() {
    flushNow();
    var h = location.hash.slice(1), m;
    if ((m = /^g([12])-([ab])$/i.exec(h))) view = { n: "list", g: +m[1], d: m[2].toUpperCase() };
    else if ((m = /^g([12])$/.exec(h))) view = { n: "diesel", g: +m[1] };
    else if ((m = /^pv-([0-9a-f]+)$/.exec(h))) view = { n: "pv", id: unhex(m[1]) };
    else view = { n: "home" };
    cur = null;
    if (!unlocked) return renderLock();
    if (view.n === "pv") openPV(view.id);
    render();
    window.scrollTo(0, 0);
  }
  function openPV(id) {
    var d = dbDocs[id], l = lsGet(id);
    if (l && (!d || (l.updated || 0) > (d.updated || 0))) d = l;
    if (!d) return;
    cur = { id: id, g: d.grupo, d: d.diesel, fecha: d.fecha, ot: d.ot || "", obs: d.obs || "", v: Object.assign({}, d.v || {}), updated: d.updated || 0 };
  }
  function newPV(g, d) {
    var id = "pv" + Date.now().toString(36);
    cur = { id: id, g: g, d: d, fecha: today(), ot: "", obs: "", v: {}, updated: Date.now() };
    section = "arr";
    lsSet(id, payload());
    enqueue();
    location.hash = "pv-" + hex(id);
  }

  // ---------- Pintado ----------
  function head() {
    var back = "", ttl = "", extra = "";
    if (view.n === "home") ttl = "Prueba de vigilancia<small>Grupos electrógenos diésel</small>";
    else if (view.n === "diesel") { back = ""; ttl = "Grupo " + view.g + "<small>Elige diésel</small>"; }
    else if (view.n === "list") { back = "#g" + view.g; ttl = "Grupo " + view.g + " · Diésel " + view.d; }
    else if (cur) {
      back = "#g" + cur.g + "-" + cur.d; ttl = "G" + esc(cur.g) + " · Diésel " + esc(cur.d) + "<small>" + esc(fmtDate(cur.fecha)) + "</small>";
      extra = '<nav class="tabs" role="tablist">' +
        SECTIONS.map(function (s) { return '<button role="tab" data-s="' + s.id + '" aria-selected="' + (s.id === section) + '">' + s.t + "</button>"; }).join("") + "</nav>";
    } else { back = "#"; ttl = "PV"; }
    if (view.n === "diesel") back = "#";
    $("#head").innerHTML = '<div class="bar">' + (back ? '<a class="back" href="' + back + '" aria-label="Atrás">←</a>' : "") + '<div class="ttl">' + ttl + '</div>' + (view.n === "pv" && cur ? '<button class="btn" type="button" data-exp="1">Excel</button>' : "") + '<span class="status' + (lastErr ? " err" : "") + '" id="status" role="status">' + esc(lastStatus) + "</span></div>" + extra;
  }
  function count(g, d) { var n = 0, ds = allDocs(); Object.keys(ds).forEach(function (k) { if (ds[k].grupo === g && (!d || ds[k].diesel === d)) n++; }); return n; }
  function plural(n) { return n + (n === 1 ? " PV" : " PV"); }
  function render() {
    if (!unlocked) return renderLock();
    head();
    var m = $("#main");
    if (view.n === "home") {
      m.innerHTML = '<div class="tiles">' + [1, 2].map(function (g) { return '<a class="tile" href="#g' + g + '"><span>Grupo</span><b>' + g + "</b><small>" + plural(count(g)) + "</small></a>"; }).join("") + "</div>" + homeExtras();
    } else if (view.n === "diesel") {
      m.innerHTML = '<div class="tiles">' + ["A", "B"].map(function (d) { return '<a class="tile" href="#g' + view.g + "-" + d + '"><span>Diésel</span><b>' + d + "</b><small>" + plural(count(view.g, d)) + "</small></a>"; }).join("") + "</div>";
    } else if (view.n === "list") {
      var ds = allDocs(), arr = Object.keys(ds).map(function (k) { return Object.assign({ id: k }, ds[k]); }).filter(function (o) { return o.grupo === view.g && o.diesel === view.d; })
        .sort(function (a, b) { return (b.fecha || "").localeCompare(a.fecha || "") || (b.updated || 0) - (a.updated || 0); });
      m.innerHTML = '<button class="btn pri" type="button" id="btnNew" style="width:100%">+ Nuevo PV</button>' + (arr.length ? '<div class="list">' + arr.map(function (o) {
        return '<div class="item"><a href="#pv-' + hex(o.id) + '"><b>' + esc(fmtDate(o.fecha)) + (o.ot ? " · OT " + esc(o.ot) : "") + "</b><small>" + Object.keys(o.v || {}).length + ' datos' + (function () { var n = outOf(o.v || {}, "m1").length + outOf(o.v || {}, "m2").length; return n ? ' · <span class="w">⚠ ' + n + ' fuera de rango</span>' : ""; })() + '</small></a><button class="btn danger" type="button" data-del="' + esc(o.id) + '">Eliminar</button></div>';
      }).join("") + "</div>" : '<div class="empty">' + (dbReady || localOnly ? "No hay PV guardados en este diésel. Pulsa «Nuevo PV»." : "Cargando…") + "</div>");
    } else if (cur) {
      var body = { arr: secArr, alt: secAlt, m1: function () { return secMotor("m1", 1, "SH"); }, m2: function () { return secMotor("m2", 2, "SIH"); }, vib: secVib, fin: secFin }[section]();
      m.innerHTML = body;
      if (section === "m1" || section === "m2") { spread(section); autoObs(section); }
      tick();
    } else {
      m.innerHTML = '<div class="empty">' + (dbReady || localOnly ? 'No se encuentra este PV. <a href="#" style="text-decoration:underline">Volver al inicio</a>' : "Cargando…") + "</div>";
    }
  }

  function flag(r, v) {
    var n = num(v); if (isNaN(n)) return "";
    if (r.lo != null && n < r.lo) return "bad";
    if (r.hi != null && n > r.hi) return "bad";
    return "";
  }
  function inp(k, o) {
    o = o || {};
    return '<input type="text" inputmode="' + (o.mode || "decimal") + '" autocomplete="off" enterkeyhint="next" id="f_' + k.replace(/\./g, "_") + '" data-k="' + k + '"' + (o.r ? ' data-r="' + o.r + '"' : "") +
      ' placeholder="' + esc(o.ph || "") + '" aria-label="' + esc(o.al || "") + '" value="' + esc(val(k)) + '"' + (o.cls ? ' class="' + o.cls + '"' : "") + (o.ro ? ' readonly tabindex="-1"' : "") + ">";
  }
  function obsIn(k) { return '<input type="text" class="obsin full" autocomplete="off" id="f_obs_' + k.replace(/\./g, "_") + '" data-k="obs.' + k + '" placeholder="Observaciones" aria-label="Observaciones" value="' + esc(val("obs." + k)) + '">'; }
  function obsBox(k, label) { return '<section class="card"><h3>Observaciones' + (label ? " · " + label : "") + '</h3><div class="auto" id="auto_' + k + '" hidden></div><textarea id="obs_' + k + '" data-k="obs.' + k + '" aria-label="Observaciones">' + esc(val("obs." + k)) + "</textarea></section>"; }
  function rowN(prefix, r, idx) {
    var cells = "";
    for (var c = 0; c < 3; c++) {
      var k = prefix + "." + r.k + "." + c;
      cells += inp(k, { ph: ["Ini", "30", "60"][c], al: r.l + " " + COLS[c], cls: (c === 0 ? "" : flag(r, val(k))) + (r.calc ? " calc" : ""), ro: !!r.calc, r: prefix + "|" + idx });
    }
    return '<div class="row"><div class="rl"><div class="n">' + esc(r.l) + (r.panel ? "<em>panel</em>" : "") + (r.calc ? "<em>auto</em>" : "") + "</div>" + (r.ref ? '<span class="ref">Normal ' + esc(r.ref) + (r.u ? " " + esc(r.u) : "") + "</span>" : "") +
      '</div><div class="rl"><span class="u">' + esc(r.u) + '</span></div><div class="cols c3">' + cells + "</div></div>";
  }
  function head3() { return '<div class="colhead">' + COLS.map(function (c, i) { return "<span>" + c + (i === 0 ? "<br><small>sin rango</small>" : "") + "</span>"; }).join("") + "</div>"; }
  function single(k, label, unit, o) {
    o = o || {};
    return '<div class="single"><div class="n">' + esc(label) + '<span class="u2">' + esc(unit) + (o.live ? ' · <span class="live" data-live="' + o.live + '"></span>' : "") + '</span></div><div class="inl">' +
      inp(k, { mode: o.mode || "decimal", ph: o.ph || "", al: label }) + (o.btns || "") + "</div>" + (o.obs ? obsIn(o.obs) : "") + "</div>";
  }
  function yn(k, label) {
    var v = val(k);
    return '<div class="single"><div class="n">' + esc(label) + '</div><div class="yn" data-yn="' + k + '"><button type="button" data-v="SI" aria-pressed="' + (v === "SI") + '">SÍ</button><button type="button" data-v="NO" aria-pressed="' + (v === "NO") + '">NO</button></div></div>';
  }
  var B = function (act, txt, cls) { return '<button class="btn ' + (cls || "") + '" type="button" data-act="' + act + '">' + txt + "</button>"; };

  function secArr() {
    return '<section class="card"><div class="meta"><div><label for="fecha">Fecha</label><input type="date" id="fecha" value="' + esc(cur.fecha) + '"></div><div><label for="ot">Nº OT</label>' +
      '<input type="text" id="ot" inputmode="numeric" autocomplete="off" value="' + esc(cur.ot) + '"></div></div></section>' +
      '<section class="card"><h2>9.1 Previo arranque GDE</h2><h3>Compresores</h3>' +
      single("arr.ca_i", "Presión aire compresor c.a. inicial", "kg/cm²") +
      single("arr.ca_f", "Presión aire compresor c.a. final arranque", "kg/cm²") +
      single("arr.cc_i", "Presión aire compresor c.c. inicial", "kg/cm²") +
      single("arr.cc_f", "Presión aire compresor c.c. final arranque", "kg/cm²") +
      single("arr.tcomp", "Tiempo funcionamiento compresor", "hh:mm:ss", { mode: "text", ph: "00:00:00", live: "t_comp", btns: B("stcomp", "Stop", "stop") }) +
      yn("arr.vaciar", "9.1.2 Vaciar tanques recogida de fugas") + "</section>" +
      '<section class="card"><h2>9.2 Cronómetro del PV</h2><div class="clock"><div class="big" id="clock">00:00:00.0</div><div class="st" id="clockSt"></div>' +
      '<div class="actions">' + B("start", "▶ Start PV", "pri") + B("stop", "■ Stop PV", "stop") + B("reset", "Reiniciar", "danger") + "</div></div>" +
      single("arr.hini", "Hora inicio arranque GDE", "hh:mm:ss", { mode: "text", ph: "00:00:00" }) +
      single("arr.hfin", "Hora final parado GDE", "hh:mm:ss", { mode: "text", ph: "00:00:00" }) +
      single("arr.t_el", "9.2.2 Tiempo parcial apertura electroválvula a corte soft-start", "s", { live: "t_el", btns: B("stel", "Stop", "stop"), obs: "arr.t_el" }) +
      single("arr.t_tot", "9.2.3 Tiempo total de arranque", "hh:mm:ss", { mode: "text", ph: "00:00:00", live: "t_tot", btns: B("sttot", "Stop", "stop"), obs: "arr.t_tot" }) +
      single("arr.t_ine", "9.4 Tiempo inercia paro", "s", { live: "t_ine", btns: B("inestart", "Start", "pri") + B("inestop", "Stop", "stop"), obs: "arr.t_ine" }) +
      "</section>" +
      '<section class="card"><h3>9.6 · Datos del registro S/C</h3>' +
      single("arr.t_arr", "Tiempo de arranque", "s") + single("arr.t_320", "320 rpm", "s") +
      single("arr.t_per", "Permisivo", "s") + single("arr.t_49", "49 Hz", "s") + "</section>" + obsBox("arr");
  }
  function secAlt() {
    return '<section class="card"><h2>9.3 Alternador</h2><p class="note">Grupo ' + gTag(cur.g) + '. «panel» = dato de los paneles de la sala de cuadros de control; el resto, en sala de motores.</p>' + head3() + ALT.map(function (r, i) { return rowN("alt", r, i); }).join("") + "</section>" + obsBox("alt");
  }
  function secMotor(p, n, side) {
    var title = "Motor " + n + " (" + side + ")";
    return '<section class="card"><h2>' + title + '</h2><p class="note">' + "[1] Temp. mínima circuito de alta ≥ 55 °C. «panel» = dato de sala de cuadros de control.</p>" + head3() +
      MOTOR.map(function (r, i) { return rowN(p, r, i); }).join("") + "</section>" +
      '<section class="card"><h2>' + title + ' · cilindros</h2><p class="note">Dif. máxima de temperatura entre cilindros: 60 °C.</p>' + head3() +
      CYL.map(function (r, i) { return rowN(p + "c", r, i); }).join("") + '<div class="spread" id="spread_' + p + '"></div></section>' + obsBox(p);
  }
  function vibRows(p) {
    return VIB_MOT.map(function (m) {
      var cols = m[2], cells = cols.map(function (c, ci) { return inp(p + "." + m[0] + "." + ci, { ph: c, al: m[1] + " " + c }); }).join("");
      return '<div class="row"><div class="rl"><div class="n">' + m[1] + '</div><span class="u">' + (cols.length === 2 ? "Horiz. · Axial" : "Horiz.") + '</span></div><div class="cols c' + (cols.length === 2 ? 2 : 1) + '">' + cells + "</div></div>";
    }).join("");
  }
  function secVib() {
    var alt = VIB_ALT.map(function (a) {
      var cells = ["Vert.", "Horiz.", "Axial"].map(function (c, ci) { return inp("vib.al_" + a[0] + "." + ci, { ph: c, al: a[1] + " " + c }); }).join("");
      return '<div class="row"><div class="rl"><div class="n">' + a[1] + '</div><span class="u">Vert. · Horiz. · Axial</span></div><div class="cols c3">' + cells + "</div></div>";
    }).join("");
    return '<section class="card"><h2>9.3.2 Control de vibraciones</h2><p class="note">Unidades: mm/s.</p><h3>Alternador</h3>' + alt + "</section>" +
      '<section class="card"><h3>Motor 1 (SH)</h3>' + vibRows("vib1") + "</section>" +
      '<section class="card"><h3>Motor 2 (SIH)</h3>' + vibRows("vib2") + "</section>" + obsBox("vib");
  }
  function secFin() {
    return '<section class="card"><h2>9.5 Recogida de fugas de gasoil</h2>' +
      single("fug.m1", "Pérdidas gasoil final PV motor 1 SH", "ml") + single("fug.m2", "Pérdidas gasoil final PV motor 2 SIH", "ml") + "</section>" +
      '<section class="card"><h3>Observaciones generales</h3><textarea id="obs" aria-label="Observaciones generales">' + esc(cur.obs) + "</textarea></section>" +
      '<section class="card"><div class="actions"><button class="btn pri" type="button" id="btnXls">Exportar Excel</button><button class="btn" type="button" id="btnCopy">Copiar resumen</button><button class="btn danger" type="button" id="btnDel">Eliminar este PV</button></div></section>';
  }

  // Fuera de rango: se calcula a partir de los valores, así desaparece sola si corriges el dato.
  function outOf(v, p) {
    var L = [], g = function (k) { return v[k] == null ? "" : v[k]; };
    function chk(pre, rows) {
      rows.forEach(function (r) {
        if (r.lo == null && r.hi == null) return;
        for (var c = 1; c < 3; c++) { var x = g(pre + "." + r.k + "." + c); if (flag(r, x) === "bad") L.push(r.l + " (" + COLS[c] + "): " + x + " " + r.u + " · normal " + r.ref + " " + r.u); }
      });
    }
    chk(p, MOTOR); chk(p + "c", CYL);
    for (var c = 0; c < 3; c++) {
      var vals = CYL_ONLY.map(function (k) { return num(g(p + "c." + k + "." + c)); }).filter(function (n) { return !isNaN(n); });
      if (vals.length > 1) { var d = Math.max.apply(null, vals) - Math.min.apply(null, vals); if (c > 0 && d > 60) L.push("Diferencia entre cilindros (" + COLS[c] + "): " + Math.round(d) + " °C · máx. 60 °C"); }
    }
    return L;
  }
  function autoObs(p) {
    var el = $("#auto_" + p); if (!el) return;
    var L = outOf(cur.v, p);
    el.hidden = !L.length;
    el.innerHTML = L.length ? "<b>Fuera de rango (automático)</b>" + L.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") : "";
  }
  // Presión diferencial = antes de filtro − después de filtro (aceite y gasoil), por columna.
  function fmtNum(x) { return String(Math.round(x * 100) / 100).replace(".", ","); }
  function recalc(p, c) {
    var changed = false;
    MOTOR.forEach(function (r) {
      if (!r.calc) return;
      var a = num(val(p + "." + r.calc[0] + "." + c)), b = num(val(p + "." + r.calc[1] + "." + c)), k = p + "." + r.k + "." + c;
      var nv = isNaN(a) || isNaN(b) ? "" : fmtNum(a - b);
      if (nv !== val(k)) { if (nv) cur.v[k] = nv; else delete cur.v[k]; changed = true; }
      var el = document.getElementById("f_" + k.replace(/\./g, "_"));
      if (el) { el.value = nv; el.classList.toggle("bad", c > 0 && flag(r, nv) === "bad"); }
    });
    if (changed) touch();
  }
  function spread(p) {
    var el = $("#spread_" + p); if (!el) return;
    var out = [];
    for (var c = 0; c < 3; c++) {
      var vals = CYL_ONLY.map(function (k) { return num(val(p + "c." + k + "." + c)); }).filter(function (n) { return !isNaN(n); });
      if (vals.length < 2) { out.push(COLS[c] + ": –"); continue; }
      var d = Math.max.apply(null, vals) - Math.min.apply(null, vals), mean = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      out.push(COLS[c] + ": dif. " + Math.round(d) + (c > 0 && d > 60 ? ' <span class="w">⚠ &gt; 60</span>' : "") + " · media cilindros " + mean.toFixed(0));
    }
    el.innerHTML = out.join("<br>");
  }

  // ---------- Cronómetros ----------
  function clk() { var t0 = num(val("arr.t0")), t1 = num(val("arr.t1")); return { t0: t0, t1: t1, has: !isNaN(t0), run: !isNaN(t0) && isNaN(t1) }; }
  function tick() {
    if (!cur || section !== "arr") return;
    var c = clk(), now = Date.now();
    var el = $("#clock"); if (!el) return;
    el.textContent = c.has ? dur((c.run ? now : c.t1) - c.t0, true) : "00:00:00.0";
    $("#clockSt").textContent = !c.has ? "Sin iniciar" : c.run ? "En marcha desde " + hms(c.t0) : "Parado a las " + hms(c.t1);
    var ine0 = num(val("arr.ine0")), ineRun = !isNaN(ine0) && !val("arr.t_ine");
    var live = { t_el: c.run && !val("arr.t_el") ? ((now - c.t0) / 1000).toFixed(1) + " s" : "", t_tot: c.run && !val("arr.t_tot") ? dur(now - c.t0, true) : "", t_comp: c.run && !val("arr.tcomp") ? dur(now - c.t0, true) : "", t_ine: ineRun ? ((now - ine0) / 1000).toFixed(1) + " s" : "" };
    document.querySelectorAll("[data-live]").forEach(function (n) { n.textContent = live[n.dataset.live]; });
    var dis = { start: c.has, stop: !c.run, stel: !(c.run && !val("arr.t_el")), sttot: !(c.run && !val("arr.t_tot")), stcomp: !(c.run && !val("arr.tcomp")), inestart: ineRun || !!val("arr.t_ine"), inestop: !ineRun, reset: !c.has && isNaN(ine0) };
    document.querySelectorAll("[data-act]").forEach(function (b) { b.disabled = !!dis[b.dataset.act]; });
  }
  function act(a) {
    var now = Date.now(), c = clk();
    if (a === "start" && !c.has) { cur.v["arr.t0"] = String(now); cur.v["arr.hini"] = hms(now); }
    else if (a === "stop" && c.run) { cur.v["arr.t1"] = String(now); cur.v["arr.hfin"] = hms(now); }
    else if (a === "stel" && c.run) cur.v["arr.t_el"] = ((now - c.t0) / 1000).toFixed(1);
    else if (a === "stcomp" && c.run) cur.v["arr.tcomp"] = dur(now - c.t0, false);
    else if (a === "sttot" && c.run) cur.v["arr.t_tot"] = dur(now - c.t0, false);
    else if (a === "inestart") { cur.v["arr.ine0"] = String(now); delete cur.v["arr.t_ine"]; }
    else if (a === "inestop") { var i0 = num(val("arr.ine0")); if (!isNaN(i0)) cur.v["arr.t_ine"] = ((now - i0) / 1000).toFixed(1); if (c.run) { cur.v["arr.t1"] = String(now); cur.v["arr.hfin"] = hms(now); if (!val("arr.t_tot")) cur.v["arr.t_tot"] = dur(now - c.t0, false); } }
    else if (a === "reset") {
      if (!resetArmed || now - resetArmed > 4000) { resetArmed = now; toast("Toca otra vez Reiniciar para borrar los tiempos"); return; }
      resetArmed = 0;
      ["t0", "t1", "hini", "hfin", "tcomp", "t_el", "t_tot", "ine0", "t_ine"].forEach(function (k) { delete cur.v["arr." + k]; });
    } else return;
    touch(); render();
  }

  // ---------- Eventos ----------
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!cur) return;
    if (t.dataset && t.dataset.k) {
      setVal(t.dataset.k, t.tagName === "TEXTAREA" ? t.value : t.value.trim());
      if (t.dataset.r) {
        var pr = t.dataset.r.split("|"), pre = pr[0], idx = +pr[1];
        var row = pre === "alt" ? ALT[idx] : (pre.slice(-1) === "c" ? CYL[idx] : MOTOR[idx]);
        if (pre === "m1" || pre === "m2") recalc(pre, +t.dataset.k.split(".").pop());
        t.classList.toggle("bad", !/\.0$/.test(t.dataset.k) && flag(row, t.value) === "bad");
        if (pre === "m1c") spread("m1"); if (pre === "m2c") spread("m2");
        if (/^m[12]c?$/.test(pre)) autoObs(pre.slice(0, 2));
      }
    } else if (t.id === "obs") { cur.obs = t.value; touch(); }
    else if (t.id === "ot") { cur.ot = t.value.trim(); touch(); }
  });
  document.addEventListener("change", function (e) {
    if (cur && e.target.id === "fecha" && e.target.value) { cur.fecha = e.target.value; touch(); head(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.dataset && e.target.dataset.k) {
      e.preventDefault();
      var all = Array.prototype.slice.call(document.querySelectorAll("input[data-k]:not([readonly])")), n = all[all.indexOf(e.target) + 1];
      if (n) n.focus();
    }
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "btnNew") return newPV(view.g, view.d);
    if (b.dataset.del) return delPV(b);
    if (!cur) return;
    if (b.dataset.exp || b.id === "btnXls") return exportXlsx();
    if (b.dataset.s) { section = b.dataset.s; render(); window.scrollTo(0, 0); return; }
    if (b.dataset.act) return act(b.dataset.act);
    if (b.parentElement.dataset.yn) { var k = b.parentElement.dataset.yn, v = b.dataset.v; setVal(k, cur.v[k] === v ? "" : v); render(); return; }
    if (b.id === "btnCopy") return copySummary();
    if (b.id === "btnDel") {
      var now = Date.now();
      if (!delArmed || now - delArmed > 4000) { delArmed = now; b.textContent = "¿Seguro? Toca otra vez"; return; }
      var id = cur.id, g = cur.g, d = cur.d;
      clearTimeout(timer); timer = null; queue = null; lsDel(id); cur = null;
      (db ? db.doc("tomas/" + id).delete() : Promise.resolve()).then(function () { toast("PV eliminado"); }, function () { toast("No se pudo eliminar"); });
      delete dbDocs[id]; location.hash = "g" + g + "-" + d;
    }
  });

  var delId = null, delAt = 0;
  function delPV(b) {
    var id = b.dataset.del, now = Date.now();
    if (delId !== id || now - delAt > 4000) { delId = id; delAt = now; b.textContent = "¿Seguro?"; return; }
    delId = null; lsDel(id); delete dbDocs[id];
    (db ? db.doc("tomas/" + id).delete() : Promise.resolve()).then(function () { toast("PV eliminado"); }, function () { toast("No se pudo eliminar"); });
    render();
  }
  var ARR_ROWS = [["arr.ca_i", "Presión aire compresor c.a. inicial", "kg/cm²"], ["arr.ca_f", "Presión aire compresor c.a. final arranque", "kg/cm²"], ["arr.cc_i", "Presión aire compresor c.c. inicial", "kg/cm²"], ["arr.cc_f", "Presión aire compresor c.c. final arranque", "kg/cm²"], ["arr.tcomp", "Tiempo funcionamiento compresor", "hh:mm:ss"], ["arr.vaciar", "9.1.2 Vaciar tanques recogida de fugas", "SI/NO"], ["arr.hini", "Hora inicio arranque GDE", "hh:mm:ss"], ["arr.hfin", "Hora final parado GDE", "hh:mm:ss"], ["arr.t_el", "9.2.2 Tiempo parcial apertura electroválvula a corte soft-start", "s"], ["arr.t_tot", "9.2.3 Tiempo total de arranque", "hh:mm:ss"], ["arr.t_ine", "9.4 Tiempo inercia paro", "s"], ["arr.t_arr", "9.6 Tiempo de arranque", "s"], ["arr.t_320", "9.6 320 rpm", "s"], ["arr.t_per", "9.6 Permisivo", "s"], ["arr.t_49", "9.6 49 Hz", "s"]];
  function cell(s) { var t = String(s == null ? "" : s).trim(); return t !== "" && /^-?\d+([.,]\d+)?$/.test(t) ? parseFloat(t.replace(",", ".")) : t; }
  function exportXlsx() {
    if (typeof XLSX === "undefined") { toast("No se pudo cargar el generador de Excel"); return; }
    (function () {
      var wb = XLSX.utils.book_new(), v = cur.v;
      var g = function (k) { return cell(v[k]); }, o = function (k) { return v["obs." + k] || ""; };
      function add(name, rows, w) { var ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = (w || [44, 10, 14, 14, 14, 30]).map(function (x) { return { wch: x }; }); XLSX.utils.book_append_sheet(wb, ws, name); }
      add("PV", [["Prueba de vigilancia GDE"], ["Grupo", cur.g], ["Diésel", cur.d], ["Fecha", fmtDate(cur.fecha)], ["Nº OT", cur.ot], [], ["Observaciones generales", cur.obs]], [28, 40]);
      add("Arranque", [["Concepto", "Unidad", "Valor", "Observaciones"]].concat(ARR_ROWS.map(function (r) { return [r[1], r[2], g(r[0]), o(r[0])]; }), [[], ["Observaciones arranque", "", o("arr")]]), [58, 10, 14, 40]);
      add("Alternador", [["Concepto", "Unidad", "Inicial", "30 min", "60 min"]].concat(ALT.map(function (r) { return [r.l, r.u, g("alt." + r.k + ".0"), g("alt." + r.k + ".1"), g("alt." + r.k + ".2")]; }), [[], ["Observaciones", "", o("alt")]]));
      [["m1", "Motor 1 SH"], ["m2", "Motor 2 SIH"]].forEach(function (m) {
        var rows = [["Concepto", "Unidad", "Inicial", "30 min", "60 min", "Referencia"]];
        MOTOR.forEach(function (r) { rows.push([r.l, r.u, g(m[0] + "." + r.k + ".0"), g(m[0] + "." + r.k + ".1"), g(m[0] + "." + r.k + ".2"), r.ref]); });
        CYL.forEach(function (r) { rows.push([r.l, r.u, g(m[0] + "c." + r.k + ".0"), g(m[0] + "c." + r.k + ".1"), g(m[0] + "c." + r.k + ".2"), r.ref]); });
        rows.push([], ["Observaciones", "", o(m[0])]);
        var fr = outOf(v, m[0]); if (fr.length) { rows.push([], ["Fuera de rango (automático)"]); fr.forEach(function (x) { rows.push([x]); }); }
        add(m[1], rows);
      });
      var vr = [["Equipo", "Punto", "Vertical", "Horizontal", "Axial"]];
      VIB_ALT.forEach(function (a) { vr.push(["Alternador", a[1], g("vib.al_" + a[0] + ".0"), g("vib.al_" + a[0] + ".1"), g("vib.al_" + a[0] + ".2")]); });
      [["vib1", "Motor 1 (SH)"], ["vib2", "Motor 2 (SIH)"]].forEach(function (m) { VIB_MOT.forEach(function (x) { vr.push([m[1], x[1], "", g(m[0] + "." + x[0] + ".0"), x[2].length === 2 ? g(m[0] + "." + x[0] + ".1") : ""]); }); });
      vr.push([], ["Unidades: mm/s"], ["Observaciones", "", o("vib")]);
      add("Vibraciones", vr, [14, 32, 12, 12, 12]);
      add("Fugas", [["Concepto", "Unidad", "Valor"], ["Pérdidas gasoil final PV motor 1 SH", "ml", g("fug.m1")], ["Pérdidas gasoil final PV motor 2 SIH", "ml", g("fug.m2")]], [44, 10, 14]);
      var buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      saveFile("PV_G" + cur.g + "_" + cur.d + "_" + cur.fecha + ".xlsx", new Blob([buf], { type: XLSX_MIME }));
    })();
  }

  function toast(t) { var el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 2200); }
  function copySummary() {
    var L = ["PV GDE · Grupo " + gTag(cur.g) + " · Diésel " + cur.d + " · " + fmtDate(cur.fecha) + (cur.ot ? " · OT " + cur.ot : "")];
    function line(label, ks) { var vs = ks.map(function (k) { return val(k) || "–"; }); if (vs.some(function (x) { return x !== "–"; })) L.push(label + ": " + vs.join(" / ")); }
    ALT.forEach(function (r) { line("Alt " + r.l + " (" + r.u + ")", [0, 1, 2].map(function (c) { return "alt." + r.k + "." + c; })); });
    [["m1", "Motor 1 SH"], ["m2", "Motor 2 SIH"]].forEach(function (m) {
      MOTOR.forEach(function (r) { line(m[1] + " " + r.l + " (" + r.u + ")", [0, 1, 2].map(function (c) { return m[0] + "." + r.k + "." + c; })); });
      CYL.forEach(function (r) { line(m[1] + " " + r.l, [0, 1, 2].map(function (c) { return m[0] + "c." + r.k + "." + c; })); });
    });
    Object.keys(cur.v).filter(function (k) { return /^(arr|fug|vib|obs)/.test(k) && !/^arr\.(t0|t1|ine0)$/.test(k); }).sort().forEach(function (k) { L.push(k + ": " + cur.v[k]); });
    ["m1", "m2"].forEach(function (p) { outOf(cur.v, p).forEach(function (x) { L.push("⚠ " + (p === "m1" ? "Motor 1 SH" : "Motor 2 SIH") + " · " + x); }); });
    if (cur.obs) L.push("Obs: " + cur.obs);
    var txt = L.join("\n");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast("Resumen copiado"); }, function () { toast("No se pudo copiar"); });
  }

  // ---------- Arranque ----------
  window.addEventListener("hashchange", route);
  setInterval(tick, 100);
  // ---------- App instalable: guardar ficheros, copias, instalación ----------
  var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  function download(name, blob) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    toast("Descargado: " + name);
  }
  // Abre el menú Compartir del aparato (correo, Drive, WhatsApp…). Si no existe, descarga el fichero.
  function saveFile(name, blob) {
    var file = null;
    try { file = new File([blob], name, { type: blob.type }); } catch (e) {}
    if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () { toast("Listo"); }, function (e) { if (e && e.name === "AbortError") return; download(name, blob); });
      return;
    }
    download(name, blob);
  }
  function backupAll() {
    var o = lsAll(), n = Object.keys(o).length;
    if (!n) { toast("No hay PV que copiar"); return; }
    if (!vkey || !vmeta) return;
    encObj(vkey, { pvs: o }, "toma-pv-copia").then(function (box) {
      var file = { app: "toma-pv", version: 2, cifrado: "AES-256-GCM / PBKDF2-SHA-256", salt: vmeta.salt, iter: vmeta.iter, iv: box.iv, ct: box.ct };
      saveFile("copia_PV_" + today() + ".json", new Blob([JSON.stringify(file)], { type: "application/json" }));
    }, function () { toast("No se pudo cifrar la copia"); });
  }
  function mergePVs(pvs) {
    var n = 0;
    Object.keys(pvs).forEach(function (id) {
      if (!ID_RE.test(id)) return;
      var p = clean(pvs[id]); if (!p) return;
      var mine = lsGet(id);
      if (!mine || (p.updated || 0) > (mine.updated || 0)) { lsSet(id, p); n++; }
    });
    pq.then(function () { toast(storageOk ? (n ? "Restaurados " + n + " PV" : "Ya tenías todos esos PV") : "No hay espacio para guardar"); render(); });
  }
  function restore(file) {
    if (file.size > 20 * 1024 * 1024) { toast("Ese fichero es demasiado grande"); return; }
    var r = new FileReader();
    r.onload = function () {
      var data; try { data = JSON.parse(r.result); } catch (e) { toast("Ese fichero no es una copia válida"); return; }
      if (data && data.version === 2 && data.salt && data.iv && data.ct) {
        var iter = Math.min(Math.max(Number(data.iter) || ITER, 100000), 5000000);
        askPin("PIN de la copia", "Escribe el PIN del aparato donde se hizo la copia.", false).then(function (pin) {
          if (pin == null) return;
          toast("Descifrando…");
          deriveKey(pin, unb64(data.salt), iter).then(function (k) { return decObj(k, data, "toma-pv-copia"); })
            .then(function (o) { if (!o || typeof o.pvs !== "object") throw 0; mergePVs(o.pvs); }, function () { toast("PIN incorrecto o copia dañada"); });
        });
        return;
      }
      var pvs = data && data.pvs; if (!pvs || typeof pvs !== "object") { toast("Ese fichero no es una copia válida"); return; }
      mergePVs(pvs); // copia antigua sin cifrar
    };
    r.readAsText(file);
  }
  var deferredPrompt = null;
  function isStandalone() { return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function homeExtras() {
    var inst = "";
    if (!isStandalone()) {
      if (deferredPrompt) inst = '<div class="actions" style="justify-content:flex-start;margin-bottom:10px"><button class="btn pri" type="button" id="btnInstall">Instalar app</button></div>';
      else if (isIOS()) inst = '<p class="note">Para instalarla: en Safari, botón Compartir y «Añadir a pantalla de inicio».</p>';
      else inst = '<p class="note">Para instalarla: menú del navegador (⋮) y «Instalar aplicación» o «Añadir a pantalla de inicio».</p>';
    }
    return '<a class="btn pri" href="ayuda.html" style="display:flex;align-items:center;justify-content:center;gap:10px;font-size:18px;min-height:52px">Tutorial · cómo se usa la app</a>' +
      '<section class="card"><h3>Datos y copia</h3>' + inst +
      '<p class="note">Los PV se guardan solo en este aparato y la app funciona sin cobertura. Haz una copia de vez en cuando: si borras los datos del navegador o desinstalas la app, se pierden. La copia también sirve para pasar los PV a otro aparato.</p>' +
      '<div class="actions" style="justify-content:flex-start"><button class="btn" type="button" id="btnBackup">Hacer copia</button><button class="btn" type="button" id="btnRestore">Restaurar copia</button></div>' +
      '</section><section class="card"><h3>Seguridad</h3><p class="note">Los PV están cifrados en este aparato con tu PIN. La app se bloquea sola tras 10 minutos sin usarla. La copia de seguridad también va cifrada: para restaurarla hace falta el PIN del aparato donde se hizo.</p>' +
      '<div class="actions" style="justify-content:flex-start"><button class="btn pri" type="button" id="btnLock">Bloquear ahora</button><button class="btn" type="button" id="btnPin">Cambiar PIN</button><button class="btn danger" type="button" id="btnWipe">Borrar todos los datos</button></div>' +
      '<p class="note" style="margin-top:10px"><a href="seguridad.html">Cómo protege los datos esta app</a></p>' +
      '<input type="file" id="fileImp" accept=".json,application/json" hidden></section>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "btnBackup") backupAll();
    else if (b.id === "btnRestore") { var f = $("#fileImp"); if (f) { f.value = ""; f.click(); } }
    else if (b.id === "btnInstall" && deferredPrompt) {
      var p = deferredPrompt; deferredPrompt = null;
      p.prompt(); (p.userChoice || Promise.resolve()).then(function () { if (view.n === "home") render(); });
    }
  });
  document.addEventListener("change", function (e) { if (e.target.id === "fileImp" && e.target.files && e.target.files[0]) restore(e.target.files[0]); });
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredPrompt = e; if (view.n === "home") render(); });
  window.addEventListener("appinstalled", function () { deferredPrompt = null; toast("App instalada"); if (view.n === "home") render(); });
  // Si otra pestaña o la app instalada cambia los datos, refresca las listas
  window.addEventListener("storage", function (e) {
    if (!e.key || !unlocked) return;
    if (e.key === "gdx_meta" || e.key === null) { lockNow(); return; } // PIN cambiado o datos borrados en otra pestaña
    if (e.key.indexOf("gdv_") !== 0) return;
    var id = e.key.slice(4); if (!ID_RE.test(id)) return;
    if (!e.newValue) { delete store[id]; if (view.n !== "pv") render(); return; }
    var box; try { box = JSON.parse(e.newValue); } catch (x) { return; }
    decObj(vkey, box, e.key).then(function (d) { var c = clean(d); if (c) { store[id] = c; if (view.n !== "pv") render(); } }, function () {});
  });
  // Guarda lo pendiente al salir o al pasar la app a segundo plano
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (cur) lsSet(cur.id, payload()); }
    else if (unlocked && hiddenAt && Date.now() - hiddenAt > HIDDEN_LOCK_MS) lockNow();
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
    // Cuando llega una versión nueva, recarga una vez para usarla ya (sin esperar a la siguiente apertura).
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || reloaded) { hadController = true; return; }
      reloaded = true; if (cur) lsSet(cur.id, payload()); pq.then(function () { location.reload(); });
    });
  }
  // ---------- PIN y bloqueo ----------
  var IDLE_LOCK_MS = 10 * 60 * 1000, HIDDEN_LOCK_MS = 2 * 60 * 1000, lastAct = Date.now(), hiddenAt = 0, wipeArmed = 0;
  var PIN_RE = /^\d{6,12}$/;
  ["pointerdown", "keydown", "input", "scroll"].forEach(function (ev) { document.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true, capture: true }); });
  setInterval(function () { if (unlocked && Date.now() - lastAct > IDLE_LOCK_MS) lockNow(); }, 15000);
  function fails() { try { var f = JSON.parse(lsRaw("gdx_fails") || "null"); return f && typeof f.n === "number" ? f : { n: 0, until: 0 }; } catch (e) { return { n: 0, until: 0 }; } }
  function setFails(f) { try { if (f.n) localStorage.setItem("gdx_fails", JSON.stringify(f)); else localStorage.removeItem("gdx_fails"); } catch (e) {} }
  function lockNow() {
    if (!unlocked) return;
    if (cur) lsSet(cur.id, payload());
    unlocked = false; cur = null; clearTimeout(timer); timer = null;
    renderLock();
    pq.then(function () { if (!unlocked) { vkey = null; store = Object.create(null); } });
  }
  function lockHead(t) { $("#head").innerHTML = '<div class="bar"><div class="ttl">Toma de datos PV<small>' + esc(t) + "</small></div></div>"; }
  function renderLock(msg) {
    vmeta = readMeta();
    var first = !vmeta, f = fails(), wait = Math.max(0, f.until - Date.now());
    lockHead(first ? "Primer uso" : "Bloqueada");
    $("#main").innerHTML = '<section class="card lock"><h2>' + (first ? "Crea tu PIN" : "Introduce tu PIN") + "</h2>" +
      (first ? '<p class="note">Los datos de los PV se guardan <b>cifrados</b> en este aparato y solo se abren con tu PIN. Usa de 6 a 12 cifras (mejor 8 o más) y no lo compartas.</p><p class="note"><b>Si olvidas el PIN, los PV de este aparato no se pueden recuperar.</b> Haz copias de seguridad de vez en cuando.</p>' : '<p class="note">La app se bloquea sola tras 10 minutos sin usarla o al volver de otra app pasados 2 minutos.</p>') +
      '<form id="pinForm" autocomplete="off"><label class="lbl" for="pin1">' + (first ? "PIN nuevo" : "PIN") + '</label><input type="password" id="pin1" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="off"' + (wait ? " disabled" : "") + ">" +
      (first ? '<label class="lbl" for="pin2" style="margin-top:12px">Repite el PIN</label><input type="password" id="pin2" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="off">' : "") +
      '<button class="btn pri" type="submit" id="pinGo" style="width:100%;margin-top:14px"' + (wait ? " disabled" : "") + ">" + (first ? "Crear PIN" : "Desbloquear") + "</button></form>" +
      '<p class="pinmsg" id="pinMsg" role="alert">' + esc(msg || (wait ? "Demasiados intentos. Espera " + Math.ceil(wait / 1000) + " s." : "")) + "</p>" +
      (first ? "" : '<button class="btn danger" type="button" id="btnForgot" style="width:100%">He olvidado el PIN</button>') + "</section>";
    if (wait) setTimeout(function () { if (!unlocked) renderLock(); }, Math.min(wait, 1000) + 50);
    var i1 = $("#pin1"); if (i1 && !wait) setTimeout(function () { try { i1.focus(); } catch (e) {} }, 50);
  }
  function pinMsg(t) { var m = $("#pinMsg"); if (m) m.textContent = t; }
  function unlockWith(key) {
    vkey = key; unlocked = true; setFails({ n: 0, until: 0 }); lastAct = Date.now();
    setStatus("Descifrando…");
    return loadVault().then(function () { setStatus(storageOk ? "Guardado" : "No se puede guardar", !storageOk); route(); });
  }
  document.addEventListener("submit", function (e) {
    if (e.target.id !== "pinForm") return;
    e.preventDefault();
    var p1 = $("#pin1").value, go = $("#pinGo");
    if (!vmeta) {
      var p2v = $("#pin2").value;
      if (!PIN_RE.test(p1)) return pinMsg("El PIN tiene que tener de 6 a 12 cifras.");
      if (/^(\d)\1+$/.test(p1) || "0123456789012".indexOf(p1) >= 0 || "9876543210987".indexOf(p1) >= 0) return pinMsg("Ese PIN es demasiado fácil. Elige otro.");
      if (p1 !== p2v) return pinMsg("Los dos PIN no coinciden.");
      go.disabled = true; go.textContent = "Creando…";
      var salt = crypto.getRandomValues(new Uint8Array(16));
      deriveKey(p1, salt, ITER).then(function (k) {
        return encObj(k, "ok", "gdx_meta").then(function (check) {
          vmeta = { v: 1, salt: b64(salt), iter: ITER, check: check };
          localStorage.setItem("gdx_meta", JSON.stringify(vmeta));
          return unlockWith(k);
        });
      }).catch(function () { go.disabled = false; go.textContent = "Crear PIN"; pinMsg("No se pudo crear el PIN en este navegador."); });
      return;
    }
    var f = fails(); if (f.until > Date.now()) return renderLock();
    if (!p1) return pinMsg("Escribe tu PIN.");
    go.disabled = true; go.textContent = "Comprobando…";
    deriveKey(p1, unb64(vmeta.salt), vmeta.iter).then(function (k) {
      return decObj(k, vmeta.check, "gdx_meta").then(function (v) { if (v !== "ok") throw 0; return unlockWith(k); });
    }).catch(function () {
      var g = fails(); g.n++; g.until = g.n >= 5 ? Date.now() + Math.min(30000 * Math.pow(2, g.n - 5), 15 * 60000) : 0; setFails(g);
      renderLock(g.until ? "" : "PIN incorrecto. Te quedan " + (5 - g.n) + " intentos antes de una espera.");
    });
  });
  // Ventana propia para pedir un PIN (copia de seguridad, cambio de PIN)
  function askPin(title, text, confirm2) {
    return new Promise(function (resolve) {
      var ov = document.createElement("div"); ov.className = "modal";
      ov.innerHTML = '<form class="card" autocomplete="off"><h2>' + esc(title) + '</h2><p class="note">' + esc(text) + '</p><input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="12" class="m1" aria-label="PIN">' +
        (confirm2 ? '<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="12" class="m2" aria-label="Repite el PIN" placeholder="Repite el PIN" style="margin-top:10px">' : "") +
        '<p class="pinmsg" role="alert"></p><div class="actions"><button class="btn" type="button" data-x="1">Cancelar</button><button class="btn pri" type="submit">Aceptar</button></div></form>';
      document.body.appendChild(ov);
      var fm = ov.querySelector("form"), m1 = ov.querySelector(".m1"), m2 = ov.querySelector(".m2"), msg = ov.querySelector(".pinmsg");
      setTimeout(function () { try { m1.focus(); } catch (e) {} }, 50);
      function done(v) { ov.remove(); resolve(v); }
      ov.querySelector("[data-x]").addEventListener("click", function () { done(null); });
      fm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!PIN_RE.test(m1.value)) { msg.textContent = "El PIN tiene que tener de 6 a 12 cifras."; return; }
        if (m2 && m1.value !== m2.value) { msg.textContent = "Los dos PIN no coinciden."; return; }
        done(m1.value);
      });
    });
  }
  function changePin() {
    askPin("PIN actual", "Para cambiar el PIN, escribe primero el actual.", false).then(function (old) {
      if (old == null) return;
      deriveKey(old, unb64(vmeta.salt), vmeta.iter).then(function (k) { return decObj(k, vmeta.check, "gdx_meta"); }).then(function (v) {
        if (v !== "ok") throw 0;
        return askPin("PIN nuevo", "De 6 a 12 cifras. Las copias hechas con el PIN anterior siguen abriéndose con el anterior.", true).then(function (nw) {
          if (nw == null) return;
          toast("Cambiando el PIN…");
          var salt = crypto.getRandomValues(new Uint8Array(16));
          return pq.then(function () { return deriveKey(nw, salt, ITER); }).then(function (nk) {
            var ids = Object.keys(store);
            return Promise.all(ids.map(function (id) { return encObj(nk, store[id], "gdv_" + id); })).then(function (boxes) {
              return encObj(nk, "ok", "gdx_meta").then(function (check) {
                var meta = { v: 1, salt: b64(salt), iter: ITER, check: check }, backup = {};
                ids.forEach(function (id) { backup[id] = lsRaw("gdv_" + id); }); var oldMeta = lsRaw("gdx_meta");
                try { ids.forEach(function (id, j) { localStorage.setItem("gdv_" + id, JSON.stringify(boxes[j])); }); localStorage.setItem("gdx_meta", JSON.stringify(meta)); }
                catch (e) { ids.forEach(function (id) { try { if (backup[id] != null) localStorage.setItem("gdv_" + id, backup[id]); } catch (x) {} }); try { localStorage.setItem("gdx_meta", oldMeta); } catch (x) {} throw e; }
                vkey = nk; vmeta = meta; toast("PIN cambiado");
              });
            });
          });
        });
      }).catch(function () { toast("PIN incorrecto o no se pudo cambiar"); });
    });
  }
  function wipeAll() {
    lsKeys("gdv_").concat(lsKeys("gde_"), lsKeys("gdx_")).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    vkey = null; vmeta = null; store = Object.create(null); unlocked = false; cur = null; location.hash = ""; renderLock("Datos borrados. Crea un PIN nuevo para empezar.");
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "btnLock") lockNow();
    else if (b.id === "btnPin") changePin();
    else if (b.id === "btnForgot" || b.id === "btnWipe") {
      var now = Date.now();
      if (!wipeArmed || now - wipeArmed > 5000) { wipeArmed = now; b.textContent = b.id === "btnForgot" ? "Se borrarán TODOS los PV. Toca otra vez para confirmar" : "¿Seguro? Toca otra vez para borrar TODO"; return; }
      wipeArmed = 0; wipeAll();
    }
  });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  try { localStorage.setItem("gdx__test", "1"); localStorage.removeItem("gdx__test"); } catch (e) { storageOk = false; }
  if (!(window.crypto && crypto.subtle && window.isSecureContext)) {
    lockHead("No disponible");
    $("#main").innerHTML = '<section class="card"><h2>Navegador no compatible</h2><p class="note">Este navegador no permite cifrar los datos. Abre la app en Chrome o Safari actualizados, desde su dirección https.</p></section>';
  } else if (!storageOk) {
    lockHead("No disponible");
    $("#main").innerHTML = '<section class="card"><h2>No se puede guardar</h2><p class="note">El navegador no deja guardar datos (modo incógnito o memoria llena). Sal del modo incógnito o libera espacio.</p></section>';
  } else renderLock();
})();
