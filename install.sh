#!/bin/bash
# Đăng ký cầu nối (native messaging host) cho Chrome của người dùng hiện tại.
# Gỡ: ./install.sh --uninstall
set -euo pipefail
cd "$(dirname "$0")"
NAME=com.agenthub.claude_translate
DIR="${CHROME_HOST_DIR:-$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts}"
if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "${DIR:?}/${NAME:?}.json"; echo "Đã gỡ cầu nối."; exit 0
fi
mkdir -p "$DIR"
chmod +x host/host.py
/usr/bin/python3 - "$PWD" "$DIR/$NAME.json" <<'PY'
import base64, hashlib, json, sys
root, out = sys.argv[1:]
key = json.load(open(root + "/extension/manifest.json"))["key"]
digest = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
ext_id = "".join(chr(ord("a") + int(c, 16)) for c in digest)
json.dump({
    "name": "com.agenthub.claude_translate",
    "description": "Claude Translate bridge",
    "path": root + "/host/host.py",
    "type": "stdio",
    "allowed_origins": ["chrome-extension://%s/" % ext_id],
}, open(out, "w"), indent=2)
print("Đã cài cầu nối cho extension", ext_id)
PY
echo "Thư mục cần nạp ở chrome://extensions (Load unpacked): $PWD/extension"
