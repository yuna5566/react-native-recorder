package com.yuna5566.reactnativerecorder

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager

class RNRecorderPackage : BaseReactPackage() {
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(RNRecorderWaveformManager())

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    return if (name == RNRecorderModule.NAME) {
      RNRecorderModule(reactContext)
    } else {
      null
    }
  }

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(
      RNRecorderModule.NAME to ReactModuleInfo(
        name = RNRecorderModule.NAME,
        className = RNRecorderModule.NAME,
        canOverrideExistingModule = false,
        needsEagerInit = false,
        isCxxModule = false,
        isTurboModule = true
      )
    )
  }
}
