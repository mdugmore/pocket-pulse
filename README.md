# Pocket Pulse

Pocket Pulse turns your phone into a touch MIDI controller, polyphonic XY synth, and 16-step sequencer for GarageBand—no extra hardware, no App Store install, and no build step.

The controller runs in a mobile browser over local Wi-Fi. A lightweight Node.js server on your Mac relays notes over WebSocket to a small Swift bridge, which exposes a virtual Core MIDI source directly to GarageBand (and any other macOS DAW).

<p align="center">
  <img src="docs/demo/pocket-pulse-demo.gif" alt="Pocket Pulse live demo — drum pads, polyphonic XY synth, and 16-step sequencer" width="640" />
</p>

<table>
  <tr>
    <td align="center"><img src="docs/demo/drum-pads.png" alt="Pocket Pulse drum pads" width="240" /><br /><sub><b>Drum pads</b> with custom layouts &amp; MIDI learn</sub></td>
    <td align="center"><img src="docs/demo/xy-performance.png" alt="Pocket Pulse XY synth performance view" width="240" /><br /><sub><b>Polyphonic XY synth</b> with scale lanes &amp; neon trails</sub></td>
    <td align="center"><img src="docs/demo/sequencer-live.png" alt="Pocket Pulse 16-step sequencer" width="380" /><br /><sub><b>16-step sequencer</b> with swing, accents, A–D slots &amp; MIDI export</sub></td>
  </tr>
</table>

## Get started

You’ll need a Mac running macOS 12 or newer with GarageBand (or another Core MIDI DAW), Node.js 22 or newer, and Swift from Xcode or the Xcode Command Line Tools. For phone control, connect both devices to the same trusted Wi-Fi network.

```sh
git clone https://github.com/mdugmore/pocket-pulse.git
cd pocket-pulse
npm ci
npm start
```

1. Scan a QR code from the Mac’s terminal with your phone, or open the complete URL printed beside it. If several addresses appear, use the one for your Wi-Fi network. To try it on your Mac, open the printed localhost URL.
2. In GarageBand, add or select a **software instrument** track. The bridge appears as the **Pocket Pulse** MIDI source.
3. Tap **Play test note**. If you hear it, tap **I heard it** and choose a controller. You can reopen the sound check at any time.

Press `Ctrl+C` to stop. Set a different port with `PORT=9000 ./start.sh`. The launcher compiles the Swift MIDI bridge the first time you run it and rebuilds it automatically whenever `midi-bridge.swift` changes.

## Play

- **Drum pads** give you eight pads and three layouts. Try a note offset for a preset, or choose **Edit pads** to rename a pad and set its exact MIDI note. For **MIDI learn**, connect a MIDI keyboard or controller to the Mac, arm learn, play one note, then save the pad. The custom layout is saved in your browser.
- **Step sequencer** loops one bar of 16 steps. Start with the supplied backbeat or load another example into the active slot. Tap a step to cycle through off, hit, and accent. Raise **Swing** to delay every second sixteenth note, or use **Mute** to silence the beat while keeping time. Choose **GarageBand MIDI** to send the loop to a selected drum kit, or use **Browser drums** and play a GarageBand synth over the beat.
- **Pattern slots A–D** save edits in your browser along with tempo and swing. Select a slot while stopped to edit it. During playback, select another slot to queue it for the next bar. Tap the active slot to cancel the queue. Stopping also clears the queue.
- **Export MIDI** downloads the active slot as a one-bar `.mid` file with the current pad pitches, tempo, swing, and accents. Move the file to your Mac if you downloaded it on your phone, then import it into your GarageBand project and select a drum kit for the region.
- **Synth XY pad** labels the notes of the selected key and scale. Root notes have their own highlight, and sounding lanes light up. Drag across lanes to change pitch, touch higher for greater attack velocity, and use several fingers to play a chord. **Performance view** enlarges the surface.
- **Arpeggiator** plays held pitches in ascending or descending order at eighth-note intervals. It shares the sequencer’s clock. Both run in the browser independently of the GarageBand transport.
- **All notes off** stops the sequencer and releases notes from this browser. Leaving the tab also stops playback.

## How it works

```text
Phone browser → WebSocket over Wi-Fi → Node.js → Swift over stdin → Core MIDI → GarageBand
```

- [`controller.js`](controller.js) translates touch gestures into notes and runs the shared clock.
- [`sequencer.mjs`](sequencer.mjs) shares timing, swing, velocity rules, and Standard MIDI File encoding between playback and `.mid` export.
- [`drums.js`](drums.js) synthesizes the optional Web Audio browser drum sounds.
- [`server.js`](server.js) serves the static assets, authorizes controllers with a per-session token, and tracks per-client note ownership so disconnecting phones never leave stuck notes.
- [`midi-bridge.swift`](midi-bridge.swift) sends Core MIDI packets to macOS and listens to incoming MIDI sources during MIDI learn.
- [`qr-code.swift`](qr-code.swift) renders pairing links as terminal QR codes via Core Image.

Keep the pairing URL and QR code private. Anyone with the token who can reach the server can play notes until you restart it. Traffic uses unencrypted HTTP and WebSocket—run Pocket Pulse on a trusted local network and keep its port off the public internet.

## Troubleshooting

- **The phone can’t connect.** Check that both devices are on the same Wi-Fi and that the Mac’s firewall allows Node.js to accept incoming connections. Guest networks may prevent devices from reaching each other.
- **The page asks for the full link or keeps retrying.** Reopen the complete URL from the current terminal session, including everything after the `#`. Restarting Pocket Pulse generates a new token.
- **The controller connects but there’s no sound.** Select an unmuted software instrument track and verify the Mac’s audio output. Relaunch GarageBand after starting Pocket Pulse if it has missed the virtual MIDI source.

## Roadmap & ideas for contributors

Pocket Pulse is intentionally small, hackable, and dependency-light (vanilla ES modules + one npm dependency). Contributions are very welcome! Here are a few areas that would make great pull requests:

- **Cross-platform MIDI bridges**: Add virtual MIDI bridge backends for Linux (ALSA / PipeWire) and Windows (loopMIDI / WinMM).
- **Expressive XY controls**: Map vertical drag or aftertouch to MIDI CC (filter cutoff, modulation wheel) or pitch bend.
- **Tighter clock & MIDI sync**: Measure touch-to-MIDI latency and explore syncing the sequencer/arpeggiator to macOS MIDI clock.
- **More musical tools**: Additional scales, chord pads, multi-bar patterns, or kit import/export as JSON.
- **More tests**: Expand the Node test suite (`npm test`) to cover server note-ownership ref-counting and WebSocket session handling.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, architecture notes, and how to submit a pull request. Please also review our [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Pocket Pulse is released under the [MIT License](LICENSE).
