package com.yuna5566.reactnativerecorder

import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sqrt

internal class BackgroundNoiseReducer(sampleRate: Int) {
  private val window = sampleRate / 100
  private val cutoffs = listOf(95, 350, 1400, 4500).map {
    (1 - exp(-2 * PI * it / sampleRate)).toFloat()
  }.toFloatArray()
  private val bands = Array(cutoffs.size) { FloatArray(window) }
  private val lowPass = FloatArray(bands.size)
  private val noiseFloor = FloatArray(bands.size)
  private val gain = FloatArray(bands.size) { 1f }
  private val attack = (1 - exp(-1 / (0.002 * sampleRate))).toFloat()
  private val release = (1 - exp(-1 / (0.06 * sampleRate))).toFloat()

  fun process(samples: ShortArray, count: Int) {
    for (start in 0 until count step window) {
      val length = minOf(window, count - start)
      for (i in 0 until length) {
        val sample = samples[start + i].toFloat()
        var upper = sample
        for (b in bands.lastIndex downTo 0) {
          lowPass[b] += cutoffs[b] * (sample - lowPass[b])
          bands[b][i] = upper - lowPass[b]
          upper = lowPass[b]
        }
      }

      val fraction = length.toFloat() / window
      for (b in bands.indices) {
        val band = bands[b]
        var energy = 0f
        for (i in 0 until length) energy += band[i] * band[i]
        val rms = sqrt(energy / length)
        // Learn more slowly in the speech bands so a soft opening word stays audible.
        val speechBand = b == 1 || b == 2
        val rise = if (speechBand) 0.003f else 0.011f
        val previous = noiseFloor[b]
        val noise = when {
          previous == 0f -> minOf(rms, if (speechBand) 5f else 24f)
          rms < previous -> previous + (rms - previous) * 0.2f * fraction
          else -> minOf(rms, previous + (previous + 1f) * rise * fraction)
        }
        noiseFloor[b] = noise
        val ratio = rms / maxOf(noise, 1f)
        val minimum = if (speechBand) 0.22f else 0.14f
        val target = minimum + (1f - minimum) * (ratio - 1.35f).coerceIn(0f, 1f)
        val speed = if (target > gain[b]) attack else release
        var level = gain[b]
        for (i in 0 until length) {
          level += (target - level) * speed
          band[i] *= level
        }
        gain[b] = level
      }

      for (i in 0 until length) {
        var output = 0f
        for (band in bands) output += band[i]
        samples[start + i] = output.roundToInt().coerceIn(-32768, 32767).toShort()
      }
    }
  }
}
