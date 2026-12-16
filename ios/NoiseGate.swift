import Accelerate

struct NoiseGate {
  private var gain: Float = 0.25
  private var hold = 0
  private var threshold: Float = 0.008
  private var levels: [Float] = []
  private var frames = 0
  private var energy: Float = 0

  var secondsLeft: Int { (88200 - frames + 44099) / 44100 }

  // Median of 100 consecutive 20 ms windows, independent of tap buffer size.
  mutating func calibrate(_ samples: UnsafePointer<Float>, count: Int) -> Int {
    let skipped = min(count, 88200 - frames)
    for i in 0..<skipped {
      energy += samples[i] * samples[i]
      frames += 1
      if frames % 882 == 0 {
        levels.append(sqrt(energy / 882))
        energy = 0
      }
    }
    if frames == 88200 {
      threshold = min(0.04, max(0.004, levels.sorted()[50] * 1.5))
    }
    return skipped
  }

  mutating func close() {
    gain = 0.25
    hold = 0
  }

  mutating func process(_ samples: UnsafeMutablePointer<Float>, count: Int) {
    // At 44.1 kHz, inspect up to 10 ms before applying gain to the next 5 ms.
    var offset = 0
    while offset < count {
      let window = min(441, count - offset)
      var rms: Float = 0
      vDSP_rmsqv(samples + offset, 1, &rms, vDSP_Length(window))
      // Limit the transition width in quiet rooms so soft syllables reach full gain.
      let width = min(0.006, threshold * 0.5)
      let openness = min(1, max(0, (rms - threshold) / width))
      let target = 0.25 + 0.75 * openness
      if openness == 1 { hold = 9702 } // 220 ms at 44.1 kHz

      let end = min(offset + 220, count)
      for i in offset..<end {
        if target > gain {
          gain = min(target, gain + 0.75 / 88)
        } else if hold == 0 {
          gain = max(target, gain - 0.75 / 8820)
        }
        hold = max(0, hold - 1)
        samples[i] *= gain
      }
      offset = end
    }
  }
}
