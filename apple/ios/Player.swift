import AVFoundation
import SwiftUI
import WebKit

/// The engine, in Go, linked into the app: the same one as on computers.
enum Core {
    static func take(_ p: UnsafeMutablePointer<CChar>?) -> [String: String] {
        guard let p else { return [:] }
        defer { EPFree(p) }
        return (try? JSONSerialization.jsonObject(with: Data(String(cString: p).utf8))) as? [String: String] ?? [:]
    }
    /// What the person sees as On My iPhone, EDX Player.
    static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    static func start() throws -> String {
        let dir = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("player")
        let want: [String: Any] = ["dir": dir.path, "key": try Key.get().base64EncodedString(), "platform": "ios", "downloads": documents.appendingPathComponent("Free music").path, "temp": FileManager.default.temporaryDirectory.path, "roots": [documents.path]]
        let text = String(data: try JSONSerialization.data(withJSONObject: want), encoding: .utf8)!
        let r = text.withCString { take(EPStart(UnsafeMutablePointer(mutating: $0))) }
        if let u = r["url"] { return u }
        throw Problem(text: r["error"] ?? "The engine didn't start.")
    }
    static func wake() -> String? { take(EPWake())["url"] }
    static func play(_ s: String) { s.withCString { EPLink(UnsafeMutablePointer(mutating: $0)) } }
}
struct Problem: LocalizedError { let text: String; var errorDescription: String? { text } }

/// The storage key, in this device's Keychain. It never moves to another device or a backup.
enum Key {
    static func get() throws -> Data {
        let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "EDX Player", kSecAttrAccount: "storage"]
        var out: CFTypeRef?
        let s = SecItemCopyMatching(q.merging([kSecReturnData: true]) { $1 } as CFDictionary, &out)
        if s == errSecSuccess, let d = out as? Data, d.count == 32 { return d }
        guard s == errSecItemNotFound else { throw Problem(text: "The Keychain didn't give EDX Player its key (\(s)).") }
        var b = Data(count: 32)
        guard b.withUnsafeMutableBytes({ SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }) == errSecSuccess else { throw Problem(text: "A key couldn't be made.") }
        let a = SecItemAdd(q.merging([kSecValueData: b, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
        guard a == errSecSuccess else { throw Problem(text: "The key couldn't be saved in the Keychain (\(a)).") }
        return b
    }
}

final class Model: ObservableObject {
    static let shared = Model()
    let page = Page()
    @Published var problem: String?
    @Published var back = Color(red: 0.059, green: 0.031, blue: 0.047)
    @Published var dark = true
    @Published var file: URL?
    var begun = false

    init() {
        page.leave = { UIApplication.shared.open($0) }
        page.saved = { [weak self] u in self?.file = u }
        page.said = { [weak self] in self?.said($0) }
        page.web.isOpaque = false
        page.web.scrollView.bounces = false
        page.web.scrollView.contentInsetAdjustmentBehavior = .never
        Deck.shared.tell = { [weak self] js in self?.page.web.evaluateJavaScript("typeof Phone === 'object' && " + js) }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default) // goes on with the screen off, and with the switch on silent
    }
    func begin() {
        if begun { // the system may have closed our port while we slept
            page.web.evaluateJavaScript("typeof Phone === 'object' && Phone.away(false)")
            Deck.shared.say(back: true)
            DispatchQueue.global().async { let u = Core.wake(); DispatchQueue.main.async { if let u, !u.hasPrefix(self.page.home) { self.page.open(u) } } }
            return
        }
        begun = true
        DispatchQueue.global().async {
            do { let u = try Core.start(); DispatchQueue.main.async { Deck.shared.home = u; self.page.open(u)
                #if targetEnvironment(simulator)
                self.tryOut()
                #endif
            } } catch { DispatchQueue.main.async { self.problem = error.localizedDescription } }
        }
    }
    #if targetEnvironment(simulator)
    /// For the tests: does what a person would, and writes down what happened. Started with --try.
    func tryOut() {
        guard CommandLine.arguments.contains("--try") else { return }
        let steps: [(Double, String, String)] = [
            (14, "start", "JSON.stringify([Main.ready,Library.items.length,Host.info.platform])"),
            (15, "play", "Player.replace(Library.items),1"),
            (16, "looking", "(async()=>{const p=new RTCPeerConnection();p.createDataChannel('x');await p.setLocalDescription(await p.createOffer());await wait(2500);window.ways=(p.localDescription.sdp.match(/a=candidate.*/g)||['none']).join(' ; ');window.nearby=(await Host.call('near')).join()})(),1"),
            (20, "playing", "JSON.stringify([Player.deck.time,Player.paused,!!Player.deck.ext,Player.now.title])"),
            (21, "ways", "nearby + ' : ' + ways"),
            (21, "near the end", "Player.seek(Player.deck.duration-14),1"),
        ]
        var out: [String: String] = [:]
        func keep() { try? JSONSerialization.data(withJSONObject: out).write(to: Core.documents.appendingPathComponent("try.json")) }
        for t in stride(from: 24.0, through: 64, by: 5) { DispatchQueue.main.asyncAfter(deadline: .now() + t) { out["at \(Int(t))"] = "\(UIApplication.shared.applicationState == .active ? "in front" : "behind") \(Deck.shared.title) \(Int(Deck.shared.time)) \(Deck.shared.playing)"; keep() } }
        for t in [95.0] { DispatchQueue.main.asyncAfter(deadline: .now() + t) { self.page.web.evaluateJavaScript("JSON.stringify([Player.deck.time,Player.paused,document.hidden,Player.now.title])") { v, e in out["back"] = "\(v ?? "nothing")"; keep() } } }
        for (t, name, js) in steps {
            DispatchQueue.main.asyncAfter(deadline: .now() + t) {
                self.page.web.evaluateJavaScript(js) { v, e in
                    out[name] = "\(v ?? e?.localizedDescription ?? "nothing")"
                    keep()
                }
            }
        }
    }
    #endif
    func away() { page.web.evaluateJavaScript("typeof Phone === 'object' && Phone.away(true)") }
    func said(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "playing": break // the deck below knows already
        case "theme":
            dark = m["dark"] as? Bool ?? true
            if let h = m["bg"] as? String, let n = Int(h.dropFirst(), radix: 16) { back = Color(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255) }
        default: Deck.shared.hear(m)
        }
    }
    /// A song from Files or another app, or a magnet link.
    func open(_ u: URL) {
        if !u.isFileURL { return Core.play(u.absoluteString) }
        let ours = u.startAccessingSecurityScopedResource()
        defer { if ours { u.stopAccessingSecurityScopedResource() } }
        if u.path.hasPrefix(Core.documents.path) { return Core.play(u.path) }
        let to = Core.documents.appendingPathComponent(u.lastPathComponent)
        if !FileManager.default.fileExists(atPath: to.path) { do { try FileManager.default.copyItem(at: u, to: to) } catch { problem = error.localizedDescription; return } }
        Core.play(to.path)
    }
}

struct Web: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { Model.shared.page.web }
    func updateUIView(_ v: WKWebView, context: Context) {}
}
struct Share: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [url], applicationActivities: nil) }
    func updateUIViewController(_ v: UIActivityViewController, context: Context) {}
}
extension URL: @retroactive Identifiable { public var id: String { absoluteString } }

@main struct PlayerApp: App {
    @ObservedObject var m = Model.shared
    @Environment(\.scenePhase) var phase
    var body: some Scene {
        WindowGroup {
            ZStack { m.back.ignoresSafeArea(); Web().ignoresSafeArea(.container, edges: .all) }
                .preferredColorScheme(m.dark ? .dark : .light)
                .alert("EDX Player", isPresented: .constant(m.problem != nil)) { Button("OK") { m.problem = nil } } message: { Text(m.problem ?? "") }
                .sheet(item: $m.file) { Share(url: $0) }
                .onOpenURL { m.open($0) }
        }
        .onChange(of: phase) { _, p in if p == .active { m.begin() } else if p == .background { m.away() } }
    }
}
