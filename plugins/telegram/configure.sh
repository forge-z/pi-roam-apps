#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")"
if (( $# < 4 || $# > 5 )); then echo 'Usage: configure.sh DATA_DIR SESSION_ID PERSON_ID TELEGRAM_USER_ID [TOPIC_ID]' >&2; exit 2; fi
node_bin=${PI_NODE:-$(command -v node || true)}
if [[ -z $node_bin ]]; then
  bins=(/opt/pi-runtime/pi/install/node/*/bin/node)
  if [[ ${#bins[@]} != 1 || ! -x ${bins[0]} ]]; then echo 'Set PI_NODE to your Pi Node executable.' >&2; exit 2; fi
  node_bin=${bins[0]}
fi
read -r -s -p 'BotFather token (hidden): ' token </dev/tty
printf '\n' >&2
printf '%s' "$token" | "$node_bin" configure.mjs "$@"
unset token
