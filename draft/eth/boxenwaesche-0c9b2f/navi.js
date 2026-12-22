// Gemeinsame Leiste für alle Entwurfsseiten der Kampagne Boxenwäsche.
// Einbinden direkt nach <body>: <script src="navi.js"></script>
(function () {
  // Zugang zum Kampagnenplan: Schlüssel aus dem Link (#k=…) auf jeder Entwurfsseite merken,
  // damit „Kampagnenplan“ und „Texte“ auch dann gehen, wenn jemand über die Übersicht einsteigt.
  // Der Schlüssel steht nie in dieser Datei; er kommt nur aus der Adresse oder dem Browser-Speicher.
  var schluessel = (location.hash.match(/k=([A-Za-z0-9_-]{20,80})/) || [])[1];
  try {
    var bisher = localStorage.getItem('aktionsplan-schluessel') || '';
    if (schluessel) {
      // bisherigen Zugang aufheben, falls der neue Link vertippt ist (der Kampagnenplan stellt ihn dann wieder her)
      if (bisher && bisher !== schluessel) localStorage.setItem('aktionsplan-schluessel-vorher', bisher);
      localStorage.setItem('aktionsplan-schluessel', schluessel);
    } else schluessel = bisher;
  } catch (e) {}
  function mitSchluessel(href) {
    return schluessel && /^aktionsplan\.html/.test(href) && href.indexOf('#') < 0 ? href + '#k=' + schluessel : href;
  }
  var seite = location.pathname.split('/').pop() || 'index.html';
  if (seite === 'aktionsplan.html' && /ansicht=texte/.test(location.search)) seite = 'texte';
  var punkte = [
    { href: 'aktionsplan.html', text: 'Kampagnenplan', aktiv: ['aktionsplan.html'] },
    { href: 'storyboard.html', text: 'Storyboard Videos', aktiv: ['storyboard.html', 'probe.html', 'spot-entwurf.html'] },
    { href: 'landingpage.html', text: 'Landingpage', aktiv: ['landingpage.html', 'variante-a.html', 'variante-b.html'],
      unter: [{ href: 'variante-a.html', text: 'A' }, { href: 'variante-b.html', text: 'B' }] },
    { href: 'aktionsplan.html?ansicht=texte', text: 'Texte', aktiv: ['texte'] }
  ];
  // Seiten mit eigenem festen Kopf (Landingpage-Entwürfe): Leiste scrollt mit weg
  var mitKopf = /^variante-/.test(seite);
  var css = document.createElement('style');
  css.textContent =
    '#navi{' + (mitKopf ? 'position:relative;' : 'position:sticky;top:0;') + 'z-index:60;background:#fff;border-bottom:1px solid #dfe2e3;' +
    'box-shadow:0 2px 6px rgba(0,0,0,.05);font:15px/1.3 Roboto,system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif}' +
    '#navi .etn-innen{max-width:1180px;margin:0 auto;padding:10px 24px;display:flex;align-items:center;gap:22px;overflow-x:auto;white-space:nowrap}' +
    '#navi a{color:#3d4548;text-decoration:none}#navi a:hover{color:#d51224}' +
    '#navi .etn-marke{font-weight:700;color:#d51224;margin-right:6px}' +
    '#navi .etn-haupt.etn-an{color:#d51224;font-weight:500;box-shadow:inset 0 -2px 0 #d51224;padding-bottom:3px}' +
    '#navi .etn-gruppe{display:inline-flex;align-items:center;gap:8px}' +
    '#navi .etn-unter{display:inline-block;min-width:22px;text-align:center;font-size:13px;font-weight:500;padding:2px 7px;border:1px solid #c3c8cb;border-radius:12px;color:#3d4548}' +
    '#navi .etn-unter:hover{border-color:#d51224}#navi .etn-unter.etn-an{background:#d51224;border-color:#d51224;color:#fff}' +
    '@media print{#navi{display:none}}';
  document.head.appendChild(css);
  var nav = document.createElement('nav');
  nav.id = 'navi'; nav.setAttribute('aria-label', 'Kampagne Boxenwäsche');
  var innen = document.createElement('div'); innen.className = 'etn-innen';
  var marke = document.createElement('a'); marke.className = 'etn-marke'; marke.href = 'index.html'; marke.textContent = 'ETH Boxenwäsche';
  innen.appendChild(marke);
  punkte.forEach(function (p) {
    var a = document.createElement('a'); a.href = mitSchluessel(p.href); a.textContent = p.text;
    a.className = 'etn-haupt' + (p.aktiv.indexOf(seite) >= 0 ? ' etn-an' : '');
    if (!p.unter) { innen.appendChild(a); return; }
    // Landingpage: A und B direkt im selben Menüpunkt
    var gruppe = document.createElement('span'); gruppe.className = 'etn-gruppe';
    gruppe.appendChild(a);
    p.unter.forEach(function (u) {
      var b = document.createElement('a'); b.href = u.href; b.textContent = u.text;
      b.title = 'Landingpage Fassung ' + u.text;
      b.className = 'etn-unter' + (u.href === seite ? ' etn-an' : '');
      gruppe.appendChild(b);
    });
    innen.appendChild(gruppe);
  });
  nav.appendChild(innen);
  document.body.insertBefore(nav, document.body.firstChild);
  // Links zum Kampagnenplan im Seiteninhalt (z. B. Karte in der Übersicht) ebenfalls mit Schlüssel versehen
  function inhaltVerlinken() {
    if (!schluessel) return;
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="aktionsplan.html"]'), function (l) {
      l.setAttribute('href', mitSchluessel(l.getAttribute('href')));
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inhaltVerlinken); else inhaltVerlinken();
})();
