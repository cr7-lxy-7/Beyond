#!/bin/zsh
cd "${0:A:h}"
bin="$(command -v node)"
if [[ ! -x "$bin" ]]; then bin="/Applications/ChatGPT.app/Contents/Resources/node"; fi
if [[ ! -x "$bin" ]]; then echo "需要 Node.js 22.12 或更高版本。"; exit 1; fi
if /usr/bin/curl -fsS http://127.0.0.1:4818/ 2>/dev/null | /usr/bin/grep -q 'beyond. — Explore'; then
 /usr/bin/open http://127.0.0.1:4818/
 exit 0
fi
echo '保持此窗口开启即可使用，按 Control + C 停止。'
"$bin" serve.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null' EXIT INT TERM
sleep 1
if kill -0 "$pid" 2>/dev/null; then /usr/bin/open http://127.0.0.1:4818/; fi
wait "$pid"
