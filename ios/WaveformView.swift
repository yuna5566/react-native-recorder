import UIKit
import AVFoundation

@objc(RNRecorderWaveformView)
public final class WaveformView: UIView {
  @objc public var preset = "classic"
  private var reactive: Bool { preset == "pulse" || preset == "gradient" }
  private var gradient: CGGradient?
  private var overview: Bool { preset == "compact" || reactive }
  @objc public var activeColor: UIColor = .systemBlue
  @objc public var inactiveColor: UIColor = .systemGray
  @objc public var playheadColor: UIColor = .systemRed
  @objc public var barWidth: CGFloat = 3
  @objc public var barGap: CGFloat = 2
  @objc public var animated = false
  @objc public var rounded = true
  @objc public var edgeFadeWidth: CGFloat = 0
  @objc public var playheadWidth: CGFloat = 2
  @objc public var showTimeline = true
  @objc public var recording = false
  @objc public var playing = false
  @objc public var positionMs: Double = 0
  @objc public var durationMs: Double = 0
  @objc public var onSeek: ((Double) -> Void)?
  @objc public var scrubbable = false {
    didSet {
      pan.isEnabled = scrubbable
      tap.isEnabled = scrubbable
      if !scrubbable { preview = nil }
    }
  }

  private let pan = UIPanGestureRecognizer()
  private let tap = UITapGestureRecognizer()
  private var displayLink: CADisplayLink?
  private var preview: Double?
  private var origin: Double = 0
  private var playhead: Double = 0
  private var step: CGFloat { max(1, barWidth + barGap) }

  public override init(frame: CGRect) {
    super.init(frame: frame)
    isOpaque = false
    contentMode = .redraw
    pan.addTarget(self, action: #selector(drag(_:)))
    tap.addTarget(self, action: #selector(jump(_:)))
    addGestureRecognizer(pan)
    addGestureRecognizer(tap)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    refresh()
  }

  @objc public func refresh() {
    gradient = nil
    if window != nil && (recording || playing) {
      if displayLink == nil {
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.add(to: .main, forMode: .common)
        displayLink = link
      }
    } else {
      displayLink?.invalidate()
      displayLink = nil
    }
    playhead = positionMs
    tick()
  }

  @objc private func tick() {
    if recording {
      let end = WaveformPeaks.current?.duration ?? 0
      playhead = min(end, max(end - 120, playhead + (end - playhead) * 0.25))
    } else if playing, let player = WaveformPeaks.player {
      playhead = min(durationMs, player.currentTime * 1000)
    }
    setNeedsDisplay()
  }

  public override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === pan else { return true }
    let velocity = pan.velocity(in: self)
    return abs(velocity.x) > abs(velocity.y)
  }

  @objc private func drag(_ gesture: UIPanGestureRecognizer) {
    switch gesture.state {
    case .began:
      origin = playhead
      preview = origin
    case .changed:
      let target = overview ? durationMs * gesture.location(in: self).x / max(1, bounds.width)
                            : origin - gesture.translation(in: self).x * 50 / step
      preview = min(durationMs, max(0, target))
    case .ended:
      if let preview { commit(preview) }
    default:
      preview = nil
    }
    setNeedsDisplay()
  }

  @objc private func jump(_ gesture: UITapGestureRecognizer) {
    let x = gesture.location(in: self).x
    let target = overview ? durationMs * x / max(1, bounds.width) : playhead + (x - bounds.midX) * 50 / step
    commit(min(durationMs, max(0, target)))
  }

  private func commit(_ ms: Double) {
    preview = nil
    playhead = ms
    setNeedsDisplay()
    onSeek?(ms)
  }

  public override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext(), bounds.height > 0 else { return }
    let time = preview ?? playhead
    let duration = recording ? (WaveformPeaks.current?.duration ?? 0) : durationMs
    let progress = duration > 0 ? min(1, max(0, time / duration)) : 0
    let cursor = overview ? bounds.width * progress : bounds.midX
    let x0 = overview ? 0 : bounds.midX - time / 50 * step
    let first = max(0, Int(floor(-x0 / step)))
    let count = Int(ceil(bounds.width / step)) + 2
    let timeline: CGFloat = showTimeline && bounds.height >= 44 ? 26 : 0
    let mid = (bounds.height + timeline) / 2
    let amplitude = max(1, (bounds.height - timeline) / 2 - 6)
    if recording || durationMs > 0, let peaks = WaveformPeaks.current {
      let fade = min(edgeFadeWidth, bounds.midX)
      let motion = animated && preview == nil && !UIAccessibility.isReduceMotionEnabled
      let columns = max(1, Int(bounds.width / step))
      let pulseIndex = Int(time / 50)
      let start = reactive ? max(0, pulseIndex - 5) : first
      let samples = preset == "compact" ? peaks.compact(columns: columns)
                                        : peaks.visible(from: start, count: reactive ? 6 : count)
      let levels = samples.map { min(1, max(0, 1 + log10(max(CGFloat($0), 0.001)) / 3)) }
      switch preset {
      case "pulse", "gradient":
        drawReactive(context, levels, mid, amplitude, time, pulseIndex - start, motion)
      case "ribbon":
        drawRibbon(context, levels, x0 + (CGFloat(first) + 0.5) * step, mid, amplitude, motion)
      default:
        let slots = recording ? columns : max(1, levels.count)
        context.setLineCap(rounded ? .round : .butt)
        context.setLineWidth(max(0.5, barWidth))
        for (offset, normalized) in levels.enumerated() {
          let x = preset == "compact" ? bounds.width * (CGFloat(offset) + 0.5) / CGFloat(slots)
                                      : x0 + (CGFloat(first + offset) + 0.5) * step
          let distance = (bounds.midX - x) / step
          var scale: CGFloat = 1
          if motion && recording {
            let remaining = min(1, max(0, 1 - (distance + 0.5) / 3))
            scale = 1 - remaining * remaining
          } else if motion && playing {
            let focus = max(0, 1 - abs(distance) / 4)
            scale = 1 + 0.12 * focus * focus
          }
          let half = max(0.5, amplitude * min(1, normalized * scale))
          if fade > 0 {
            context.setAlpha(min(1, max(0, min(x, bounds.width - x) / fade)))
          }
          context.setStrokeColor((x <= cursor || (overview && recording) ? activeColor : inactiveColor).cgColor)
          context.move(to: CGPoint(x: x, y: mid - half))
          context.addLine(to: CGPoint(x: x, y: mid + half))
          context.strokePath()
        }
        context.setAlpha(1)
        context.setLineCap(.round)
      }
    }
    if timeline > 0 {
      let attributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium),
        .foregroundColor: inactiveColor
      ]
      let tickStep = overview ? bounds.width / 60 : step
      let strideSeconds = max(1, Int(ceil(58 / (20 * max(1, tickStep)))))
      context.setLineWidth(1)
      context.setStrokeColor(inactiveColor.cgColor)
      let last = overview ? 60 : first + count
      for index in first...last where index % 4 == 0 {
        let x = x0 + CGFloat(index) * tickStep
        let major = index % (20 * strideSeconds) == 0
        if major {
          let seconds = overview ? Int(duration * Double(index) / 60000) : index / 20
          let label = String(format: "%d:%02d", seconds / 60, seconds % 60) as NSString
          label.draw(at: CGPoint(x: x - label.size(withAttributes: attributes).width / 2, y: 0),
                     withAttributes: attributes)
        }
        context.move(to: CGPoint(x: x, y: major ? 16 : 20))
        context.addLine(to: CGPoint(x: x, y: 24))
        context.strokePath()
      }
    }
    if overview && (recording || duration <= 0) { return }
    if reactive {
      let y = bounds.height - 3
      context.setFillColor(inactiveColor.cgColor)
      context.fill(CGRect(x: 0, y: y - 1, width: bounds.width, height: 2))
      context.setFillColor(activeColor.cgColor)
      context.fill(CGRect(x: 0, y: y - 1, width: cursor, height: 2))
      let radius = playheadWidth * 1.5
      context.setFillColor(playheadColor.cgColor)
      context.fillEllipse(in: CGRect(x: cursor - radius, y: y - radius, width: radius * 2, height: radius * 2))
      return
    }
    guard playheadWidth > 0 else { return }
    context.setStrokeColor(playheadColor.cgColor)
    context.setLineWidth(playheadWidth)
    context.move(to: CGPoint(x: cursor, y: timeline))
    context.addLine(to: CGPoint(x: cursor, y: bounds.height))
    context.strokePath()
  }

  private func drawReactive(_ context: CGContext, _ levels: [CGFloat], _ mid: CGFloat,
                         _ amplitude: CGFloat, _ time: Double, _ index: Int, _ motion: Bool) {
    let fraction = CGFloat(time.truncatingRemainder(dividingBy: 50) / 50)
    var level: CGFloat = 0
    for i in 0..<5 {
      let current = levels.indices.contains(index - i) ? levels[index - i] : 0
      let previous = levels.indices.contains(index - i - 1) ? levels[index - i - 1] : 0
      level += (previous + (current - previous) * fraction) * CGFloat(5 - i) / 15
    }
    if preset == "gradient" {
      drawGradient(context, mid, amplitude, level, motion ? CGFloat(time * 0.002) : 0)
      return
    }
    let phase = motion ? CGFloat(time * 0.006) : 0
    context.setStrokeColor(activeColor.cgColor)
    context.setLineCap(.round)
    for layer in (0...3).reversed() {
      let n = CGFloat(layer)
      context.setAlpha(1 - n * 0.22)
      context.setLineWidth(layer == 0 ? 2.6 : 1.4)
      context.move(to: CGPoint(x: 0, y: mid))
      for i in 1...128 {
        let u = CGFloat(i) / 128
        let envelope = sin(CGFloat.pi * u)
        let value = envelope * envelope * sin(u * (15 + n) - phase + n * 1.2)
        let y = mid + value * level * amplitude * (1 - n * 0.11)
        context.addLine(to: CGPoint(x: bounds.width * u, y: y))
      }
      context.strokePath()
    }
    context.setAlpha(1)
  }

  private func drawGradient(_ context: CGContext, _ mid: CGFloat, _ amplitude: CGFloat,
                            _ level: CGFloat, _ phase: CGFloat) {
    if gradient == nil {
      let colors = [inactiveColor.cgColor, activeColor.cgColor, playheadColor.cgColor]
      gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: nil)
    }
    guard let gradient, bounds.width > 0 else { return }
    let bottom = mid + amplitude
    let end = CGPoint(x: bounds.width, y: 0)
    for layer in 0...2 {
      let n = CGFloat(layer)
      let angle = phase * (1 + n * 0.21) + n * 2.1
      let path = CGMutablePath()
      for i in 0...128 {
        let u = CGFloat(i) / 128
        let swell = sin(u * 7 + angle) * 0.32 + sin(u * 11 - angle * 0.8) * 0.16
        let rise = 0.08 + (0.12 + level) * (0.98 - n * 0.14 + swell)
        let point = CGPoint(x: bounds.width * u, y: bottom - amplitude * rise)
        if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
      }
      context.saveGState()
      context.addPath(path)
      context.setLineWidth(1.2)
      context.replacePathWithStrokedPath()
      context.clip()
      context.setAlpha((100 + n * 60) / 255)
      context.drawLinearGradient(gradient, start: .zero, end: end, options: [])
      context.restoreGState()
      path.addLine(to: CGPoint(x: bounds.width, y: bottom))
      path.addLine(to: CGPoint(x: 0, y: bottom))
      path.closeSubpath()
      context.saveGState()
      context.addPath(path)
      context.clip()
      context.setAlpha((60 + n * 50) / 255)
      context.drawLinearGradient(gradient, start: .zero, end: end, options: [])
      context.restoreGState()
    }
  }

  private func drawRibbon(_ context: CGContext, _ levels: [CGFloat], _ start: CGFloat,
                          _ mid: CGFloat, _ amplitude: CGFloat, _ motion: Bool) {
    guard !levels.isEmpty else { return }
    let path = CGMutablePath()
    path.move(to: CGPoint(x: start - step / 2, y: mid))
    for side in [-1, 1] {
      for j in levels.indices {
        let i = side < 0 ? j : levels.count - 1 - j
        let x = start + CGFloat(i) * step
        let left = levels[max(0, i - 1)]
        let right = levels[min(levels.count - 1, i + 1)]
        let level = (left + 2 * levels[i] + right) / 4
        let growth = motion && recording ? min(1, max(0, (bounds.midX - x) / step / 3 + 0.5)) : 1
        let y = mid + CGFloat(side) * max(1, amplitude * level * growth)
        path.addLine(to: CGPoint(x: x, y: y))
      }
      if side < 0 {
        path.addLine(to: CGPoint(x: start + (CGFloat(levels.count) - 0.5) * step, y: mid))
      }
    }
    path.closeSubpath()
    for side in 0...1 {
      context.saveGState()
      context.clip(to: CGRect(x: CGFloat(side) * bounds.midX, y: 0, width: bounds.midX, height: bounds.height))
      context.setFillColor((side == 0 ? activeColor : inactiveColor).cgColor)
      context.addPath(path)
      context.fillPath()
      context.restoreGState()
    }
  }
}
