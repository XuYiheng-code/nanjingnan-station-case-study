#!/bin/zsh
# Build deploy tarball: index.html(+.gz) and homepage-assets/20261112 (css/js gz too)
set -e
ROOT="${0:A:h:h}"; cd "$ROOT/site"
rm -rf "$ROOT/deploy" && mkdir -p "$ROOT/deploy/stage"
cp index.html film.html "$ROOT/deploy/stage/"
mkdir -p "$ROOT/deploy/stage/homepage-assets" && cp -R homepage-assets/20261112 "$ROOT/deploy/stage/homepage-assets/"
cd "$ROOT/deploy/stage"
gzip -9 -k -n index.html film.html homepage-assets/20261112/hub.css homepage-assets/20261112/hub.js homepage-assets/20261112/mark.svg
COPYFILE_DISABLE=1 tar --no-xattrs -czf ../hub-home-20261112.tar.gz .
ls -la ../hub-home-20261112.tar.gz
