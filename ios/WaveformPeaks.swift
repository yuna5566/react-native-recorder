import Accelerate
import AVFoundation

final class WaveformPeaks {
  static var current: WaveformPeaks?
  static weak var player: AVAudioPlayer?
  private let lock = NSLock()
  private var levels: [Float] = []
  private var overview: [Float] = []
  private var overviewSize = 0
  private var frames = 0
  private let framesPerBar = 2205

  var duration: Double {
    lock.lock()
    defer { lock.unlock() }
    return Double(frames) * 50 / Double(framesPerBar)
  }

  func append(_ buffer: AVAudioPCMBuffer) -> Float {
    lock.lock()
    defer { lock.unlock() }
    let samples = buffer.floatChannelData![0]
    var offset = 0
    var peak: Float = 0
    while offset < buffer.frameLength {
      let used = frames % framesPerBar
      if used == 0 { levels.append(0) }
      let count = min(framesPerBar - used, Int(buffer.frameLength) - offset)
      var level: Float = 0
      vDSP_maxmgv(samples + offset, 1, &level, vDSP_Length(count))
      levels[levels.count - 1] = max(levels[levels.count - 1], level)
      peak = max(peak, level)
      offset += count
      frames += count
    }
    return peak
  }

  func compact(columns: Int) -> [Float] {
    lock.lock()
    defer { lock.unlock() }
    let count = min(columns, levels.count)
    guard count > 0, let last = levels.last else { return [] }
    if overviewSize != levels.count || overview.count != count {
      overviewSize = levels.count
      overview = (0..<count).map { i in
        let start = i * levels.count / count
        let end = (i + 1) * levels.count / count
        return levels[start..<end].max() ?? 0
      }
    }
    if last > overview[count - 1] { overview[count - 1] = last }
    return overview
  }

  func visible(from first: Int, count: Int) -> [Float] {
    lock.lock()
    defer { lock.unlock() }
    guard first < levels.count else { return [] }
    return Array(levels[first..<min(first + count, levels.count)])
  }
}
