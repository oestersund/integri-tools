/* ETH Boxenwäsche: Rechner und Anfrage (gilt für Variante A und B)
 *
 * Hier oben stehen die einzigen Stellen, die man anpassen muss:
 *   PREISE   – Preistabelle des Rechners (netto, Euro). Solange beispiel: true gilt, sind es Beispielwerte
 *              und die Seite zeigt über jedem Preis „Beispielpreis“. ETH-Preise eintragen, dann beispiel: false.
 *   ANFRAGE  – Ziel der Anfrage: Contact Form 7 im WordPress von ETH (Anleitung im Vault:
 *              kunden/eth/umsetzung/boxenwaesche-anfrage/README.md). Solange CF7_FORM_ID 0 ist,
 *              läuft das Formular im Testmodus: prüfen ja, senden nein.
 */
window.ETH_BOXEN = {
  PREISE: {
    beispiel: true,              // true = Beispielwerte, keine ETH-Preise
    boxGross: 100,               // je große Box (4-Rad-Behälter oder Doppelschrank)
    boxKlein: 50,                // je kleine Box
    innenJeBox: 20,              // Aufschlag je Box, wenn auch innen gereinigt wird
    behaelter2Rad: 10,           // je 2-Rad-Behälter
    behaelter4Rad: 20,           // je 4-Rad-Behälter
    anfahrtJeStandort: 50,       // einmalig je Standort; im Vertrag inklusive
    vertragsRabatt: { 1: 0.20, 2: 0.15, 3: 0.10 }  // je Takt: jedes Jahr / alle 2 / alle 3 Jahre
  },
  MAX_STANDORTE: 9,              // ab 10 Standorten: Hinweis statt Preis
  ANFRAGE: {
    WP_BASE_URL: 'https://www.eth-solutions.de',
    CF7_FORM_ID: 0,              // ID des CF7-Formulars „Boxenwäsche-Anfrage“; 0 = Testmodus
    TURNSTILE_SITEKEY: '',       // Sitekey von Cloudflare Turnstile, wie in CF7 → Integration eingetragen
    DATENSCHUTZ_URL: 'https://www.eth-solutions.de/datenschutz/',
    TELEFON: '0172 / 72 60 796',
    TELEFON_LINK: 'tel:+491727260796'
  }
};

(function () {
  var K = window.ETH_BOXEN, P = K.PREISE, A = K.ANFRAGE;
  var rechner = document.getElementById('rechner');
  if (!rechner) return;
  var $ = function (s, w) { return (w || document).querySelector(s); };
  var $$ = function (s, w) { return Array.prototype.slice.call((w || document).querySelectorAll(s)); };
  var eur = function (n) { return Math.round(n).toLocaleString('de-DE') + ' €'; };
  var TAKT_TEXT = { 1: 'jedes Jahr', 2: 'alle 2 Jahre', 3: 'alle 3 Jahre' };

  // Ausgangswerte aus der Seite lesen, damit Text und Rechner nie auseinanderlaufen
  var stand = { innen: $('#r-innen').checked, takt: 2, modus: 'vertrag' };
  $$('.zaehler[data-feld]', rechner).forEach(function (z) { stand[z.dataset.feld] = parseInt($('b', z).textContent, 10) || 0; });
  var an = $('.takt button.an', rechner); if (an) stand.takt = +an.dataset.takt;

  function rechne() {
    var boxen = stand.gross + stand.klein, behaelter = stand.b2 + stand.b4;
    var leistung = stand.gross * P.boxGross + stand.klein * P.boxKlein + (stand.innen ? boxen * P.innenJeBox : 0)
                 + stand.b2 * P.behaelter2Rad + stand.b4 * P.behaelter4Rad;
    var anfahrt = stand.standorte * P.anfahrtJeStandort;
    var rabatt = P.vertragsRabatt[stand.takt] || 0;
    var vertrag = leistung * (1 - rabatt);
    return { boxen: boxen, behaelter: behaelter, leistung: leistung, anfahrt: anfahrt, einmaligGesamt: leistung + anfahrt,
             vertrag: vertrag, spar: leistung + anfahrt - vertrag,
             leer: boxen + behaelter === 0, gross: stand.standorte > K.MAX_STANDORTE };
  }

  function auswahlText(r) {
    var teile = [];
    if (stand.gross || stand.klein) {
      var b = [];
      if (stand.gross) b.push(stand.gross + ' große');
      if (stand.klein) b.push(stand.klein + ' kleine');
      teile.push(b.join(' und ') + (r.boxen === 1 ? ' Box' : ' Boxen') + (stand.innen ? ' (auch innen)' : ''));
    }
    if (r.behaelter) teile.push(r.behaelter + ' Behälter');
    teile.push(stand.standorte + (stand.standorte === 1 ? ' Standort' : ' Standorte'));
    var art = stand.modus === 'vertrag' ? 'Vertrag, ' + TAKT_TEXT[stand.takt] : 'Einmalig';
    var preis;
    if (r.leer) preis = 'noch kein Bestand eingegeben';
    else if (r.gross) preis = 'eigener Preis ab 10 Standorten';
    else preis = (stand.modus === 'vertrag' ? eur(r.vertrag) + ' je Reinigung' : eur(r.leistung) + ' zzgl. ' + eur(r.anfahrt) + ' Anfahrt')
               + (P.beispiel ? ' (Beispielpreis)' : '');
    return { kurz: teile.join(', '), art: art, preis: preis };
  }

  function zeige() {
    var r = rechne();
    $$('.zaehler[data-feld]', rechner).forEach(function (z) {
      var f = z.dataset.feld, min = f === 'standorte' ? 1 : 0;
      $('b', z).textContent = stand[f];
      $('button.m', z).disabled = stand[f] <= min;
      $('button.p', z).disabled = stand[f] >= 99;
    });
    $$('.takt button', rechner).forEach(function (b) {
      var ja = +b.dataset.takt === stand.takt; b.classList.toggle('an', ja); b.setAttribute('aria-pressed', ja);
    });
    var leer = $('.r-leer', rechner), spalten = $('.spalten', rechner), spar = $('.spar', rechner);
    if (r.leer || r.gross) {
      leer.innerHTML = r.leer
        ? 'Geben Sie links mindestens eine Box oder einen Behälter ein, dann sehen Sie hier beide Preise.'
        : 'Ab 10 Standorten machen wir Ihnen einen eigenen Preis. <a href="#form" style="color:var(--rot)">Fragen Sie unten ein Angebot an</a>, wir melden uns.';
      leer.hidden = false; spalten.hidden = true; spar.hidden = true;
    } else {
      leer.hidden = true; spalten.hidden = false; spar.hidden = false;
      $('#r-einmalig').textContent = eur(r.leistung);
      $('#r-anfahrt').textContent = eur(P.anfahrtJeStandort);
      $('#r-vertrag').textContent = eur(r.vertrag);
      $('#r-spar').textContent = eur(r.spar);
      $$('.bsp-preis', rechner).forEach(function (e) { e.hidden = !P.beispiel; });
    }
    var t = auswahlText(r);
    $('#r-auswahl').innerHTML = esc(t.kurz) + ' · <b>' + esc(t.art) + '</b> · ' + esc(t.preis);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  rechner.addEventListener('click', function (e) {
    var b = e.target.closest('button, a[data-modus]');
    if (!b) return;
    var z = b.closest('.zaehler[data-feld]');
    if (z) {
      var f = z.dataset.feld, min = f === 'standorte' ? 1 : 0;
      stand[f] = Math.max(min, Math.min(99, stand[f] + (b.classList.contains('p') ? 1 : -1)));
    } else if (b.dataset.takt) {
      stand.takt = +b.dataset.takt; stand.modus = 'vertrag';
    } else if (b.dataset.modus) {
      stand.modus = b.dataset.modus;
    } else return;
    zeige();
  });
  $('#r-innen').addEventListener('change', function (e) { stand.innen = e.target.checked; zeige(); });
  zeige();

  /* ---------- Anfrage ---------- */
  var form = document.getElementById('anfrage');
  if (!form) return;
  var meldung = $('#f-meldung'), knopf = $('#f-senden');
  var dsLink = $('#ds-link'); if (dsLink) dsLink.href = A.DATENSCHUTZ_URL;

  // Testendpunkt nur auf dem eigenen Rechner (Attrappe der Schnittstelle), nie online
  var q = new URLSearchParams(location.search);
  var lokal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var endpunkt = A.CF7_FORM_ID ? A.WP_BASE_URL.replace(/\/$/, '') + '/wp-json/contact-form-7/v1/contact-forms/' + A.CF7_FORM_ID + '/feedback' : '';
  var formId = A.CF7_FORM_ID;
  if (lokal && q.get('testendpunkt')) { endpunkt = q.get('testendpunkt'); formId = formId || 9999; }

  if (A.TURNSTILE_SITEKEY && endpunkt) {
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ethTurnstile&render=explicit'; s.async = true;
    window.ethTurnstile = function () { window.turnstile.render('#turnstile', { sitekey: A.TURNSTILE_SITEKEY, language: 'de' }); };
    document.head.appendChild(s);
  }

  // utm-Werte: kommen welche in der Adresse mit, gelten nur diese (und werden für die Sitzung gemerkt),
  // sonst die gemerkten, falls der Besucher die Seite ohne Parameter neu lädt
  var UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  var utm = {};
  var ausAdresse = UTM.some(function (k) { return q.get(k); });
  UTM.forEach(function (k) {
    var v = '';
    try { v = ausAdresse ? (q.get(k) || '') : (sessionStorage.getItem('eth_' + k) || ''); if (ausAdresse) sessionStorage.setItem('eth_' + k, v); } catch (e) { v = q.get(k) || ''; }
    utm[k] = v;
  });
  function herkunft() {
    var meta = document.querySelector('meta[name="variante"]');
    var h = { variante: meta ? meta.content : '', seite: location.origin + location.pathname };
    UTM.forEach(function (k) { h[k] = utm[k]; });
    return h;
  }

  function zeigeMeldung(art, html) { meldung.className = 'f-meldung ' + art; meldung.innerHTML = html; meldung.hidden = false; }
  var notfall = 'Bitte versuchen Sie es noch einmal oder rufen Sie uns an: <a href="' + A.TELEFON_LINK + '">' + A.TELEFON + '</a>.';

  function pruefe() {
    var ok = true, erstes = null;
    $$('[required]', form).forEach(function (el) {
      var gut = el.type === 'checkbox' ? el.checked : el.value.trim() !== '' && (el.type !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()));
      var huelle = el.closest('.feld') || el.closest('label.ds');
      if (huelle) huelle.classList.toggle('falsch', !gut);
      if (!gut) { ok = false; erstes = erstes || el; }
    });
    if (erstes) erstes.focus();
    return ok;
  }

  function daten() {
    var r = rechne(), t = auswahlText(r), h = herkunft(), fd = new FormData();
    fd.set('_wpcf7', String(formId));
    fd.set('_wpcf7_unit_tag', 'wpcf7-f' + formId + '-p0-o1');
    fd.set('_wpcf7_container_post', '0');
    ['kunde-name', 'firma', 'kunden-email', 'telefon', 'standorte-ort', 'honeypot'].forEach(function (n) { fd.set(n, (form.elements[n].value || '').trim()); });
    var zweck = form.querySelector('input[name=zweck]:checked');
    fd.set('zweck', zweck ? zweck.value : '');
    fd.set('flaechen', $$('input[name=flaechen]:checked', form).map(function (e) { return e.value; }).join(', ') || 'keine');
    fd.set('bestandskunde', form.elements.bestandskunde.checked ? 'ja' : 'nein');
    fd.set('datenschutz', form.elements.datenschutz.checked ? 'ja' : '');
    // Rechnerstand
    fd.set('wunsch', t.art);
    fd.set('boxen-gross', String(stand.gross));
    fd.set('boxen-klein', String(stand.klein));
    fd.set('boxen-innen', stand.innen ? 'ja' : 'nein');
    fd.set('behaelter-2rad', String(stand.b2));
    fd.set('behaelter-4rad', String(stand.b4));
    fd.set('standorte', String(stand.standorte));
    fd.set('takt', TAKT_TEXT[stand.takt]);
    var hinweis = r.leer ? 'kein Bestand eingegeben' : r.gross ? 'ab 10 Standorten: eigener Preis' : '';
    fd.set('richtpreis-einmalig', hinweis || eur(r.leistung) + ' zzgl. ' + eur(r.anfahrt) + ' Anfahrt (' + eur(r.einmaligGesamt) + ' gesamt)');
    fd.set('richtpreis-vertrag', hinweis || eur(r.vertrag) + ' je Reinigung, ' + TAKT_TEXT[stand.takt] + ', Anfahrt inklusive');
    fd.set('preisstand', P.beispiel ? 'Beispielpreise (Entwurf, keine ETH-Preise)' : 'Preistabelle ETH');
    fd.set('auswahl', t.kurz + ' · ' + t.art + ' · ' + t.preis);
    // Herkunft für den A/B-Test
    fd.set('variante', h.variante);
    fd.set('herkunft-seite', h.seite);
    UTM.forEach(function (k) { fd.set(k.replace('_', '-'), h[k]); });
    if (window.turnstile && A.TURNSTILE_SITEKEY) fd.set('_wpcf7_turnstile_response', window.turnstile.getResponse() || '');
    return fd;
  }

  form.addEventListener('input', function (e) {
    var h = e.target.closest('.feld.falsch, label.ds.falsch'); if (h) h.classList.remove('falsch');
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    meldung.hidden = true;
    if (!pruefe()) { zeigeMeldung('fehler', 'Bitte füllen Sie die markierten Felder aus und bestätigen Sie die Datenschutzhinweise.'); return; }
    var fd = daten();
    if (!endpunkt) {
      window.ethLetzteAnfrage = fd;  // für die Prüfung im Entwurf
      zeigeMeldung('test', '<b>Entwurf:</b> Die Anfrage wurde nicht gesendet. Das Formular bei ETH ist noch nicht angelegt. Alle Angaben wären vollständig übermittelt worden.');
      return;
    }
    knopf.disabled = true; var alt = knopf.textContent; knopf.textContent = 'Wird gesendet …';
    fetch(endpunkt, { method: 'POST', body: fd, headers: { Accept: 'application/json' } })
      .then(function (res) { return res.json(); })
      .then(function (d) {
        if (d.status === 'mail_sent') {
          form.reset(); $$('.falsch', form).forEach(function (x) { x.classList.remove('falsch'); });
          zeigeMeldung('ok', '<b>Danke, Ihre Anfrage ist angekommen.</b> Sie bekommen gleich eine Bestätigung per E-Mail. Ihr Angebot schicken wir Ihnen per Mail; bei Rückfragen rufen wir Sie an.');
          if (window.turnstile && A.TURNSTILE_SITEKEY) window.turnstile.reset();
          try { window.dispatchEvent(new CustomEvent('eth-anfrage-gesendet', { detail: { variante: herkunft().variante } })); } catch (x) {}
        } else if (d.status === 'validation_failed' && d.invalid_fields && d.invalid_fields.length) {
          zeigeMeldung('fehler', 'Bitte prüfen Sie Ihre Angaben: ' + esc(d.invalid_fields.map(function (f) { return f.message; }).join(' ')) + ' ' + notfall);
        } else {
          zeigeMeldung('fehler', 'Ihre Anfrage konnte nicht gesendet werden. ' + notfall);
        }
      })
      .catch(function () { zeigeMeldung('fehler', 'Die Verbindung hat nicht geklappt. ' + notfall); })
      .then(function () { knopf.disabled = false; knopf.textContent = alt; });
  });
})();
