import AVFoundation

@objc(RNRecorderPlayback)
public final class RecorderPlayback: NSObject, AVAudioPlayerDelegate {
  private var player: AVAudioPlayer?
  private var observer: NSObjectProtocol?
  private var previousCategory: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
  @objc public var onEnd: ((Bool) -> Void)?
  @objc public var onInterruption: ((Double) -> Void)?

  @objc public var position: Double { (player?.currentTime ?? 0) * 1000 }

  @objc(play:position:error:)
  public func play(_ uri: String, position: Double) throws {
    guard let url = URL(string: uri), url.isFileURL else { throw CocoaError(.fileReadInvalidFileName) }
    let audio = try AVAudioPlayer(contentsOf: url)
    let session = AVAudioSession.sharedInstance()
    previousCategory = (session.category, session.mode, session.categoryOptions)
    player = audio
    do {
      try session.setCategory(.playback, mode: .default)
      try session.setActive(true)
      audio.delegate = self
      seek(to: position)
      guard audio.play() else {
        throw NSError(domain: "RNRecorder", code: 3,
                      userInfo: [NSLocalizedDescriptionKey: "Playback could not start"])
      }
      WaveformPeaks.player = audio
      observer = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: session, queue: .main
      ) { [weak self] notification in
        guard let self, self.player != nil,
              let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              type == AVAudioSession.InterruptionType.began.rawValue else { return }
        let elapsed = self.position
        self.stop()
        self.onInterruption?(elapsed)
      }
    } catch {
      stop()
      throw error
    }
  }

  @objc(seekTo:)
  public func seek(to ms: Double) {
    guard let player else { return }
    player.currentTime = max(0, min(ms / 1000, player.duration - 0.001))
  }

  @objc public func stop() {
    guard let audio = player else { return }
    if let observer {
      NotificationCenter.default.removeObserver(observer)
      self.observer = nil
    }
    audio.delegate = nil
    audio.stop()
    player = nil
    WaveformPeaks.player = nil
    guard let (category, mode, options) = previousCategory else { return }
    previousCategory = nil
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setActive(false, options: .notifyOthersOnDeactivation)
      try session.setCategory(category, mode: mode, options: options)
    } catch {
      NSLog("RNRecorder could not restore the audio session: %@", error.localizedDescription)
    }
  }

  public func audioPlayerDidFinishPlaying(_ audio: AVAudioPlayer, successfully flag: Bool) {
    guard audio === player else { return }
    stop()
    onEnd?(flag)
  }

  public func audioPlayerDecodeErrorDidOccur(_ audio: AVAudioPlayer, error: Error?) {
    audioPlayerDidFinishPlaying(audio, successfully: false)
  }
}
