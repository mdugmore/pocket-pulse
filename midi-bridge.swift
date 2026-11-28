import Foundation
import CoreMIDI

// Node releases held notes and closes stdin when the launcher receives Ctrl+C.
signal(SIGINT, SIG_IGN)

var client = MIDIClientRef()
var source = MIDIEndpointRef()
func check(_ status: OSStatus, _ operation: String) {
    if status != noErr {
        fputs("\(operation) failed: \(status)\n", stderr)
        exit(1)
    }
}

final class MIDILearn {
    private let queue = DispatchQueue(label: "Pocket Pulse MIDI Learn")
    private var port = MIDIPortRef()
    private var connected = Set<MIDIEndpointRef>()
    private var armed = false

    init(client: MIDIClientRef) {
        let context = Unmanaged.passUnretained(self).toOpaque()
        MIDIInputPortCreateWithProtocol(client, "Pocket Pulse MIDI Learn" as CFString, ._1_0, &port) { list, _ in
            MIDIEventListForEachEvent(list, { context, _, message in
                guard message.type == .channelVoice1, message.channelVoice1.status == .noteOn,
                      message.channelVoice1.note.velocity > 0, let context else { return }
                let listener = Unmanaged<MIDILearn>.fromOpaque(context).takeUnretainedValue()
                listener.receive(message.channelVoice1.note.number)
            }, context)
        }
    }

    func start(excluding output: MIDIEndpointRef) {
        queue.sync {
            if port != 0 {
                for index in 0..<MIDIGetNumberOfSources() {
                    let source = MIDIGetSource(index)
                    if source != 0 && source != output && !connected.contains(source),
                       MIDIPortConnectSource(port, source, nil) == noErr {
                        connected.insert(source)
                    }
                }
            }
            armed = !connected.isEmpty
            if !armed {
                print("LEARN_UNAVAILABLE")
                fflush(stdout)
            }
        }
    }

    private func disarm() {
        armed = false
        for source in connected { MIDIPortDisconnectSource(port, source) }
        connected.removeAll()
    }

    private func receive(_ note: UInt8) {
        queue.async {
            guard self.armed else { return }
            self.disarm()
            print("LEARNED \(note)")
            fflush(stdout)
        }
    }

    func stop() {
        queue.sync { disarm() }
    }
}

check(MIDIClientCreate("Home Drum Pads" as CFString, nil, nil, &client), "MIDI client")
check(MIDISourceCreate(client, "Home Drum Pads" as CFString, &source), "MIDI source")
let learn = MIDILearn(client: client)
print("READY")
fflush(stdout)
while let line = readLine() {
    if line == "LEARN" {
        learn.start(excluding: source)
        continue
    }
    if line == "UNLEARN" {
        learn.stop()
        continue
    }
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
learn.stop()
MIDIEndpointDispose(source)
MIDIClientDispose(client)
