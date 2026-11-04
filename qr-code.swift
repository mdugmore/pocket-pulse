import CoreImage
import Foundation

// Read the private URL from stdin rather than exposing it in process arguments.
guard let url = readLine(), let filter = CIFilter(name: "CIQRCodeGenerator") else { exit(1) }
filter.setValue(Data(url.utf8), forKey: "inputMessage")
filter.setValue("M", forKey: "inputCorrectionLevel")
guard let image = filter.outputImage else { exit(1) }
let size = Int(image.extent.width)
var pixels = [UInt8](repeating: 0, count: size * size)
let context = CIContext(options: nil)
pixels.withUnsafeMutableBytes { bytes in
    context.render(image, toBitmap: bytes.baseAddress!, rowBytes: size, bounds: image.extent, format: .L8, colorSpace: CGColorSpaceCreateDeviceGray())
}
let quiet = 4
let total = size + quiet * 2
func dark(_ x: Int, _ y: Int) -> Bool {
    let x = x - quiet, y = y - quiet
    guard x >= 0, x < size, y >= 0, y < size else { return false }
    return pixels[y * size + x] < 128
}
// Black foreground on white background, with two QR modules per terminal row.
print("\u{001B}[30;47m", terminator: "")
for y in stride(from: 0, to: total, by: 2) {
    var line = ""
    for x in 0..<total {
        let top = dark(x, y), bottom = y + 1 < total && dark(x, y + 1)
        line += top ? (bottom ? "█" : "▀") : (bottom ? "▄" : " ")
    }
    print(line)
}
print("\u{001B}[0m", terminator: "")
