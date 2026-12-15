#!/bin/zsh
# PNG (alpha) -> webp sequences, 1600w + 800w
SRC="${0:A:h}"; cd "$SRC/render" || exit 1
OUT="${SRC:h}/site/homepage-assets/20261112/seq"; mkdir -p "$OUT"
for f in hero-*.png turn-*.png; do
  b="${f%.png}"
  cwebp -quiet -q 76 -alpha_q 85 -m 6 "$f" -o "$OUT/$b-1600.webp"
  cwebp -quiet -q 76 -alpha_q 85 -m 6 -resize 800 0 "$f" -o "$OUT/$b-800.webp"
done
du -sh "$OUT"; ls "$OUT" | wc -l
