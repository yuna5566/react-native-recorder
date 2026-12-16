#import <AVFoundation/AVFoundation.h>
#import <React/RCTViewComponentView.h>
#import <React/RCTConversions.h>
#import <react/renderer/components/RNRecorderSpec/ComponentDescriptors.h>
#import <react/renderer/components/RNRecorderSpec/EventEmitters.h>
#import <react/renderer/components/RNRecorderSpec/Props.h>
#import <react/renderer/components/RNRecorderSpec/RCTComponentViewHelpers.h>
#if __has_include(<RNRecorder/RNRecorder-Swift.h>)
#import <RNRecorder/RNRecorder-Swift.h>
#else
#import "RNRecorder-Swift.h"
#endif

using namespace facebook::react;

@interface RNRecorderWaveformComponentView : RCTViewComponentView <RCTRNRecorderWaveformViewProtocol>
@end

@implementation RNRecorderWaveformComponentView {
  RNRecorderWaveformView *_waveform;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<RNRecorderWaveformComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = RNRecorderWaveformShadowNode::defaultSharedProps();
    _waveform = [[RNRecorderWaveformView alloc] initWithFrame:self.bounds];
    __weak RNRecorderWaveformComponentView *weakSelf = self;
    _waveform.onSeek = ^(double position) {
      RNRecorderWaveformComponentView *view = weakSelf;
      if (view && view->_eventEmitter) {
        static_cast<const RNRecorderWaveformEventEmitter &>(*view->_eventEmitter)
            .onSeek({.position = position});
      }
    };
    self.contentView = _waveform;
  }
  return self;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &values = static_cast<const RNRecorderWaveformProps &>(*props);
  _waveform.preset = [NSString stringWithUTF8String:values.preset.c_str()];
  _waveform.activeColor = RCTUIColorFromSharedColor(values.activeColor) ?: UIColor.systemBlueColor;
  _waveform.inactiveColor = RCTUIColorFromSharedColor(values.inactiveColor) ?: UIColor.systemGrayColor;
  _waveform.playheadColor = RCTUIColorFromSharedColor(values.playheadColor) ?: UIColor.systemRedColor;
  _waveform.barWidth = values.barWidth;
  _waveform.barGap = values.barGap;
  _waveform.animated = values.animated;
  _waveform.rounded = values.rounded;
  _waveform.edgeFadeWidth = values.edgeFadeWidth;
  _waveform.playheadWidth = values.playheadWidth;
  _waveform.showTimeline = values.showTimeline;
  _waveform.scrubbable = values.scrubbable;
  _waveform.recording = values.recording;
  _waveform.playing = values.playing;
  _waveform.durationMs = values.durationMs;
  _waveform.positionMs = values.positionMs;
  [_waveform refresh];
  [super updateProps:props oldProps:oldProps];
}

- (void)prepareForRecycle
{
  _waveform.scrubbable = NO;
  _waveform.playing = NO;
  _waveform.recording = NO;
  _waveform.durationMs = 0;
  _waveform.positionMs = 0;
  [_waveform refresh];
  [super prepareForRecycle];
}

@end
