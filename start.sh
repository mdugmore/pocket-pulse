#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x .midi-bridge || midi-bridge.swift -nt .midi-bridge ]]; then
  echo 'Building MIDI bridge (first run may take a moment)…'
  swiftc midi-bridge.swift -o .midi-bridge
fi
exec node server.js
