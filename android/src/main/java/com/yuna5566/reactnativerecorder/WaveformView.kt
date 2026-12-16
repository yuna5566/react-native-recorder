package com.yuna5566.reactnativerecorder

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10

internal class WaveformView(context: Context) : View(context) {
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
    if (!scrubbable) preview = null
    playhead = positionMs
    invalidate()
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
    val x0 = center - (time / 50 * step).toFloat()
    val first = maxOf(0, floor(-x0 / step).toInt())
    val count = ceil(width / step).toInt() + 2
    val timeline = if (showTimeline && height >= 44 * density) 26 * density else 0f
    val mid = (height + timeline) / 2
    val amplitude = maxOf(density, (height - timeline) / 2 - 6 * density)
    if ((recording || durationMs > 0) && data != null) {
      if (levels.size != count) levels = FloatArray(count)
      val visible = data.visible(first, levels)
      val fade = minOf(edgeFadeWidth * density, center)
      val motion = animated && preview == null &&
        (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled())
      paint.strokeCap = if (rounded) Paint.Cap.ROUND else Paint.Cap.BUTT
      paint.strokeWidth = maxOf(0.5f, barWidth) * density
      for (i in 0 until visible) {
        val x = x0 + (first + i + 0.5f) * step
        val level = (1 + log10(maxOf(levels[i], 0.001f)) / 3).coerceIn(0f, 1f)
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
        paint.color = if (x <= center) activeColor else inactiveColor
        if (fade > 0) {
          val opacity = (minOf(x, width - x) / fade).coerceIn(0f, 1f)
          paint.alpha = (paint.alpha * opacity).toInt()
        }
        canvas.drawLine(x, mid - half, x, mid + half, paint)
      }
      paint.strokeCap = Paint.Cap.ROUND
    }
    if (timeline > 0) {
      paint.color = inactiveColor
      paint.strokeWidth = density
      val stride = maxOf(1, ceil(58 * density / (20 * step)).toInt())
      for (index in first..first + count) {
        if (index % 4 != 0) continue
        val x = x0 + index * step
        val major = index % (20 * stride) == 0
        if (major) {
          val seconds = index / 20
          val label = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
          canvas.drawText(label, x, 11 * density, paint)
        }
        canvas.drawLine(x, (if (major) 16 else 20) * density, x, 24 * density, paint)
      }
    }
    if (playheadWidth > 0) {
      paint.strokeWidth = playheadWidth * density
      paint.color = playheadColor
      canvas.drawLine(center, timeline, center, height.toFloat(), paint)
    }
    if (recording || playing) postInvalidateOnAnimation()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!scrubbable) return false
    val dx = event.x - downX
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
        preview = (origin - dx * 50 / step).coerceIn(0.0, durationMs)
        invalidate()
      }
      MotionEvent.ACTION_UP -> {
        if (verticalDrag) return false
        val target = preview ?: (origin + (event.x - width / 2f) * 50 / step)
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
