#!/usr/bin/env bash
# Recorta a latín las fuentes oficiales de originales/ CONSERVANDO sus características OpenType (cero barrado, cifras
# tabulares, etc.) y deja el resultado en latin/. Necesita fontTools con brotli; no es parte de la app:
#   PY=/ruta/a/python-con-fonttools ./recortar-latin.sh
# (en esta máquina: el venv que dejó la investigación previa en el scratchpad, scratchpad/fx/venv/bin/python)
set -euo pipefail
PY="${PY:?Indique PY=/ruta/a/python con fontTools y brotli}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
SALIDA="$AQUI/latin"; TMP="$(mktemp -d)"; mkdir -p "$SALIDA"
# Mismo rango que el «latin» de Fontsource, más los acentos combinados
UNI='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0304,U+0308,U+0329,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
# Características que se conservan (kern, mark y las de uso corriente ya van por defecto)
FEAT='tnum,pnum,zero,case,frac,lnum,onum,ss01,ss02,ss03,cv11,calt,ccmp,locl,liga'
recortar() { # entrada salida
  "$PY" -m fontTools.subset "$1" --unicodes="$UNI" --layout-features+="$FEAT" --flavor=woff2 --no-hinting --desubroutinize --output-file="$2"
  printf '%-34s %5s kB\n' "$(basename "$2")" "$(( ($(stat -c%s "$2") + 512) / 1024 ))"
}
# Variables: se fija el eje que no se usa y se acota el peso a 400–700
"$PY" -m fontTools.varLib.instancer "$AQUI/originales/inter/InterVariable.woff2" opsz=14 wght=400:700 -o "$TMP/inter.woff2" -q
recortar "$TMP/inter.woff2" "$SALIDA/Inter-latin-wght.woff2"
"$PY" -m fontTools.varLib.instancer "$AQUI/originales/plex-sans/IBMPlexSansVar-Roman.woff2" wdth=100 wght=400:700 -o "$TMP/plex.woff2" -q
recortar "$TMP/plex.woff2" "$SALIDA/IBMPlexSans-latin-wght.woff2"
"$PY" -m fontTools.varLib.instancer "$AQUI/originales/geist/Geist-Variable.woff2" wght=400:700 -o "$TMP/geist.woff2" -q
recortar "$TMP/geist.woff2" "$SALIDA/Geist-latin-wght.woff2"
"$PY" -m fontTools.varLib.instancer "$AQUI/originales/geist/GeistMono-Variable.woff2" wght=400:700 -o "$TMP/geistmono.woff2" -q
recortar "$TMP/geistmono.woff2" "$SALIDA/GeistMono-latin-wght.woff2"
# Plex Mono es estática: una cara por peso
for p in Regular Medium SemiBold Bold; do recortar "$AQUI/originales/plex-mono/IBMPlexMono-$p.woff2" "$SALIDA/IBMPlexMono-latin-$p.woff2"; done
rm -r -- "$TMP"
