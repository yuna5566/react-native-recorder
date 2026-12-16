import AVFoundation

@objc(RNRecorderSession)
public final class RecorderSession: NSObject {
  private let engine = AVAudioEngine()
  private let writer = DispatchQueue(label: "RNRecorder.writer")
  private let sampleRate = 44100.0
  private let url = FileManager.default.temporaryDirectory
    .appendingPathComponent(UUID().uuidString).appendingPathExtension("m4a")
  private var file: AVAudioFile?
  private let waveform = WaveformPeaks()
  private var gate = NoiseGate()
  private var peak: Float = 0
  private var writeError: Error?
  private var observer: NSObjectProtocol?
  @objc public var onInterruption: ((Double) -> Void)?
  @objc public var onPreparation: ((Double) -> Void)?
  @objc public private(set) var active = false
  @objc public private(set) var paused = false
  private var previousCategory: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?

  private var duration: Double { waveform.duration }

  @objc public static func clearWaveform() { WaveformPeaks.current = nil }

  @objc public func start() throws {
    let session = AVAudioSession.sharedInstance()
    previousCategory = (session.category, session.mode, session.categoryOptions)
    do {
      try session.setCategory(.playAndRecord, mode: .default, options: .defaultToSpeaker)
      try session.setActive(true)
      do {
        try engine.inputNode.setVoiceProcessingEnabled(true)
      } catch {
        NSLog("RNRecorder voice processing unavailable: %@", error.localizedDescription)
      }
      file = try AVAudioFile(forWriting: url, settings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: sampleRate,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 128000
      ])
      try startInput()
      WaveformPeaks.current = waveform
      active = true
      observer = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: session, queue: .main
      ) { [weak self] notification in
        guard let self, self.active, !self.paused,
              let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              type == AVAudioSession.InterruptionType.began.rawValue else { return }
        let duration = self.pause()
        self.onInterruption?(duration)
      }
    } catch {
      cancel()
      throw error
    }
  }

  private func startInput() throws {
    let input = engine.inputNode
    let hardware = input.outputFormat(forBus: 0)
    guard hardware.sampleRate > 0, hardware.channelCount > 0,
          let mono = file?.processingFormat,
          let converter = AVAudioConverter(from: hardware, to: mono) else {
      throw NSError(domain: "RNRecorder", code: 1,
                    userInfo: [NSLocalizedDescriptionKey: "Microphone input unavailable"])
    }
    converter.primeMethod = .none
    input.installTap(onBus: 0, bufferSize: 4410, format: hardware) { [weak self] buffer, _ in
      self?.enqueue(buffer, converter: converter)
    }
    do {
      try engine.start()
    } catch {
      input.removeTap(onBus: 0)
      throw error
    }
  }

  @objc public func pause() -> Double {
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    paused = true
    return writer.sync {
      gate.close()
      peak = 0
      return duration
    }
  }

  @objc public func resume() throws {
    if let error = writer.sync(execute: { writeError }) { throw error }
    try AVAudioSession.sharedInstance().setActive(true)
    try startInput()
    paused = false
    // A pause can drain the last calibration buffer before its main-queue event runs.
    if duration == 0 { onPreparation?(writer.sync { Double(gate.secondsLeft) }) }
  }

  private func enqueue(_ buffer: AVAudioPCMBuffer, converter: AVAudioConverter) {
    let count = buffer.frameLength
    guard count > 0 else { return }
    // The engine may reuse tap storage before the writer runs.
    guard let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: count) else {
      writer.async { self.writeError = CocoaError(.fileWriteUnknown) }
      return
    }
    copy.frameLength = count
    let source = UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList)
    let destination = UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
    for (src, dst) in zip(source, destination) {
      memcpy(dst.mData!, src.mData!, Int(src.mDataByteSize))
    }
    writer.async { self.consume(copy, converter: converter) }
  }

  private func consume(_ input: AVAudioPCMBuffer, converter: AVAudioConverter) {
    guard let file, writeError == nil else { return }
    do {
      let frames = Double(input.frameLength) * sampleRate / input.format.sampleRate
      guard let buffer = AVAudioPCMBuffer(pcmFormat: converter.outputFormat,
                                         frameCapacity: AVAudioFrameCount(ceil(frames))) else {
        throw CocoaError(.fileWriteUnknown)
      }
      var supplied = false
      var error: NSError?
      let status = converter.convert(to: buffer, error: &error) { _, inputStatus in
        if supplied {
          inputStatus.pointee = .noDataNow
          return nil
        }
        supplied = true
        inputStatus.pointee = .haveData
        return input
      }
      if status == .error { throw error ?? CocoaError(.fileWriteUnknown) as NSError }
      guard buffer.frameLength > 0 else { return }
      let samples = buffer.floatChannelData![0]
      let seconds = gate.secondsLeft
      if seconds > 0 {
        let count = Int(buffer.frameLength)
        let skipped = gate.calibrate(samples, count: count)
        let remaining = gate.secondsLeft
        if remaining != seconds {
          DispatchQueue.main.async { [weak self] in
            guard let self, self.active, !self.paused else { return }
            self.onPreparation?(Double(remaining))
          }
        }
        guard skipped < count else { return }
        memmove(samples, samples + skipped, (count - skipped) * MemoryLayout<Float>.size)
        buffer.frameLength = AVAudioFrameCount(count - skipped)
      }
      gate.process(samples, count: Int(buffer.frameLength))
      try file.write(from: buffer)
      peak = max(peak, waveform.append(buffer))
    } catch {
      writeError = error
      DispatchQueue.main.async { [weak self] in self?.engine.stop() }
    }
  }

  @objc(progressAndReturnError:)
  public func progress() throws -> NSDictionary {
    return try writer.sync {
      if let error = writeError { throw error }
      defer { peak = 0 }
      return ["duration": duration, "metering": 20 * log10(max(1e-8, min(peak, 1)))]
    }
  }

  @objc(stopAndReturnError:)
  public func stop() throws -> NSDictionary {
    finish()
    if let error = writeError {
      discard()
      throw error
    }
    guard duration > 0 else {
      discard()
      throw NSError(domain: "RNRecorder", code: 2,
                    userInfo: [NSLocalizedDescriptionKey: "No audio captured"])
    }
    return ["uri": url.absoluteString, "duration": duration]
  }

  @objc(resetAndReturnError:)
  public func reset() throws {
    finish()
    try FileManager.default.removeItem(at: url)
  }

  @objc public func cancel() {
    finish()
    discard()
  }

  private func finish() {
    if let observer {
      NotificationCenter.default.removeObserver(observer)
      self.observer = nil
    }
    engine.stop()
    if active && !paused { engine.inputNode.removeTap(onBus: 0) }
    active = false
    writer.sync {
      if #available(iOS 18.0, *) { file?.close() }
      file = nil
    }
    restoreSession()
  }

  private func discard() {
    do {
      try FileManager.default.removeItem(at: url)
    } catch CocoaError.fileNoSuchFile {
      return
    } catch {
      NSLog("RNRecorder could not discard recording: %@", error.localizedDescription)
    }
  }

  private func restoreSession() {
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
}
