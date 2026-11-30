#!/usr/bin/env bash
# O motor é o mesmo em todos os plugins. Edite em plugins/greyce-instagram-editing/engine e rode este script:
# ele copia para os plugins -up e -mac mantendo config.json e setup.sh próprios de cada variante.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=plugins/greyce-instagram-editing
for V in up mac; do
  DST=plugins/greyce-instagram-editing-$V
  rsync -a --delete --exclude config.json --exclude setup.sh --exclude setup.ps1 "$SRC/engine/" "$DST/engine/"
  for d in references templates; do
    rsync -a --delete "$SRC/skills/greyce-instagram-editing/$d/" "$DST/skills/greyce-instagram-editing-$V/$d/"
  done
done
echo "motor sincronizado (-up e -mac)"
