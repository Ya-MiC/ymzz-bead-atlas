#!/bin/sh
# Beads, Yours (@ymzz/bead-atlas) — DSH plugin installer for Linux and macOS.
#
#   curl -fsSL https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.sh | sh
#   curl -fsSL .../install.sh | sh -s -- --uninstall
#
# What it does (nothing else):
#   1. checks Node.js >= 24.9 and npm (it never installs Node, Python or system packages);
#   2. resolves the plugin version on the npm registry and downloads that exact tarball;
#   3. verifies the tarball's SHA-512 against the registry record (and against
#      BEAD_ATLAS_SHA512 when you pin one), and refuses to continue on mismatch;
#   4. uses an existing `dsh` on PATH, or installs DeepSeek Harness (@deepseek-ai/dsh)
#      into a private folder in your home directory (no sudo / admin);
#      DSH calls `pnpm` from PATH, so if pnpm is missing it is installed into the same private
#      folder (npm install pnpm, user folder, no sudo; never touches a global pnpm);
#   5. runs `dsh plugin --profile web add @ymzz/bead-atlas@<version>` and checks that the
#      profile lockfile records the same SHA-512;
#   6. writes a launcher `bead-atlas` that runs `dsh web` (the plugin is in DSH's left sidebar).
# It reports Python / Pillow status but does not install them.
#
# Environment overrides:
#   BEAD_ATLAS_VERSION      plugin version or dist-tag (default: latest)
#   BEAD_ATLAS_SHA512       expected integrity, e.g. sha512-AbC...== (optional pin)
#   BEAD_ATLAS_DSH_VERSION  DSH version when DSH must be installed (default: 0.2.2-rc.5)
#   BEAD_ATLAS_PNPM_VERSION pnpm version when pnpm must be installed (default: 11.28.5)
#   BEAD_ATLAS_PROFILE      DSH profile (default: web)
#   BEAD_ATLAS_HOME         install folder (default: ${XDG_DATA_HOME:-~/.local/share}/ymzz-bead-atlas)
#   BEAD_ATLAS_REGISTRY     npm registry (default: https://registry.npmjs.org/)
#   BEAD_ATLAS_ALLOW_ROOT=1 allow running as root (not recommended, not needed)
set -eu

# Everything runs inside main(), so a partially downloaded script does nothing.
main() {
PKG='@ymzz/bead-atlas'
VERSION_SPEC=${BEAD_ATLAS_VERSION:-latest}
DSH_VERSION=${BEAD_ATLAS_DSH_VERSION:-0.2.2-rc.5}
PNPM_VERSION=${BEAD_ATLAS_PNPM_VERSION:-11.28.5}
PROFILE=${BEAD_ATLAS_PROFILE:-web}
DATA_HOME=${XDG_DATA_HOME:-${HOME:?HOME is not set}/.local/share}
PREFIX=${BEAD_ATLAS_HOME:-$DATA_HOME/ymzz-bead-atlas}
REGISTRY=${BEAD_ATLAS_REGISTRY:-https://registry.npmjs.org/}
MODE=install

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
die() { printf '\n[bead-atlas] ERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  say "Usage: install.sh [--uninstall] [--help]"
  say "Installs the Beads, Yours DSH plugin ($PKG). See the header of this file for options."
}

for arg in "$@"; do
  case $arg in
    --uninstall) MODE=uninstall ;;
    -h|--help) usage; exit 0 ;;
    *) usage; die "unknown option: $arg" ;;
  esac
done

case $PROFILE in
  *[!A-Za-z0-9._-]*|'') die "BEAD_ATLAS_PROFILE must be letters, digits, dot, dash or underscore" ;;
esac

if [ "$(id -u)" = 0 ] && [ "${BEAD_ATLAS_ALLOW_ROOT:-}" != 1 ]; then
  die "do not run this as root / sudo; it installs into your home folder. (Set BEAD_ATLAS_ALLOW_ROOT=1 to override.)"
fi

find_dsh() {
  if [ -x "$PREFIX/dsh-runtime/node_modules/.bin/dsh" ]; then
    DSH="$PREFIX/dsh-runtime/node_modules/.bin/dsh"
  elif command -v dsh >/dev/null 2>&1; then
    DSH=$(command -v dsh)
  else
    DSH=
  fi
}

if [ "$MODE" = uninstall ]; then
  step "Uninstalling $PKG from DSH profile '$PROFILE'"
  find_dsh
  if [ -d "$PREFIX/tools/node_modules/.bin" ]; then PATH="$PREFIX/tools/node_modules/.bin:$PATH"; export PATH; fi
  if [ -n "$DSH" ]; then
    "$DSH" plugin --profile "$PROFILE" remove "$PKG" </dev/null || say "(plugin was not installed in profile '$PROFILE')"
  else
    say "dsh not found; nothing to remove from a profile."
  fi
  if [ -d "$PREFIX" ]; then
    rm -rf -- "$PREFIX"
    say "Removed $PREFIX"
  fi
  say ""
  say "Done. Your DSH data (\$DSH_HOME, default ~/.dsh) was left untouched."
  say "If you added $PREFIX/bin to PATH, remove that line from your shell profile."
  exit 0
fi

step "Checking Node.js and npm"
command -v node >/dev/null 2>&1 || die "Node.js 24.9 or newer is required: https://nodejs.org/ (LTS 24)."
command -v npm >/dev/null 2>&1 || die "npm was not found (it ships with Node.js)."
NODE_V=$(node -p 'process.versions.node')
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>24||(a===24&&b>=9)?0:1)' \
  || die "Node.js $NODE_V is too old; DSH and this plugin need >= 24.9.0."
say "Node.js $NODE_V, npm $(npm --version)"

TMP=$(mktemp -d 2>/dev/null || mktemp -d -t bead-atlas)
trap 'rm -rf -- "$TMP"' EXIT INT TERM

step "Resolving $PKG@$VERSION_SPEC on $REGISTRY"
VERSION=$(npm view "$PKG@$VERSION_SPEC" version --registry "$REGISTRY" 2>/dev/null </dev/null | tail -n 1 | tr -d "'\" ") || true
case $VERSION in
  ''|*[!0-9A-Za-z.+-]*) die "could not resolve $PKG@$VERSION_SPEC (network or registry problem)." ;;
esac
INTEGRITY=$(npm view "$PKG@$VERSION" dist.integrity --registry "$REGISTRY" 2>/dev/null </dev/null | tail -n 1 | tr -d "'\" ")
case $INTEGRITY in sha512-*) ;; *) die "registry returned no sha512 integrity for $PKG@$VERSION." ;; esac
say "version   $VERSION"
say "integrity $INTEGRITY"
if [ -n "${BEAD_ATLAS_SHA512:-}" ] && [ "$BEAD_ATLAS_SHA512" != "$INTEGRITY" ]; then
  die "registry integrity does not match your pinned BEAD_ATLAS_SHA512."
fi

step "Downloading and verifying the tarball"
(cd "$TMP" && npm pack "$PKG@$VERSION" --registry "$REGISTRY" --silent >/dev/null </dev/null) || die "download failed."
TGZ=
for f in "$TMP"/*.tgz; do TGZ=$f; break; done
[ -f "$TGZ" ] || die "download produced no tarball."
ACTUAL="sha512-$(node -e 'const c=require("crypto"),f=require("fs");process.stdout.write(c.createHash("sha512").update(f.readFileSync(process.argv[1])).digest("base64"))' "$TGZ")"
[ "$ACTUAL" = "$INTEGRITY" ] || die "SHA-512 mismatch: got $ACTUAL, expected $INTEGRITY. Nothing was installed."
say "SHA-512 OK ($(basename "$TGZ"))"

step "Locating DeepSeek Harness (dsh)"
find_dsh
if [ -z "$DSH" ]; then
  say "dsh not found; installing @deepseek-ai/dsh@$DSH_VERSION into $PREFIX/dsh-runtime (no admin rights needed)"
  mkdir -p "$PREFIX/dsh-runtime"
  [ -f "$PREFIX/dsh-runtime/package.json" ] || printf '{ "name": "bead-atlas-dsh-runtime", "private": true }\n' > "$PREFIX/dsh-runtime/package.json"
  npm install --prefix "$PREFIX/dsh-runtime" "@deepseek-ai/dsh@$DSH_VERSION" \
    --registry "$REGISTRY" --no-fund --no-audit --loglevel=error >/dev/null </dev/null || die "installing DSH failed."
  DSH="$PREFIX/dsh-runtime/node_modules/.bin/dsh"
  [ -x "$DSH" ] || die "DSH installed but its dsh command is missing."
fi
say "dsh: $DSH ($("$DSH" --version 2>/dev/null || echo 'version unknown'))"

step "Making sure pnpm is available (DSH runs it to install plugins)"
if command -v pnpm >/dev/null 2>&1; then
  say "pnpm on PATH: $(pnpm --version 2>/dev/null || echo 'version unknown')"
else
  say "pnpm not found; installing pnpm@$PNPM_VERSION into $PREFIX/tools (no admin rights needed)"
  mkdir -p "$PREFIX/tools"
  [ -f "$PREFIX/tools/package.json" ] || printf '{ "name": "bead-atlas-tools", "private": true }\n' > "$PREFIX/tools/package.json"
  npm install --prefix "$PREFIX/tools" "pnpm@$PNPM_VERSION" \
    --registry "$REGISTRY" --no-fund --no-audit --loglevel=error >/dev/null </dev/null || die "installing pnpm failed."
  PATH="$PREFIX/tools/node_modules/.bin:$PATH"
  export PATH
  command -v pnpm >/dev/null 2>&1 || die "pnpm installed but is not runnable."
  say "pnpm: $(pnpm --version)"
fi

step "Adding the plugin to DSH profile '$PROFILE'"
"$DSH" plugin --profile "$PROFILE" add "$PKG@$VERSION" </dev/null || die "dsh plugin add failed."

DSH_HOME_DIR=${DSH_HOME:-$HOME/.dsh}
LOCK="$DSH_HOME_DIR/profiles/$PROFILE/pnpm-lock.yaml"
if [ -f "$LOCK" ]; then
  if grep -F "$INTEGRITY" "$LOCK" >/dev/null 2>&1; then
    say "Profile lockfile records the same SHA-512: OK"
  else
    die "profile lockfile ($LOCK) does not record the verified SHA-512. Run with --uninstall and report this."
  fi
else
  say "(profile lockfile not found at $LOCK; skipped lockfile check)"
fi

mkdir -p "$PREFIX/bin"
cat > "$PREFIX/bin/bead-atlas" <<LAUNCH
#!/bin/sh
# Starts DeepSeek Harness with the Beads, Yours plugin (profile: $PROFILE).
# DSH runs pnpm when plugins change; use the private copy if the installer had to add one.
[ -d "$PREFIX/tools/node_modules/.bin" ] && PATH="$PREFIX/tools/node_modules/.bin:\$PATH" && export PATH
exec "$DSH" web "\$@"
LAUNCH
chmod 755 "$PREFIX/bin/bead-atlas"

step "Python engine check (the plugin runs a local Python converter)"
PY=
for c in python3 python; do
  if command -v "$c" >/dev/null 2>&1; then PY=$(command -v "$c"); break; fi
done
if [ -z "$PY" ]; then
  say "WARNING: Python 3.10+ not found. Install it from https://www.python.org/ then:"
  say "  python3 -m pip install --user 'Pillow>=12.1'"
elif "$PY" -c 'import sys,PIL;from PIL import Image;v=tuple(int(x) for x in PIL.__version__.split(".")[:2]);sys.exit(0 if sys.version_info>=(3,10) and v>=(12,1) else 1)' >/dev/null 2>&1; then
  say "$("$PY" --version 2>&1) with Pillow: OK"
else
  say "WARNING: $PY needs Python >= 3.10 and Pillow >= 12.1. Fix with:"
  say "  $PY -m pip install --user 'Pillow>=12.1'"
  say "(The plugin panel also shows this and has a 'Re-check' button.)"
fi

say ""
say "Installed Beads, Yours $VERSION into DSH profile '$PROFILE'."
say "Start it:      $PREFIX/bin/bead-atlas      (same as: $DSH web)"
say "Then open the browser link it prints; 'Bead Atlas' is in the left sidebar."
say "Uninstall:     curl -fsSL https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.sh | sh -s -- --uninstall"
say "               (or: $DSH plugin --profile $PROFILE remove $PKG)"
say "License and commercial use: https://github.com/Ya-MiC/ymzz-bead-atlas#license"
}

main "$@"
