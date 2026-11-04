# Home Drum Pads

A local Android-friendly touch controller for GarageBand. A Node.js server sends touch events to a small Swift/Core MIDI virtual source; no npm packages are required.

## Start

Run `./start.sh` on the Mac. Open the complete printed URL on your phone on the same Wi-Fi. Keep the link private: it contains a random control token, regenerated on restart. Local traffic is unencrypted. Stop with Ctrl+C.

In GarageBand, open or create a project, add a **software instrument** track, and choose a drum kit. GarageBand should detect the virtual MIDI source automatically. Select the track and tap the pads. MIDI note mappings depend on the chosen kit; try the note offset selector if necessary.

If the page will not open, check that both devices are on the same network, that the server is running, and that macOS firewall permits incoming connections to Node. Guest Wi-Fi/client isolation can prevent connections. If connected but silent, confirm the track is a software instrument, selected, not muted, and that the Mac audio output works. Restart GarageBand after starting the bridge if the MIDI source was not detected.

To change port, run `PORT=9000 ./start.sh`. The generated `.midi-bridge` executable can be deleted; it will be rebuilt next run.
