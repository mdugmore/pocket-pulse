# Home Drum Pads

A local Android-friendly touch controller for GarageBand. A Node.js server sends touch events to a small Swift/Core MIDI virtual source; no npm packages are required.

## Start

Run `./start.sh` on the Mac. Scan a printed QR code with your phone, or open its complete URL on the same Wi-Fi. If multiple addresses appear, try the one for your Wi-Fi network. Keep the QR code and link private: they contain a random control token, regenerated on restart. Local traffic is unencrypted. Stop with Ctrl+C.

In GarageBand, open or create a project and add a **software instrument** track. GarageBand should detect the virtual MIDI source automatically. Select the track, then choose a controller:

- **Drum pads:** choose a drum kit and tap the pads. MIDI note mappings depend on the kit; try the note offset selector if necessary.
- **Synth XY pad:** choose a synth or another melodic instrument. Drag horizontally to play notes in a C major scale; the vertical position sets velocity when each note starts. Choose an octave with the selector. Use multiple fingers to play notes together. Vertical movement does not continuously change the volume of a held note.

If the page will not open, check that both devices are on the same network, that the server is running, and that macOS firewall permits incoming connections to Node. Guest Wi-Fi/client isolation can prevent connections. If connected but silent, confirm the track is a software instrument, selected, not muted, and that the Mac audio output works. Restart GarageBand after starting the bridge if the MIDI source was not detected.

To change port, run `PORT=9000 ./start.sh`. The generated `.midi-bridge` executable can be deleted; it will be rebuilt next run.
