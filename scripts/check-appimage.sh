#!/usr/bin/env bash
set -euo pipefail

image=$(realpath "$1")
chmod +x "$image"
work=$(mktemp -d)
trap '
  if [[ -n ${pid:-} ]]; then
    kill "$pid" 2>/dev/null || true
  fi
  rm -rf "$work"
' EXIT
cd "$work"
"$image" --appimage-extract >/dev/null
test -s squashfs-root/.DirIcon

GDK_BACKEND=x11 APPIMAGE="$image" squashfs-root/AppRun &
pid=$!
for _ in {1..30}; do
  kill -0 "$pid"
  if xdotool search --all --onlyvisible --pid "$pid" --name '^OKF Studio$' >/dev/null; then
    exit 0
  fi
  sleep 1
done
echo 'OKF Studio did not open a window within 30 seconds.' >&2
exit 1
