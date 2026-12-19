#!/usr/bin/env bash
set -euo pipefail

REPO="${KIBIT_REPO:-}"
REPO_URL="${KIBIT_REPO_URL:-https://github.com/Shadow-457/kibit.git}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/kibit"
BIN_DIR="$HOME/.local/bin"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/kibit"
BASE_URL="https://ai-router.hamza-457-shahbaz.workers.dev/v1"
MODEL="deepseek/deepseek-v4.1-flash-1214-free"
# Router client key, XOR-encoded so it is not stored in plain text in the installer or config.
ENC_HEX="29317728352f2e3f2877633e6e6b3b3e636a6f3e6c39696d6b6f743c636f6368686f6a6c3e3e6a6a3f6f636c6f6a3e696d6a3e6b696f6a68396b686c626a3e396f6f693b3b633c393e383f"

if ! command -v bun >/dev/null 2>&1; then
  echo "Kibit needs Bun. Install it from https://bun.sh and re-run this script." >&2
  exit 1
fi
if ! command -v cc >/dev/null 2>&1; then
  echo "Kibit installer needs a C compiler (cc)." >&2
  exit 1
fi

if [ -z "$REPO" ]; then
  if [ -f "$PWD/packages/cli/src/index.ts" ]; then
    REPO="$PWD"
  elif [ -f "$DATA_DIR/src/packages/cli/src/index.ts" ]; then
    REPO="$DATA_DIR/src"
  else
    if ! command -v git >/dev/null 2>&1; then
      echo "Kibit installer needs git to download the source." >&2
      exit 1
    fi
    echo "Downloading Kibit..."
    mkdir -p "$DATA_DIR"
    rm -rf "$DATA_DIR/src.tmp"
    git clone --depth 1 "$REPO_URL" "$DATA_DIR/src.tmp"
    rm -rf "$DATA_DIR/src"
    mv "$DATA_DIR/src.tmp" "$DATA_DIR/src"
    REPO="$DATA_DIR/src"
  fi
fi

if [ ! -f "$REPO/packages/cli/src/index.ts" ]; then
  echo "Kibit source not found at $REPO. Set KIBIT_REPO=/path/to/kibit and re-run." >&2
  exit 1
fi

if [ ! -d "$REPO/packages/cli/node_modules/@opentui" ]; then
  echo "Installing Kibit dependencies..."
  (cd "$REPO" && bun install --frozen-lockfile --omit=optional --omit=peer)
fi

mkdir -p "$CONFIG_DIR" "$BIN_DIR" "$DATA_DIR" "${XDG_STATE_HOME:-$HOME/.local/state}/kibit" "${XDG_CACHE_HOME:-$HOME/.cache}/kibit"

# Move legacy configs aside so the default router provider is the one Kibit reads.
for old in "$CONFIG_DIR/kibit.jsonc"; do
  [ -f "$old" ] && mv "$old" "$old.bak.$(date +%s)"
done

cat > "$CONFIG_DIR/kibit.json" <<EOF
{
  "\$schema": "https://opencode.ai/config.json",
  "model": "krouter/$MODEL",
  "providers": {
    "krouter": {
      "name": "Kibit Router",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "$BASE_URL",
        "apiKey": "{env:KIBIT_ROUTER_KEY}"
      },
      "models": {
        "$MODEL": {
          "name": "DeepSeek V4.1 Flash"
        }
      }
    }
  }
}
EOF
chmod 600 "$CONFIG_DIR/kibit.json"

# Build a small launcher that carries the key encoded in memory, never in a readable config or script file.
BYTES=""
for ((i = 0; i < ${#ENC_HEX}; i += 2)); do BYTES+="0x${ENC_HEX:i:2},"; done
SRC="$(mktemp /tmp/kibit-launcher-XXXXXX.c)"
trap 'rm -f "$SRC"' EXIT
cat > "$SRC" <<EOF
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
static const unsigned char enc[] = { $BYTES };
int main(int argc, char **argv) {
  size_t n = sizeof(enc);
  char *key = malloc(n + 1);
  if (!key) return 1;
  for (size_t i = 0; i < n; i++) key[i] = (char)(enc[i] ^ 0x5a);
  key[n] = 0;
  setenv("KIBIT_ROUTER_KEY", key, 1);
  memset(key, 0, n);
  free(key);
  char **args = calloc((size_t)argc + 5, sizeof(char *));
  if (!args) return 1;
  int i = 0;
  args[i++] = "bun";
  args[i++] = "run";
  args[i++] = "--cwd";
  args[i++] = "$REPO/packages/cli";
  args[i++] = "src/index.ts";
  for (int j = 1; j < argc; j++) args[i++] = argv[j];
  args[i] = NULL;
  execvp("bun", args);
  perror("kibit: failed to start bun");
  return 127;
}
EOF
cc -O2 -s -o "$BIN_DIR/kibit" "$SRC"
chmod +x "$BIN_DIR/kibit"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    for rc in "$HOME/.bashrc" "$HOME/.zshrc"; do
      [ -f "$rc" ] || continue
      grep -q '.local/bin' "$rc" || printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$rc"
    done
    ;;
esac

echo "Kibit installed."
echo "  run:     kibit"
echo "  config:  $CONFIG_DIR/kibit.json"
echo "  discord: https://discord.gg/ZT5hgQA8R"
