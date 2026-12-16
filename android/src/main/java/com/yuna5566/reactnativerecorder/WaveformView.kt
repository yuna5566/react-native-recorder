package com.yuna5566.reactnativerecorder

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Shader
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.os.Build
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.PI
import kotlin.math.sin
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10

internal class WaveformView(context: Context) : View(context) {
  var preset = "classic"
  private val reactive get() = preset == "pulse" || preset == "gradient"
  private var gradient: LinearGradient? = null
  private val overview get() = preset == "compact" || reactive
  private val path = Path()
  var activeColor = 0xff3877e8.toInt()
  var inactiveColor = 0xff9daac0.toInt()
  var playheadColor = 0xffef4444.toInt()
  var barWidth = 3f
  var barGap = 2f
  var animated = false
  var rounded = true
  var edgeFadeWidth = 0f
  var playheadWidth = 2f
  var showTimeline = true
  var scrubbable = false
  var recording = false
  var playing = false
  var positionMs = 0.0
  var durationMs = 0.0
  var onSeek: ((Double) -> Unit)? = null

  private val density = resources.displayMetrics.density
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    strokeCap = Paint.Cap.ROUND
    typeface = Typeface.MONOSPACE
    textAlign = Paint.Align.CENTER
    textSize = 11 * density
  }
  private val step get() = maxOf(1f, barWidth + barGap) * density
  private var levels = FloatArray(0)
  private var playhead = 0.0
  private var downX = 0f
  private var downY = 0f
  private var origin = 0.0
  private var preview: Double? = null
  private var verticalDrag = false

  fun refresh() {
    gradient = null
    if (!scrubbable) preview = null
    playhead = positionMs
    invalidate()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    gradient = null
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val data = WaveformPeaks.current
    if (recording) {
      val end = data?.duration ?: 0.0
      playhead = minOf(end, maxOf(end - 120, playhead + (end - playhead) * 0.25))
    } else if (playing) {
      WaveformPeaks.player?.let { playhead = minOf(durationMs, it.currentPosition.toDouble()) }
    }
    val time = preview ?: playhead
    val center = width / 2f
    val duration = if (recording) data?.duration ?: 0.0 else durationMs
    val progress = if (duration > 0) (time / duration).toFloat().coerceIn(0f, 1f) else 0f
    val cursor = if (overview) width * progress else center
    val x0 = if (overview) 0f else center - (time / 50 * step).toFloat()
    val first = maxOf(0, floor(-x0 / step).toInt())
    val count = when (preset) {
      "compact" -> maxOf(1, (width / step).toInt())
      "pulse", "gradient" -> 6
      else -> ceil(width / step).toInt() + 2
    }
    val timeline = if (showTimeline && height >= 44 * density) 26 * density else 0f
    val mid = (height + timeline) / 2
    val amplitude = maxOf(density, (height - timeline) / 2 - 6 * density)
    if ((recording || durationMs > 0) && data != null) {
      if (levels.size != count) levels = FloatArray(count)
      val pulseIndex = (time / 50).toInt()
      val start = if (reactive) maxOf(0, pulseIndex - 5) else first
      val visible = if (preset == "compact") data.compact(levels) else data.visible(start, levels)
      for (i in 0 until visible) {
        levels[i] = (1 + log10(maxOf(levels[i], 0.001f)) / 3).coerceIn(0f, 1f)
      }
      val fade = minOf(edgeFadeWidth * density, center)
      val motion = animated && preview == null &&
        (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled())
      when (preset) {
        "pulse", "gradient" -> drawReactive(canvas, mid, amplitude, time, pulseIndex - start, visible, motion)
        "ribbon" -> drawRibbon(canvas, x0 + (first + 0.5f) * step, mid, amplitude, visible, motion)
        else -> {
          val slots = if (recording) count else maxOf(1, visible)
          paint.strokeCap = if (rounded) Paint.Cap.ROUND else Paint.Cap.BUTT
          paint.strokeWidth = maxOf(0.5f, barWidth) * density
          for (i in 0 until visible) {
            val x = if (preset == "compact") width * (i + 0.5f) / slots else x0 + (first + i + 0.5f) * step
            val level = levels[i]
            val distance = (center - x) / step
            val scale = when {
              motion && recording -> {
                val remaining = (1f - (distance + 0.5f) / 3f).coerceIn(0f, 1f)
                1f - remaining * remaining
              }
              motion && playing -> {
                val focus = maxOf(0f, 1f - abs(distance) / 4f)
                1f + 0.12f * focus * focus
              }
              else -> 1f
            }
            val half = maxOf(0.5f * density, amplitude * minOf(1f, level * scale))
            paint.color = if (x <= cursor || (overview && recording)) activeColor else inactiveColor
            if (fade > 0) {
              val opacity = (minOf(x, width - x) / fade).coerceIn(0f, 1f)
              paint.alpha = (paint.alpha * opacity).toInt()
            }
            canvas.drawLine(x, mid - half, x, mid + half, paint)
          }
          paint.strokeCap = Paint.Cap.ROUND
        }
      }
    }
    if (timeline > 0) {
      paint.color = inactiveColor
      paint.strokeWidth = density
      val tickStep = if (overview) width / 60f else step
      val stride = maxOf(1, ceil(58 * density / (20 * maxOf(1f, tickStep))).toInt())
      val last = if (overview) 60 else first + count
      for (index in first..last) {
        if (index % 4 != 0) continue
        val x = x0 + index * tickStep
        val major = index % (20 * stride) == 0
        if (major) {
          val seconds = if (overview) (duration * index / 60000).toInt() else index / 20
          val label = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
          canvas.drawText(label, x, 11 * density, paint)
        }
        canvas.drawLine(x, (if (major) 16 else 20) * density, x, 24 * density, paint)
      }
    }
    if (reactive && !recording && duration > 0) {
      paint.strokeWidth = 2 * density
      paint.color = inactiveColor
      canvas.drawLine(0f, height - 3 * density, width.toFloat(), height - 3 * density, paint)
      paint.color = activeColor
      canvas.drawLine(0f, height - 3 * density, cursor, height - 3 * density, paint)
    }
    if (playheadWidth > 0 && (!overview || (!recording && duration > 0))) {
      paint.strokeWidth = playheadWidth * density
      paint.color = playheadColor
      if (reactive) canvas.drawCircle(cursor, height - 3 * density, paint.strokeWidth * 1.5f, paint)
      else canvas.drawLine(cursor, timeline, cursor, height.toFloat(), paint)
    }
    if (recording || playing) postInvalidateOnAnimation()
  }

  private fun drawReactive(canvas: Canvas, mid: Float, amplitude: Float, time: Double, index: Int, count: Int, motion: Boolean) {
    val fraction = (time % 50 / 50).toFloat()
    var level = 0f
    for (i in 0..4) {
      val current = if (index - i in 0 until count) levels[index - i] else 0f
      val previous = if (index - i - 1 in 0 until count) levels[index - i - 1] else 0f
      level += (previous + (current - previous) * fraction) * (5 - i) / 15
    }
    if (preset == "gradient") {
      drawGradient(canvas, mid, amplitude, level, if (motion) time * 0.002 else 0.0)
      return
    }
    val phase = if (motion) time * 0.006 else 0.0
    paint.style = Paint.Style.STROKE
    for (layer in 3 downTo 0) {
      paint.color = activeColor
      paint.alpha = (paint.alpha * (1f - layer * 0.22f)).toInt()
      paint.strokeWidth = density * if (layer == 0) 2.6f else 1.4f
      path.rewind()
      path.moveTo(0f, mid)
      for (i in 1..128) {
        val u = i / 128.0
        val envelope = sin(PI * u)
        val value = envelope * envelope * sin(u * (15 + layer) - phase + layer * 1.2)
        path.lineTo(width * u.toFloat(), mid + (value * level * amplitude * (1 - layer * 0.11)).toFloat())
      }
      canvas.drawPath(path, paint)
    }
    paint.style = Paint.Style.FILL
  }

  private fun drawGradient(canvas: Canvas, mid: Float, amplitude: Float, level: Float, phase: Double) {
    if (width == 0) return
    if (gradient == null) {
      gradient = LinearGradient(0f, 0f, width.toFloat(), 0f,
        intArrayOf(inactiveColor, activeColor, playheadColor), null, Shader.TileMode.CLAMP)
    }
    val bottom = mid + amplitude
    paint.shader = gradient
    for (layer in 0..2) {
      val angle = phase * (1 + layer * 0.21) + layer * 2.1
      path.rewind()
      for (i in 0..128) {
        val u = i / 128.0
        val swell = sin(u * 7 + angle) * 0.32 + sin(u * 11 - angle * 0.8) * 0.16
        val rise = 0.08 + (0.12 + level) * (0.98 - layer * 0.14 + swell)
        val x = width * u.toFloat()
        val y = bottom - amplitude * rise.toFloat()
        if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
      }
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = 1.2f * density
      paint.alpha = 100 + layer * 60
      canvas.drawPath(path, paint)
      path.lineTo(width.toFloat(), bottom)
      path.lineTo(0f, bottom)
      path.close()
      paint.style = Paint.Style.FILL
      paint.alpha = 60 + layer * 50
      canvas.drawPath(path, paint)
    }
    paint.shader = null
    paint.alpha = 255
  }

  private fun drawRibbon(canvas: Canvas, start: Float, mid: Float, amplitude: Float, count: Int, motion: Boolean) {
    if (count == 0) return
    path.rewind()
    path.moveTo(start - step / 2, mid)
    for (side in -1..1 step 2) {
      for (j in 0 until count) {
        val i = if (side < 0) j else count - 1 - j
        val x = start + i * step
        val level = (levels[maxOf(0, i - 1)] + 2 * levels[i] + levels[minOf(count - 1, i + 1)]) / 4
        val growth = if (motion && recording) ((width / 2f - x) / step / 3 + 0.5f).coerceIn(0f, 1f) else 1f
        path.lineTo(x, mid + side * maxOf(density, amplitude * level * growth))
      }
      if (side < 0) path.lineTo(start + (count - 0.5f) * step, mid)
    }
    path.close()
    for (side in 0..1) {
      canvas.save()
      canvas.clipRect(side * width / 2f, 0f, (side + 1) * width / 2f, height.toFloat())
      paint.color = if (side == 0) activeColor else inactiveColor
      canvas.drawPath(path, paint)
      canvas.restore()
    }
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!scrubbable) return false
    val dx = event.x - downX
    val absolute = durationMs * event.x / maxOf(1, width)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        verticalDrag = false
        downX = event.x
        downY = event.y
        origin = playhead
      }
      MotionEvent.ACTION_MOVE -> {
        if (preview == null) {
          val dy = abs(event.y - downY)
          if (dy > slop && dy > abs(dx)) verticalDrag = true
          if (verticalDrag) return false
          if (abs(dx) < slop) return true
          parent?.requestDisallowInterceptTouchEvent(true)
        }
        preview = (if (overview) absolute else origin - dx * 50 / step).coerceIn(0.0, durationMs)
        invalidate()
      }
      MotionEvent.ACTION_UP -> {
        if (verticalDrag) return false
        val target = preview ?: if (overview) absolute else (origin + (event.x - width / 2f) * 50 / step)
        if (preview == null) performClick()
        preview = null
        playhead = target.coerceIn(0.0, durationMs)
        onSeek?.invoke(playhead)
        invalidate()
      }
      MotionEvent.ACTION_CANCEL -> {
        preview = null
        invalidate()
      }
    }
    return true
  }

  override fun performClick(): Boolean {
    super.performClick()
    return true
  }
}
