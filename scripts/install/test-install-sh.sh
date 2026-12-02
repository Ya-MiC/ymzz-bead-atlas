#!/bin/sh
# Container test for install.sh (run inside a clean container with Node 24 + network).
# Usage: sh test-install-sh.sh /path/to/install.sh
set -eu
INSTALLER=$1
P=$HOME/.local/share/ymzz-bead-atlas
echo "--- 1. install via pipe (curl | sh form)"
sh < "$INSTALLER"
echo "--- 2. checks"
test -x "$P/bin/bead-atlas"
test -x "$P/dsh-runtime/node_modules/.bin/dsh"
grep -q '"@ymzz/bead-atlas"' "$HOME/.dsh/profiles/web/package.json"
"$P/dsh-runtime/node_modules/.bin/dsh" --profile web --dump-config > /tmp/dump.txt 2>&1
grep -n 'bead-atlas' /tmp/dump.txt | head -5
test -f "$HOME/.dsh/profiles/web/node_modules/@ymzz/bead-atlas/dsh-plugin/lib/client.js"
echo "--- 3. boot dsh web and fetch the page"
"$P/bin/bead-atlas" --no-open --port 3199 > /tmp/web.log 2>&1 &
pid=$!
i=0; while [ $i -lt 60 ]; do grep -q 'http://' /tmp/web.log 2>/dev/null && break; sleep 1; i=$((i+1)); done
sed -E 's/(token=)[A-Za-z0-9._-]+/\1<redacted>/g' /tmp/web.log | tail -5
grep -i -E 'bead-atlas.*(error|fail)' /tmp/web.log && { echo "plugin error in log"; exit 1; } || true
curl -s -o /dev/null -w 'GET / -> %{http_code}\n' http://127.0.0.1:3199/
kill $pid 2>/dev/null || true; wait $pid 2>/dev/null || true
echo "--- 4. re-run is idempotent"
sh "$INSTALLER" > /tmp/rerun.log 2>&1 && tail -3 /tmp/rerun.log
echo "--- 5. pinned wrong checksum must refuse"
if BEAD_ATLAS_SHA512=sha512-WRONG sh "$INSTALLER" > /tmp/bad.log 2>&1; then echo "FAIL: accepted wrong pin"; exit 1; fi
tail -1 /tmp/bad.log
echo "--- 6. uninstall"
sh "$INSTALLER" --uninstall
test ! -d "$P"
if grep -q '"@ymzz/bead-atlas"' "$HOME/.dsh/profiles/web/package.json"; then echo "FAIL: still in profile"; exit 1; fi
echo "ALL INSTALL.SH CHECKS PASSED"
