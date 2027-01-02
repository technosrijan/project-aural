import CoreGraphics
import Foundation
// tap <x> <y> <ms> <dx> : in points from the top left of the Simulator's window
let a = CommandLine.arguments.dropFirst().map { Double($0)! }
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
let wins = list.filter { ($0["kCGWindowOwnerName"] as? String) == "Simulator" && (($0["kCGWindowLayer"] as? Int) ?? 1) == 0 }
guard let b = wins.compactMap({ CGRect(dictionaryRepresentation: $0["kCGWindowBounds"] as! CFDictionary) }).max(by: { $0.width * $0.height < $1.width * $1.height }) else { print("no window"); exit(0) }
var p = CGPoint(x: b.minX + a[0], y: b.minY + a[1])
func send(_ t: CGEventType) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!.post(tap: .cghidEventTap) }
send(.mouseMoved); usleep(100_000); send(.leftMouseDown); usleep(UInt32(a[2] * 1000))
if a[3] != 0 { for _ in 0..<6 { p.x += a[3] / 6; send(.leftMouseDragged); usleep(20_000) } }
send(.leftMouseUp); print(Int(a[0]), Int(a[1]))
