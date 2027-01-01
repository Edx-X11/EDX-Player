import AVFoundation
import MediaPlayer
import UIKit

struct Song {
    let id: String, url: String, title: String, artist: String, album: String, dur: Double, live: Bool, art: String
    init?(_ m: [String: Any]?) {
        guard let m, let id = m["id"] as? String, let url = m["url"] as? String else { return nil }
        self.id = id; self.url = url; title = m["title"] as? String ?? ""; artist = m["artist"] as? String ?? ""; album = m["album"] as? String ?? ""; dur = m["dur"] as? Double ?? 0; live = m["live"] as? Bool ?? false; art = m["art"] as? String ?? ""
    }
}

/// Plays the sound itself, with the system's player. The page sleeps when the app is out of sight; this doesn't, so it
/// keeps its own copy of the queue and moves on by itself. What happened is told to the page when it's awake again.
final class Deck: NSObject {
    static let shared = Deck()
    /// Says something to the page, as JSON.
    var tell: (String) -> Void = { _ in }
    var home = "" { didSet { token = URLComponents(string: home)?.queryItems?.first { $0.name == "k" }?.value ?? "" } }
    private(set) var id = ""
    private let player = AVPlayer()
    private var token = "", now: Song?, next: [Song] = [], back: [Song] = [], one = false, live = false, want = false, rate: Float = 1, moved = false, cover: MPMediaItemArtwork?, watch: NSKeyValueObservation?, drawing: NSKeyValueObservation?, ending: NSObjectProtocol?

    override init() {
        super.init()
        player.automaticallyWaitsToMinimizeStalling = true
        player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 1), queue: .main) { [weak self] _ in self?.say() }
        drawing = player.observe(\.timeControlStatus) { [weak self] _, _ in DispatchQueue.main.async { self?.say(); self?.show() } }
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in self?.play(); return .success }
        c.pauseCommand.addTarget { [weak self] _ in self?.pause(); return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in guard let s = self else { return .commandFailed }; s.want ? s.pause() : s.play(); return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in self?.step(1) == true ? .success : .noSuchContent }
        c.previousTrackCommand.addTarget { [weak self] _ in self?.step(-1) == true ? .success : .noSuchContent }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }; self?.seek(e.positionTime); return .success }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in // a call, or another app's sound
            guard let s = self, let t = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
            if t == AVAudioSession.InterruptionType.began.rawValue { s.say(); return }
            let o = AVAudioSession.InterruptionOptions(rawValue: n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
            if s.want && o.contains(.shouldResume) { s.play() } else { s.pause() }
        }
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] n in // headphones came out
            if n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { self?.pause() }
        }
    }

    var time: Double { let t = player.currentTime().seconds; return t.isFinite ? t : 0 }
    var playing: Bool { player.timeControlStatus != .paused }
    var title: String { now?.title ?? "" }

    /// What the page asked for.
    func hear(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "load": load(m["id"] as? String ?? "", m["url"] as? String ?? "", at: m["at"] as? Double ?? 0, live: m["live"] as? Bool ?? false); now = nil; moved = false
        case "play": play()
        case "pause": pause()
        case "seek": seek(m["at"] as? Double ?? 0)
        case "volume": player.volume = Float(min(1, max(0, m["v"] as? Double ?? 1)))
        case "rate": rate = Float(m["r"] as? Double ?? 1); if want { player.rate = rate }
        case "end": want = false; player.replaceCurrentItem(with: nil); id = ""; now = nil; MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        case "queue":
            guard m["id"] as? String == id else { return }
            let was = now?.art
            now = Song(m["now"] as? [String: Any]); next = (m["list"] as? [[String: Any]] ?? []).compactMap(Song.init); back = (m["back"] as? [[String: Any]] ?? []).compactMap(Song.init); one = m["one"] as? Bool ?? false
            if now?.art != was { picture() }
            show()
        default: break
        }
    }

    private func load(_ i: String, _ u: String, at: Double, live l: Bool) {
        id = i; live = l
        guard let url = u.hasPrefix("/") ? URL(fileURLWithPath: u) : URL(string: u) else { return say(error: "That address can't be played.") }
        var o: [String: Any] = [:]
        if url.host == "127.0.0.1", let c = HTTPCookie(properties: [.name: "edx_player_\(url.port ?? 0)", .value: token, .domain: "127.0.0.1", .path: "/"]) { o[AVURLAssetHTTPCookiesKey] = [c] }
        let item = AVPlayerItem(asset: AVURLAsset(url: url, options: o))
        item.audioTimePitchAlgorithm = .timeDomain
        watch = item.observe(\.status) { [weak self] x, _ in DispatchQueue.main.async { if x.status == .failed { self?.failed(x.error) } else { self?.say() } } }
        if let e = ending { NotificationCenter.default.removeObserver(e) }
        ending = NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self] _ in self?.ended() }
        player.replaceCurrentItem(with: item)
        if at > 0 && !l { player.seek(to: CMTime(seconds: at, preferredTimescale: 1000)) }
    }
    private func play() { want = true; try? AVAudioSession.sharedInstance().setActive(true); player.playImmediately(atRate: rate); show() }
    private func pause() { want = false; player.pause(); say(); show() }
    private func seek(_ t: Double) { player.seek(to: CMTime(seconds: t, preferredTimescale: 1000), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in DispatchQueue.main.async { self?.say(); self?.show() } } }
    private var asleep: Bool { UIApplication.shared.applicationState != .active }

    private func ended() {
        if one { seek(0); play(); return }
        if asleep { if !step(1) { want = false; say() } } else { want = false; say(ended: true) }
    }
    private func failed(_ e: Error?) {
        if asleep && !live && step(1) { return }
        say(error: (e as NSError?)?.localizedDescription ?? "It can't be played.")
    }
    /// On or back through the queue. The page does it when it's awake, because it knows about videos and other players too.
    @discardableResult private func step(_ d: Int) -> Bool {
        if !asleep { tell("Phone.press('\(d > 0 ? "next" : "prev")')"); return true }
        if d < 0 && time > 4 { seek(0); return true }
        guard let s = d > 0 ? next.first : back.last else { return false }
        if d > 0 { next.removeFirst(); if let n = now { back.append(n) } } else { back.removeLast(); if let n = now { next.insert(n, at: 0) } }
        now = s; moved = true; cover = nil
        load(s.id, s.url, at: 0, live: s.live); play(); picture()
        return true
    }

    func say(error: String? = nil, ended: Bool = false, back: Bool = false) {
        guard !id.isEmpty, !asleep || back else { return }
        var m: [String: Any] = ["id": id, "pos": time, "playing": want && error == nil && !ended, "moved": moved, "live": live]
        if let d = player.currentItem?.duration.seconds, d.isFinite { m["dur"] = d }
        if let error { m["error"] = error; want = false }
        if ended { m["ended"] = true }
        if let b = try? JSONSerialization.data(withJSONObject: m), let s = String(data: b, encoding: .utf8) { tell("Phone.heard(\(s))") }
    }

    private func show() {
        guard let s = now else { return }
        var i: [String: Any] = [MPMediaItemPropertyTitle: s.title, MPMediaItemPropertyArtist: s.artist, MPMediaItemPropertyAlbumTitle: s.album, MPNowPlayingInfoPropertyElapsedPlaybackTime: time, MPNowPlayingInfoPropertyPlaybackRate: want ? Double(rate) : 0, MPNowPlayingInfoPropertyIsLiveStream: live]
        if !live { let d = player.currentItem?.duration.seconds ?? 0; i[MPMediaItemPropertyPlaybackDuration] = d.isFinite && d > 0 ? d : s.dur }
        if let cover { i[MPMediaItemPropertyArtwork] = cover }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = i
        MPRemoteCommandCenter.shared().changePlaybackPositionCommand.isEnabled = !live
    }
    private func picture() {
        cover = nil
        guard let a = now?.art, let u = URL(string: a) else { return }
        var q = URLRequest(url: u); q.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        let who = id
        URLSession.shared.dataTask(with: q) { [weak self] d, _, _ in
            guard let d, let i = UIImage(data: d) else { return }
            DispatchQueue.main.async { if self?.id == who { self?.cover = MPMediaItemArtwork(boundsSize: i.size) { _ in i }; self?.show() } }
        }.resume()
    }
}
