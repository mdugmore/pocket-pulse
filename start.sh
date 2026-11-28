#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! node -e "require.resolve('ws')" >/dev/null 2>&1; then
  echo 'Install Node.js 22 or newer and run npm ci before starting Pocket Pulse.' >&2
  exit 1
fi
if [[ ! -x .midi-bridge || midi-bridge.swift -nt .midi-bridge ]]; then
  echo 'Building MIDI bridge (first run may take a moment)…'
  swiftc midi-bridge.swift -o .midi-bridge
fi
exec node server.js
