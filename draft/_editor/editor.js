// Entwurfs-Editor für tools.integri.de/draft/…: Wortlaut direkt auf der Seite ändern.
// Einbinden (eine Zeile vor </body>): <script src="/draft/_editor/editor.js" defer></script>
// Aktiv nur mit ?bearbeiten=1. Speichert über den Worker entwurf-editor als einen Commit in die HTML-Datei im Repo
// integri-tools (draft/_editor/worker.js). Nur Wortlaut, kein Markup: Aufbau, Bilder, Links, Stil bleiben im Chat.
// Anleitung: draft/_editor/README.md
(function () {
  "use strict";
  if (!/[?&]bearbeiten=1(&|$)/.test(location.search)) return;

  var WORKER = "https://entwurf-editor.empty-unit-c43c.workers.dev";
  var SCHLUESSEL = "entwurf-editor-schluessel";
  var OFFEN = "entwurf-editor-offen:" + location.pathname;
  var INLINE = { a: 1, abbr: 1, b: 1, bdi: 1, bdo: 1, br: 1, button: 1, cite: 1, code: 1, data: 1, dfn: 1, em: 1, i: 1, img: 1, kbd: 1, label: 1, mark: 1, q: 1, s: 1, samp: 1, small: 1, span: 1, strong: 1, sub: 1, sup: 1, time: 1, u: 1, var: 1, wbr: 1 };
  var LEER = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1 };
  var AUS = { script: 1, style: 1, noscript: 1, template: 1, svg: 1, head: 1, title: 1, textarea: 1, select: 1, option: 1, iframe: 1, canvas: 1, video: 1, audio: 1, object: 1, html: 1, body: 1 };

  var einheiten = [], leiste, status, zahl, knopfSpeichern, knopfVerwerfen, beschaeftigt = false;

  function tag(e) { return e.tagName.toLowerCase(); }
  function fasse(s) { return String(s).replace(/[ \t\n\r\f]+/g, " "); }
  function ausgenommen(e) { return e.id === "navi" || (e.id && e.id.indexOf("ee-") === 0) || e.hasAttribute("data-editor-aus"); }
  function nurInline(e) {
    for (var i = 0; i < e.children.length; i++) {
      var c = e.children[i];
      if (!INLINE[tag(c)] || !nurInline(c)) return false;
    }
    return true;
  }
  // Bearbeitbar ist das größte Element, das nur Text und Auszeichnung (b, em, a, span, br …) enthält:
  // Überschriften, Absätze, Listenpunkte, Knöpfe, Beschriftungen, kurze Textkästen.
  function finde(wurzel) {
    var aus = [];
    (function geh(e) {
      for (var i = 0; i < e.children.length; i++) {
        var c = e.children[i];
        if (AUS[tag(c)] || ausgenommen(c)) continue;
        if (nurInline(c) && /\S/.test(c.textContent)) aus.push(c); else geh(c);
      }
    })(wurzel);
    return aus;
  }
  // Textstücke zwischen den Tags (gleiche Regel wie luecken() im Worker)
  function luecken(e) {
    var aus = [], cur = "";
    (function geh(k) {
      for (var i = 0; i < k.childNodes.length; i++) {
        var c = k.childNodes[i];
        if (c.nodeType === 3) cur += c.data;
        else if (c.nodeType === 1) {
          aus.push(cur); cur = "";
          if (!LEER[tag(c)]) { geh(c); aus.push(cur); cur = ""; }
        }
      }
    })(e);
    aus.push(cur);
    return aus;
  }
  function bau(e) {
    var t = [];
    for (var i = 0; i < e.children.length; i++) { var c = e.children[i], n = tag(c); t.push(n + (LEER[n] ? "" : "(" + bau(c) + ")")); }
    return t.join(",");
  }
  function wortlaut(e) { return fasse(luecken(e).join("")).trim(); }
  // Pfad im Quelltext: n-tes Element gleichen Namens je Ebene, tbody durchsichtig (wie allePfade() im Worker)
  function kinder(e) {
    var aus = [];
    for (var i = 0; i < e.children.length; i++) { var c = e.children[i]; if (tag(c) === "tbody") aus = aus.concat(kinder(c)); else aus.push(c); }
    return aus;
  }
  function pfad(e) {
    var teile = [];
    while (e && e.nodeType === 1) {
      var p = e.parentElement;
      while (p && tag(p) === "tbody") p = p.parentElement;
      var geschw = p ? kinder(p) : [e], nr = 0;
      for (var i = 0; i < geschw.length && geschw[i] !== e; i++) if (tag(geschw[i]) === tag(e)) nr++;
      teile.unshift(tag(e) + ":" + nr);
      e = p;
    }
    return teile.join("/");
  }
  function neuerText(jetzt, alt) {
    var t = alt.indexOf("\u00a0") >= 0 ? jetzt : jetzt.replace(/\u00a0/g, " ");
    return fasse(t);
  }

  // ---------- Quelltext holen: nur, was dort genauso steht, ist bearbeitbar ----------

  function quelltext() {
    return fetch(location.pathname + "?editor=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("Quelltext nicht lesbar (" + r.status + ")");
      return r.text();
    }).then(function (t) { return new DOMParser().parseFromString(t, "text/html"); });
  }
  function schluesselVon(e) { return tag(e) + "\u0001" + wortlaut(e); }
  function gruppiere(liste) {
    var g = {};
    liste.forEach(function (e) { var k = schluesselVon(e); (g[k] = g[k] || []).push(e); });
    return g;
  }

  // ---------- Oberfläche ----------

  function css() {
    var s = document.createElement("style");
    s.id = "ee-stil";
    s.textContent =
      "#ee-leiste{position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;align-items:center;gap:14px;padding:8px 16px;" +
      "background:#1f2a30;color:#fff;font:14px/1.3 system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25)}" +
      "#ee-leiste b{font-weight:600}#ee-leiste .ee-status{flex:1;color:#cfd8dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "#ee-leiste .ee-zahl{background:#f5c400;color:#1f2a30;border-radius:10px;padding:2px 9px;font-weight:600}" +
      "#ee-leiste button{font:inherit;border:1px solid #90a4ae;background:transparent;color:#fff;border-radius:6px;padding:5px 12px;cursor:pointer}" +
      "#ee-leiste button.ee-haupt{background:#2e9d5b;border-color:#2e9d5b}#ee-leiste button:disabled{opacity:.4;cursor:default}" +
      "#ee-leiste a{color:#cfd8dc;font-size:13px}#ee-platz{height:46px}" +
      ".ee-einheit{outline:1px dashed rgba(0,120,212,.35)!important;outline-offset:2px;cursor:text!important;-webkit-user-select:text!important;user-select:text!important}" +
      ".ee-einheit:hover{outline:1px dashed rgba(0,120,212,.95)!important}" +
      ".ee-einheit:focus{outline:2px solid #0078d4!important;box-shadow:0 0 0 4px rgba(0,120,212,.15)}" +
      ".ee-geaendert{background-color:rgba(255,214,0,.38)!important;outline:2px solid #e0a800!important}" +
      ".ee-kaputt{outline:2px solid #d00!important;background-color:rgba(255,0,0,.12)!important}" +
      ".ee-gespeichert{outline:2px solid #2e9d5b!important}" +
      "#ee-dialog{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:15px/1.4 system-ui,-apple-system,Arial,sans-serif}" +
      "#ee-dialog form{background:#fff;color:#1f2a30;border-radius:10px;padding:22px 24px;width:min(420px,90vw);box-shadow:0 10px 40px rgba(0,0,0,.3)}" +
      "#ee-dialog input{width:100%;box-sizing:border-box;font:inherit;padding:8px 10px;margin:12px 0;border:1px solid #b0bec5;border-radius:6px}" +
      "#ee-dialog button{font:inherit;padding:7px 14px;border-radius:6px;border:0;background:#2e9d5b;color:#fff;cursor:pointer}" +
      "#ee-dialog .ee-fehler{color:#c00;min-height:1.3em;font-size:14px}";
    document.head.appendChild(s);
  }
  function knopf(text, klasse, tun) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = text; if (klasse) b.className = klasse;
    b.addEventListener("click", tun); return b;
  }
  function baueLeiste() {
    leiste = document.createElement("div"); leiste.id = "ee-leiste";
    var titel = document.createElement("b"); titel.textContent = "Bearbeiten";
    status = document.createElement("span"); status.className = "ee-status";
    zahl = document.createElement("span"); zahl.className = "ee-zahl";
    knopfVerwerfen = knopf("Verwerfen", "", verwerfen);
    knopfSpeichern = knopf("Speichern", "ee-haupt", speichern);
    var ende = document.createElement("a");
    ende.href = location.pathname + location.search.replace(/([?&])bearbeiten=1(&|$)/, "$1").replace(/[?&]$/, "") + location.hash;
    ende.textContent = "Beenden";
    leiste.append(titel, status, zahl, knopfVerwerfen, knopfSpeichern, ende);
    var platz = document.createElement("div"); platz.id = "ee-platz";
    document.body.insertBefore(platz, document.body.firstChild);
    document.body.appendChild(leiste);
  }
  function melde(text) { status.textContent = text; status.title = text; }
  function zaehle() {
    var g = 0, k = 0;
    einheiten.forEach(function (u) { if (u.zustand === "geaendert") g++; if (u.zustand === "kaputt") k++; });
    zahl.textContent = g === 1 ? "1 Änderung" : g + " Änderungen";
    zahl.style.display = g ? "" : "none";
    knopfSpeichern.disabled = beschaeftigt || !g || k > 0;
    knopfVerwerfen.disabled = beschaeftigt || !(g || k);
    if (k) melde("Eine Stelle hat ihre Formatierung verloren (rot). Mit Esc darin zurücksetzen.");
    return g;
  }

  // ---------- Bearbeiten ----------

  function pruefe(u) {
    var e = u.el;
    // Vom Browser beim Leeren eingefügte <br> wieder entfernen
    e.querySelectorAll("br").forEach(function (b) { if (!b.__eeOriginal) b.remove(); });
    var jetzt = luecken(e);
    if (bau(e) !== u.bau || jetzt.length !== u.luecken.length) u.zustand = "kaputt";
    else {
      var anders = false;
      for (var i = 0; i < jetzt.length; i++) if (neuerText(jetzt[i], u.luecken[i]) !== fasse(u.luecken[i])) anders = true;
      u.zustand = anders ? "geaendert" : "";
    }
    e.classList.toggle("ee-geaendert", u.zustand === "geaendert");
    e.classList.toggle("ee-kaputt", u.zustand === "kaputt");
    if (u.zustand) e.classList.remove("ee-gespeichert");
    zaehle();
  }
  function zuruecksetzen(u) { u.el.innerHTML = u.html; merkeBr(u.el); pruefe(u); }
  function merkeBr(e) { e.querySelectorAll("br").forEach(function (b) { b.__eeOriginal = true; }); }
  function verwerfen() {
    if (!confirm("Alle ungespeicherten Änderungen auf dieser Seite verwerfen?")) return;
    einheiten.forEach(function (u) { if (u.zustand) zuruecksetzen(u); });
    melde("Verworfen.");
  }

  function mache(u) {
    var e = u.el;
    merkeBr(e);
    e.contentEditable = "true";
    e.spellcheck = true;
    e.classList.add("ee-einheit");
    e.addEventListener("input", function () { pruefe(u); });
    e.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); e.blur(); return; }
      if (ev.key === "Escape") { ev.preventDefault(); zuruecksetzen(u); e.blur(); return; }
      if ((ev.metaKey || ev.ctrlKey) && /^[biu]$/i.test(ev.key)) { ev.preventDefault(); return; }
      if (ev.key === " " && /^(button|a|summary|label)$/.test(tag(e))) { ev.preventDefault(); document.execCommand("insertText", false, " "); }
    });
    e.addEventListener("paste", function (ev) {
      ev.preventDefault();
      var t = (ev.clipboardData || window.clipboardData).getData("text/plain") || "";
      document.execCommand("insertText", false, t.replace(/\s+/g, " "));
    });
    e.addEventListener("drop", function (ev) { ev.preventDefault(); });
  }

  // Links, Knöpfe, Aufklapper und Beschriftungen reagieren im Bearbeiten-Modus nicht auf Klicks
  function klicksAbfangen() {
    document.addEventListener("click", function (ev) {
      if (leiste.contains(ev.target)) return;
      var z = ev.target.closest && ev.target.closest("a, button, summary, label");
      if (z && !z.closest("#ee-dialog")) ev.preventDefault();
    }, true);
    window.addEventListener("beforeunload", function (ev) {
      if (einheiten.some(function (u) { return u.zustand; })) { ev.preventDefault(); ev.returnValue = ""; }
    });
  }

  // ---------- Speichern ----------

  function speichern() {
    var geaendert = einheiten.filter(function (u) { return u.zustand === "geaendert"; });
    if (!geaendert.length) return;
    var aenderungen = geaendert.map(function (u) {
      var jetzt = luecken(u.el), l = [];
      for (var i = 0; i < jetzt.length; i++) {
        var neu = neuerText(jetzt[i], u.luecken[i]);
        if (neu !== fasse(u.luecken[i])) l.push({ i: i, alt: fasse(u.luecken[i]), neu: neu });
      }
      return { tag: u.tag, pfad: u.pfad, text: u.text, bau: u.bau, luecken: l };
    });
    beschaeftigt = true; zaehle(); melde("Speichert …");
    fetch(WORKER + "/speichern", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Schluessel": localStorage.getItem(SCHLUESSEL) || "" },
      body: JSON.stringify({ datei: location.pathname, aenderungen: aenderungen }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, d: d }; });
    }).then(function (x) {
      beschaeftigt = false;
      if (x.status === 401) { localStorage.removeItem(SCHLUESSEL); zaehle(); melde("Schlüssel ungültig. Bitte Seite neu laden und Schlüssel neu eingeben."); return; }
      if (x.status !== 200) { zaehle(); melde("Nicht gespeichert: " + (x.d.fehler || "Fehler " + x.status)); return; }
      var erwartet = [];
      geaendert.forEach(function (u) {
        u.luecken = luecken(u.el); u.text = wortlaut(u.el); u.html = u.el.innerHTML; u.zustand = "";
        u.el.classList.remove("ee-geaendert"); u.el.classList.add("ee-gespeichert");
        erwartet.push({ tag: u.tag, text: u.text });
      });
      zaehle();
      var offen = { erwartet: erwartet, zeit: Date.now(), commit: x.d.commit };
      try { localStorage.setItem(OFFEN, JSON.stringify(offen)); } catch (e) { /* egal */ }
      warteAufLive(offen);
    }).catch(function (e) { beschaeftigt = false; zaehle(); melde("Nicht gespeichert: " + e.message); });
  }

  // Nach dem Speichern: Pages baut neu. Nachsehen, bis die neuen Wortlaute in der ausgelieferten Datei stehen.
  var warteTimer = null;
  function warteAufLive(offen) {
    clearTimeout(warteTimer);
    var start = offen.zeit;
    (function frage() {
      var sek = Math.round((Date.now() - start) / 1000);
      melde("Gespeichert (Commit " + String(offen.commit || "").slice(0, 7) + "). Wird veröffentlicht … " + sek + " s");
      quelltext().then(function (doc) {
        var texte = {};
        finde(doc.body).forEach(function (e) { texte[schluesselVon(e)] = true; });
        var fertig = offen.erwartet.every(function (x) { return texte[x.tag + "\u0001" + x.text]; });
        if (fertig) {
          try { localStorage.removeItem(OFFEN); } catch (e) { /* egal */ }
          melde("Live: Die Änderungen stehen auf tools.integri.de (nach " + Math.round((Date.now() - start) / 1000) + " s).");
          return;
        }
        if (Date.now() - start > 10 * 60 * 1000) { melde("Gespeichert, aber nach 10 Minuten noch nicht live. Später neu laden."); return; }
        warteTimer = setTimeout(frage, 8000);
      }).catch(function () { warteTimer = setTimeout(frage, 10000); });
    })();
  }

  // ---------- Schlüssel ----------

  function fragSchluessel(fehler) {
    return new Promise(function (fertig) {
      var d = document.createElement("div"); d.id = "ee-dialog";
      d.innerHTML = '<form><b>Entwurfs-Editor</b><div>Persönlichen Schlüssel eingeben. Er bleibt nur in diesem Browser gespeichert.</div>' +
        '<input type="password" autocomplete="off" placeholder="Schlüssel"><div class="ee-fehler"></div><button type="submit">Weiter</button></form>';
      document.body.appendChild(d);
      var f = d.querySelector("form"), feld = d.querySelector("input"), meldung = d.querySelector(".ee-fehler");
      meldung.textContent = fehler || "";
      feld.focus();
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var s = feld.value.trim(); if (!s) return;
        meldung.textContent = "Prüft …";
        pruefeSchluessel(s).then(function (wer) {
          if (!wer) { meldung.textContent = "Schlüssel passt nicht."; return; }
          localStorage.setItem(SCHLUESSEL, s); d.remove(); fertig(wer);
        }).catch(function (e) { meldung.textContent = "Keine Verbindung: " + e.message; });
      });
    });
  }
  function pruefeSchluessel(s) {
    return fetch(WORKER + "/wer", { headers: { "X-Schluessel": s } }).then(function (r) {
      if (r.status === 401) return null;
      if (!r.ok) throw new Error("Fehler " + r.status);
      return r.json();
    });
  }
  function anmelden() {
    var s = localStorage.getItem(SCHLUESSEL);
    if (!s) return fragSchluessel();
    return pruefeSchluessel(s).then(function (wer) {
      if (wer) return wer;
      localStorage.removeItem(SCHLUESSEL);
      return fragSchluessel("Der gespeicherte Schlüssel gilt nicht mehr.");
    });
  }

  // ---------- Start ----------

  function start() {
    css();
    baueLeiste();
    melde("Lädt …");
    zaehle();
    anmelden().then(function (wer) {
      if (wer.rolle !== "inhaber") melde("Hinweis: Mit diesem Schlüssel werden Änderungen als Vorschlag abgelegt (noch nicht eingerichtet).");
      return quelltext();
    }).then(function (doc) {
      var quelle = gruppiere(finde(doc.body));
      var live = gruppiere(finde(document.body));
      Object.keys(live).forEach(function (k) {
        var q = quelle[k] || [], l = live[k];
        if (q.length !== l.length) return;      // dynamischer oder doppelt veränderter Text: nicht bearbeitbar
        l.forEach(function (e, i) {
          var u = { el: e, tag: tag(e), pfad: pfad(q[i]), text: wortlaut(e), bau: bau(e), luecken: luecken(e), html: e.innerHTML, zustand: "" };
          if (u.bau !== bau(q[i])) return;
          einheiten.push(u);
          mache(u);
        });
      });
      klicksAbfangen();
      zaehle();
      var offen = null;
      try { offen = JSON.parse(localStorage.getItem(OFFEN) || "null"); } catch (e) { /* egal */ }
      if (offen && Date.now() - offen.zeit < 15 * 60 * 1000) warteAufLive(offen);
      else melde(einheiten.length + " Textstellen bearbeitbar. Anklicken und tippen · Enter: fertig · Esc: Stelle zurücksetzen.");
    }).catch(function (e) { melde("Editor nicht bereit: " + e.message); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
