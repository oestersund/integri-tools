#!/usr/bin/env python3
"""Baut variante-a.html und variante-b.html der ETH-Landingpage Boxenwäsche.

Gemeinsamer Text und Gestaltung: quelle/seite.html. Was sich je Variante unterscheidet (Einstieg, Kopf des
Zahlenblocks): quelle/teil-a.html und quelle/teil-b.html, Abschnitte mit <!--@ schluessel -->.
Regel für den Entwurfs-Editor (/draft/_editor/): Platzhalter stehen nur für ganze Element-Inhalte, nie mitten im Satz;
vor jeder Änderung git pull, weil der Editor direkt auf main committet.
Aufruf aus beliebigem Ordner: python3 quelle/bauen.py   (danach committen und pushen)
"""
import os, re, sys

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.dirname(HIER)


def teile(pfad):
    text = open(pfad, encoding="utf-8").read()
    stuecke = re.split(r"^<!--@ (\w+) -->\n", text, flags=re.M)
    werte = {}
    for i in range(1, len(stuecke), 2):
        wert = stuecke[i + 1]
        # einstieg_ende steht vor </div> und behält seinen Zeilenumbruch; alle anderen ohne letzten Umbruch
        werte[stuecke[i]] = wert if stuecke[i] == "einstieg_ende" else wert.rstrip("\n")
    return werte


def main():
    seite = open(os.path.join(HIER, "seite.html"), encoding="utf-8").read()
    noetig = set(re.findall(r"\{\{(\w+)\}\}", seite))
    for v in ("a", "b"):
        werte = teile(os.path.join(HIER, f"teil-{v}.html"))
        # Für den Entwurfs-Editor: welche Quelldateien den Text dieser Seite enthalten
        werte["quelle_meta"] = (f'<meta name="entwurf-quelle" content="quelle/seite.html, quelle/teil-{v}.html">\n'
                                f'<meta name="variante" content="{v.upper()}">')  # Herkunft für die Anfrage (A/B-Test)
        fehlt, zuviel = noetig - set(werte), set(werte) - noetig
        if fehlt or zuviel:
            sys.exit(f"teil-{v}.html: fehlt {sorted(fehlt)}, unbekannt {sorted(zuviel)}")
        html = re.sub(r"\{\{(\w+)\}\}", lambda m: werte[m.group(1)], seite)
        for bild in re.findall(r'src="(img/[^"]+)"', html):
            if not os.path.exists(os.path.join(ZIEL, bild)):
                sys.exit(f"Bild fehlt: {bild}")
        pfad = os.path.join(ZIEL, f"variante-{v}.html")
        open(pfad, "w", encoding="utf-8").write(html)
        print("gebaut:", os.path.relpath(pfad, ZIEL), len(html), "Zeichen")


if __name__ == "__main__":
    main()
