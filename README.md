# Pocket Pulse

Pocket Pulse turns a phone into a touch MIDI controller for GarageBand. The controller runs in a mobile browser. A Node.js server on the Mac forwards notes to a small Swift bridge, which exposes a virtual Core MIDI source.

## Get started

You’ll need a Mac running macOS 12 or newer with GarageBand, Node.js 22 or newer, and Swift from Xcode or the Xcode Command Line Tools. For phone control, connect both devices to the same trusted Wi-Fi network.

```sh
git clone https://github.com/mdugmore/pocket-pulse.git
cd pocket-pulse
npm ci
./start.sh
```

1. Scan a QR code from the Mac’s terminal with your phone, or open the complete URL printed beside it. If several addresses appear, use the one for your Wi-Fi network. To try it on your Mac, open the printed localhost URL.
2. In GarageBand, add or select a **software instrument** track. The bridge appears as the **Home Drum Pads** MIDI source.
3. Tap **Play test note**. If you hear it, tap **I heard it** and choose a controller. You can reopen the sound check at any time.

Press Ctrl+C to stop. Set a different port with `PORT=9000 ./start.sh`. The launcher builds the MIDI bridge the first time you run it and rebuilds it when the Swift source changes.

## Play

- **Drum pads** give you eight pads and three layouts. Try a note offset for a preset, or choose **Edit pads** to rename a pad and set its exact MIDI note. For **MIDI learn**, connect a MIDI keyboard or controller to the Mac, arm learn, play one note, then save the pad. The custom layout is saved in this browser.
- **Step sequencer** loops one bar of 16 steps. Start with the supplied backbeat or load another example, tap cells to edit it, and use **Mute** to silence the beat while the clock keeps running. The pattern and tempo are saved in this browser. Choose **GarageBand MIDI** to send the loop to a selected drum kit, or use **Browser drums** and switch to the XY pad to play a GarageBand synth over the beat.
- **Synth XY pad** labels the notes of the selected key and scale. Root notes have their own highlight, and sounding lanes light up. Drag across lanes to change pitch, touch higher for greater attack velocity, and use several fingers to play a chord. **Performance view** enlarges the surface.
- **Arpeggiator** plays held pitches in ascending or descending order at eighth-note intervals. It shares the sequencer’s clock. Both run in the browser independently of the GarageBand transport.
- **All notes off** stops the sequencer and releases notes from this browser. Leaving the tab also stops playback.

## How it works

```text
Phone browser → WebSocket over Wi-Fi → Node.js → Swift over stdin → Core MIDI → GarageBand
```

[`controller.js`](controller.js) translates gestures into notes and runs the shared clock. [`drums.js`](drums.js) generates the optional browser drum sounds. [`server.js`](server.js) serves the page, authorizes controllers using a fresh session token, and tracks held notes. [`midi-bridge.swift`](midi-bridge.swift) sends MIDI packets to macOS and reads incoming notes during MIDI learn. [`qr-code.swift`](qr-code.swift) renders the pairing links as QR codes in the terminal.

Keep the pairing URL and QR code private. Anyone with the token who can reach the server can play notes until you restart it. Traffic uses unencrypted HTTP and WebSocket. Run Pocket Pulse on a trusted local network and keep its port off the public internet.

## Troubleshooting

- **The phone can’t connect.** Check that both devices are on the same Wi-Fi and that the Mac’s firewall allows Node.js to accept incoming connections. Guest networks may prevent devices from reaching each other.
- **The page asks for the full link or keeps retrying.** Reopen the complete URL from the current terminal session, including everything after the `#`. Restarting Pocket Pulse generates a new token.
- **The controller connects but there’s no sound.** Select an unmuted software instrument track and verify the Mac’s audio output. Relaunch GarageBand after starting Pocket Pulse if it has missed the virtual MIDI source.
