#!/usr/bin/env bash
# Instala o ambiente do motor para Mac com Apple Silicon em ~/.greyce-reel/mac (sobrevive às atualizações do plugin):
# Node deps e Python 3.12 com faster-whisper (GPU do Mac via MPS) + rembg. Programas do sistema vêm do Homebrew.
set -euo pipefail
[ "$(uname -s)" = Darwin ] && [ "$(uname -m)" = arm64 ] || { echo "Esta variante é só para Mac com Apple Silicon."; exit 1; }
RT="${GREYCE_REEL_HOME:-$HOME/.greyce-reel/mac}"; mkdir -p "$RT"
export PATH="/opt/homebrew/bin:$PATH"
command -v brew >/dev/null || { echo "Instale o Homebrew: https://brew.sh"; exit 1; }

echo "1/4 Programas (Homebrew): node, uv e ffmpeg completo (com zscale para o HDR do iPhone)"
for f in node uv; do command -v $f >/dev/null || brew install $f; done
FILTERS="$(ffmpeg -hide_banner -filters 2>/dev/null || true)"   # (grep -q num pipe + pipefail dava falso negativo)
if [[ "$FILTERS" != *zscale* ]]; then
  brew tap homebrew-ffmpeg/ffmpeg
  brew list --formula ffmpeg >/dev/null 2>&1 && brew uninstall --ignore-dependencies ffmpeg
  brew install homebrew-ffmpeg/ffmpeg/ffmpeg --with-zimg
fi
[ -d "/Applications/Google Chrome.app" ] || brew install --cask google-chrome

echo "2/4 Node: puppeteer-core + three"
npm install --silent --prefix "$RT" puppeteer-core@^24 three@^0.180

echo "3/4 Python 3.12: faster-whisper (MPS) + rembg"
[ -x "$RT/venv/bin/python" ] || uv venv -q --python 3.12 "$RT/venv"
uv pip install -q --python "$RT/venv/bin/python" faster-whisper "ctranslate2>=4.9.1" "rembg[cpu]" pillow-heif opencv-python-headless

echo "4/4 Conferindo"
node "$(dirname "$0")/tools/doctor.js"
