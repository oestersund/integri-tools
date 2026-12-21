#!/bin/bash
# Richtet die Secrets des Workers entwurf-editor ein (Cloudflare). Werte kommen nie über die Kommandozeile:
# der GitHub-Token wird verdeckt abgefragt, der Schlüssel zufällig erzeugt. Anleitung: README.md daneben.
#   bash einrichten.sh github       GitHub-Token abfragen, ablegen, als GITHUB_TOKEN setzen
#   bash einrichten.sh schluessel   persönlichen Schlüssel erzeugen (oder vorhandenen nehmen), als SCHLUESSEL_INHABER setzen,
#                                   in die Zwischenablage legen
#   bash einrichten.sh neu          neuen Schlüssel erzeugen (alter gilt danach nicht mehr)
#   bash einrichten.sh pruefen      Namen der gesetzten Secrets anzeigen
set -euo pipefail
A=3753175fb2b72324c9fe7918095f6123
W=entwurf-editor
S=~/.integri-secrets
CFG=$(mktemp); chmod 600 "$CFG"; trap 'rm -f "$CFG"' EXIT
printf 'header = "Authorization: Bearer %s"\n' "$(cat "$S/cloudflare_token_workers")" > "$CFG"
URL="https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/$W/secrets"

setze() {
  python3 -c 'import json,os,sys; json.dump({"name":sys.argv[1],"text":os.environ["WERT"],"type":"secret_text"},sys.stdout)' "$1" \
    | curl -s -K "$CFG" -X PUT "$URL" -H "Content-Type: application/json" --data-binary @- \
    | python3 -c "import sys,json; d=json.load(sys.stdin); print('  $1 gesetzt' if d.get('success') else d.get('errors'))"
}

umask 077
case "${1:-}" in
  github)
    read -rs -p "GitHub-Token einfügen (wird nicht angezeigt), dann Enter: " WERT; echo
    [ -n "$WERT" ] || { echo "Leer, nichts gesetzt."; exit 1; }
    printf '%s' "$WERT" > "$S/github_token_entwurf_editor"
    export WERT; setze GITHUB_TOKEN; unset WERT ;;
  schluessel|neu)
    F="$S/entwurf-editor-schluessel"
    if [ "$1" = neu ] || [ ! -s "$F" ]; then openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-40 > "$F"; fi
    WERT=$(cat "$F"); export WERT; setze SCHLUESSEL_INHABER; unset WERT
    LC_ALL=en_US.UTF-8 pbcopy < "$F"
    echo "  Schlüssel liegt in der Zwischenablage (und in $F)." ;;
  pruefen)
    curl -s -K "$CFG" "$URL" | python3 -c "import sys,json; print('  Secrets:', ', '.join(s['name'] for s in json.load(sys.stdin)['result']) or 'keine')" ;;
  *) echo "Aufruf: bash einrichten.sh github | schluessel | neu | pruefen"; exit 1 ;;
esac
