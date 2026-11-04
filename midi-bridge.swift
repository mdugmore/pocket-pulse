import Foundation
import CoreMIDI

var client = MIDIClientRef()
var source = MIDIEndpointRef()
func check(_ status: OSStatus, _ operation: String) {
    if status != noErr {
        fputs("\(operation) failed: \(status)\n", stderr)
        exit(1)
    }
}
check(MIDIClientCreate("Home Drum Pads" as CFString, nil, nil, &client), "MIDI client")
check(MIDISourceCreate(client, "Home Drum Pads" as CFString, &source), "MIDI source")
print("READY")
fflush(stdout)
while let line = readLine() {
    let parts = line.split(separator: " ")
    guard parts.count == 3, let status = UInt8(parts[0]), let note = UInt8(parts[1]), let velocity = UInt8(parts[2]), (status == 128 || status == 144), note < 128, velocity < 128 else { continue }
    var list = MIDIPacketList()
    withUnsafeMutablePointer(to: &list) { ptr in
        let packet = MIDIPacketListInit(ptr)
        let bytes: [UInt8] = [status, note, velocity]
        bytes.withUnsafeBufferPointer { buffer in
            _ = MIDIPacketListAdd(ptr, MemoryLayout<MIDIPacketList>.size, packet, 0, 3, buffer.baseAddress!)
        }
        MIDIReceived(source, ptr)
    }
}
MIDIEndpointDispose(source)
MIDIClientDispose(client)
