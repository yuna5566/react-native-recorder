# Permissions

[Documentation](../README.md#documentation) · [Example app](../example/)

`record()` requests microphone access. You don't need a separate permission library. Rebuild after changing native configuration.

## Expo

Add the plugin to the `plugins` array in `app.json`. Omit `speechRecognitionPermission` if you only record audio. Use a development build because Expo Go doesn't include the native module.

```json
{
  "expo": {
    "plugins": [
      [
        "@yuna5566/react-native-recorder",
        {
          "microphonePermission": "Record voice notes when you tap Record.",
          "speechRecognitionPermission": "Show a live transcript of your voice note."
        }
      ]
    ]
  }
}
```

## Bare React Native

### iOS

Add these entries inside the main `<dict>` in `Info.plist`. Include the second pair only for [transcription](transcription.md).

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Record voice notes when you tap Record.</string>
<key>NSSpeechRecognitionUsageDescription</key>
<string>Show a live transcript of your voice note.</string>
```

Run `cd ios && pod install` before rebuilding.

### Android

The library manifest declares `RECORD_AUDIO` and the speech recognition service query. No additional manifest entries are needed.

If the user denies microphone access, [handle the permission error](troubleshooting.md).
