import UIKit
import AVFoundation

@objc(RNRecorderWaveformView)
public final class WaveformView: UIView {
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
      preview = min(durationMs, max(0, origin - gesture.translation(in: self).x * 50 / step))
    case .ended:
      if let preview { commit(preview) }
    default:
      preview = nil
    }
    setNeedsDisplay()
  }

  @objc private func jump(_ gesture: UITapGestureRecognizer) {
    let offset = gesture.location(in: self).x - bounds.midX
    commit(min(durationMs, max(0, playhead + offset * 50 / step)))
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
    let x0 = bounds.midX - time / 50 * step
    let first = max(0, Int(floor(-x0 / step)))
    let count = Int(ceil(bounds.width / step)) + 2
    let timeline: CGFloat = showTimeline && bounds.height >= 44 ? 26 : 0
    let mid = (bounds.height + timeline) / 2
    let amplitude = max(1, (bounds.height - timeline) / 2 - 6)
    if recording || durationMs > 0, let peaks = WaveformPeaks.current {
      let fade = min(edgeFadeWidth, bounds.midX)
      let motion = animated && preview == nil && !UIAccessibility.isReduceMotionEnabled
      context.setLineCap(rounded ? .round : .butt)
      context.setLineWidth(max(0.5, barWidth))
      for (offset, level) in peaks.visible(from: first, count: count).enumerated() {
        let x = x0 + (CGFloat(first + offset) + 0.5) * step
        let normalized = min(1, max(0, 1 + log10(max(CGFloat(level), 0.001)) / 3))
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
        context.setStrokeColor((x <= bounds.midX ? activeColor : inactiveColor).cgColor)
        context.move(to: CGPoint(x: x, y: mid - half))
        context.addLine(to: CGPoint(x: x, y: mid + half))
        context.strokePath()
      }
      context.setAlpha(1)
      context.setLineCap(.round)
    }
    if timeline > 0 {
      let attributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium),
        .foregroundColor: inactiveColor
      ]
      let strideSeconds = max(1, Int(ceil(58 / (20 * step))))
      context.setLineWidth(1)
      context.setStrokeColor(inactiveColor.cgColor)
      for index in first...first + count where index % 4 == 0 {
        let x = x0 + CGFloat(index) * step
        let major = index % (20 * strideSeconds) == 0
        if major {
          let seconds = index / 20
          let label = String(format: "%d:%02d", seconds / 60, seconds % 60) as NSString
          label.draw(at: CGPoint(x: x - label.size(withAttributes: attributes).width / 2, y: 0),
                     withAttributes: attributes)
        }
        context.move(to: CGPoint(x: x, y: major ? 16 : 20))
        context.addLine(to: CGPoint(x: x, y: 24))
        context.strokePath()
      }
    }
    guard playheadWidth > 0 else { return }
    context.setStrokeColor(playheadColor.cgColor)
    context.setLineWidth(playheadWidth)
    context.move(to: CGPoint(x: bounds.midX, y: timeline))
    context.addLine(to: CGPoint(x: bounds.midX, y: bounds.height))
    context.strokePath()
  }
}
