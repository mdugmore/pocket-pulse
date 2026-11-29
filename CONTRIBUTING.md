# Contributing to Pocket Pulse

Thanks for your interest in contributing to Pocket Pulse! Whether you’re fixing a bug, adding a musical feature, improving accessibility, or porting the MIDI bridge to another OS, pull requests and issues are very welcome.

## Project philosophy

Pocket Pulse is intentionally lightweight and easy to hack on:

- **Zero build step on the frontend**: Plain HTML, CSS, and vanilla ES modules (`controller.js`, `sequencer.mjs`, `drums.js`).
- **Minimal dependencies**: Only `ws` on the Node.js side, plus macOS system frameworks (`CoreMIDI`, `CoreImage`) in Swift.
- **Safety first**: Keep the pairing token in the URL fragment, validate all WebSocket inputs on the server, and ensure disconnecting clients never leave stuck MIDI notes.

## Local development

### Requirements

- macOS 12+ with Xcode Command Line Tools (`swiftc`)
- Node.js 22+
- GarageBand or any Core MIDI-compatible DAW

### Setup & run

```sh
git clone https://github.com/mdugmore/pocket-pulse.git
cd pocket-pulse
npm ci
npm start
```

`start.sh` compiles `midi-bridge.swift` into `.midi-bridge` on first run and rebuilds it automatically whenever `midi-bridge.swift` is newer than the binary.

### Running tests

```sh
npm test
```

You can also verify the Swift sources compile cleanly without launching the server:

```sh
swiftc midi-bridge.swift -o .midi-bridge
swiftc -typecheck qr-code.swift
```

## Architecture quick reference

- `index.html`, `style.css` — Mobile-first touch UI and neon performance styling.
- `controller.js` — Touch/Pointer Events, drum pads, XY synth, arpeggiator, step sequencer UI, and WebSocket client.
- `sequencer.mjs` — Pure timing, swing, velocity, and Standard MIDI File (`.mid`) encoding logic (shared by the browser and Node tests).
- `drums.js` — Web Audio API synthesized drum kit for standalone beat playback.
- `server.js` — HTTP asset server, token-authenticated WebSocket relay, heartbeat cleanup, and multi-controller note reference counting.
- `midi-bridge.swift` — Virtual Core MIDI source (`Pocket Pulse`) and incoming MIDI Learn listener communicating over stdin/stdout.
- `qr-code.swift` — Terminal QR code renderer using Core Image.

## Submitting a pull request

1. Fork the repository and create a branch from `main`.
2. Keep changes focused and small. Add or update unit tests in `test/` when changing timing, MIDI encoding, or server logic.
3. Verify `npm test` passes and test your changes manually in a mobile browser (or desktop browser in mobile viewport) with GarageBand if applicable.
4. Open a pull request describing *what* changed, *why*, and how you tested it. Screenshots or short recordings are appreciated for UI changes.

## Reporting issues

Open an issue using the bug report or feature request templates. For bugs, include your macOS version, Node.js version, phone OS/browser, and steps to reproduce.
