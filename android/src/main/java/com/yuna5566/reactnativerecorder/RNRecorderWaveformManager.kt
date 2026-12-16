package com.yuna5566.reactnativerecorder

import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.RNRecorderWaveformManagerDelegate
import com.facebook.react.viewmanagers.RNRecorderWaveformManagerInterface

internal class RNRecorderWaveformManager : SimpleViewManager<WaveformView>(),
  RNRecorderWaveformManagerInterface<WaveformView> {

  private val delegate = RNRecorderWaveformManagerDelegate<WaveformView, RNRecorderWaveformManager>(this)

  override fun getName() = "RNRecorderWaveform"
  override fun getDelegate(): ViewManagerDelegate<WaveformView> = delegate

  override fun createViewInstance(context: ThemedReactContext) = WaveformView(context)

  @Suppress("DEPRECATION")
  override fun addEventEmitters(reactContext: ThemedReactContext, view: WaveformView) {
    view.onSeek = { position ->
      UIManagerHelper.getEventDispatcherForReactTag(reactContext, view.id)
        ?.dispatchEvent(SeekEvent(UIManagerHelper.getSurfaceId(reactContext), view.id, position))
    }
  }

  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
    super.getExportedCustomDirectEventTypeConstants().orEmpty() +
      ("topSeek" to mapOf("registrationName" to "onSeek"))

  @ReactProp(name = "preset")
  override fun setPreset(view: WaveformView, value: String?) { view.preset = value ?: "classic" }

  @ReactProp(name = "activeColor", customType = "Color")
  override fun setActiveColor(view: WaveformView, value: Int?) { view.activeColor = value ?: 0xff3877e8.toInt() }

  @ReactProp(name = "inactiveColor", customType = "Color")
  override fun setInactiveColor(view: WaveformView, value: Int?) { view.inactiveColor = value ?: 0xff9daac0.toInt() }

  @ReactProp(name = "playheadColor", customType = "Color")
  override fun setPlayheadColor(view: WaveformView, value: Int?) { view.playheadColor = value ?: 0xffef4444.toInt() }

  @ReactProp(name = "barWidth")
  override fun setBarWidth(view: WaveformView, value: Float) { view.barWidth = value }

  @ReactProp(name = "barGap")
  override fun setBarGap(view: WaveformView, value: Float) { view.barGap = value }

  @ReactProp(name = "animated")
  override fun setAnimated(view: WaveformView, value: Boolean) { view.animated = value }

  @ReactProp(name = "rounded")
  override fun setRounded(view: WaveformView, value: Boolean) { view.rounded = value }

  @ReactProp(name = "edgeFadeWidth")
  override fun setEdgeFadeWidth(view: WaveformView, value: Float) { view.edgeFadeWidth = value }

  @ReactProp(name = "playheadWidth")
  override fun setPlayheadWidth(view: WaveformView, value: Float) { view.playheadWidth = value }

  @ReactProp(name = "showTimeline")
  override fun setShowTimeline(view: WaveformView, value: Boolean) { view.showTimeline = value }

  @ReactProp(name = "scrubbable")
  override fun setScrubbable(view: WaveformView, value: Boolean) { view.scrubbable = value }

  @ReactProp(name = "recording")
  override fun setRecording(view: WaveformView, value: Boolean) { view.recording = value }

  @ReactProp(name = "playing")
  override fun setPlaying(view: WaveformView, value: Boolean) { view.playing = value }

  @ReactProp(name = "positionMs")
  override fun setPositionMs(view: WaveformView, value: Double) { view.positionMs = value }

  @ReactProp(name = "durationMs")
  override fun setDurationMs(view: WaveformView, value: Double) { view.durationMs = value }

  override fun onAfterUpdateTransaction(view: WaveformView) {
    super.onAfterUpdateTransaction(view)
    view.refresh()
  }
}

private class SeekEvent(surfaceId: Int, id: Int, private val position: Double) :
  Event<SeekEvent>(surfaceId, id) {
  override fun getEventName() = "topSeek"
  override fun getEventData() = Arguments.createMap().apply { putDouble("position", position) }
}
