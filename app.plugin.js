const { IOSConfig, createRunOncePlugin } = require('expo/config-plugins');
const { name, version } = require('./package.json');

const withMicrophone = IOSConfig.Permissions.createPermissionsPlugin({
  NSMicrophoneUsageDescription: 'Allow $(PRODUCT_NAME) to record audio.',
});

function withRecorder(
  config,
  { microphonePermission, speechRecognitionPermission } = {}
) {
  if (speechRecognitionPermission) {
    config = IOSConfig.Permissions.createPermissionsPlugin({
      NSSpeechRecognitionUsageDescription: speechRecognitionPermission,
    })(config, {
      NSSpeechRecognitionUsageDescription: speechRecognitionPermission,
    });
  }
  return withMicrophone(config, {
    NSMicrophoneUsageDescription: microphonePermission,
  });
}

module.exports = createRunOncePlugin(withRecorder, name, version);
