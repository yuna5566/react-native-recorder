#import "RNRecorder.h"
#import <AVFoundation/AVFoundation.h>
#if __has_include(<RNRecorder/RNRecorder-Swift.h>)
#import <RNRecorder/RNRecorder-Swift.h>
#else
#import "RNRecorder-Swift.h"
#endif

@implementation RNRecorder {
  RNRecorderSession *_session;
  RNRecorderPlayback *_playback;
  BOOL _invalidated;
}

- (void)play:(NSString *)uri position:(double)position
     resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_session || self->_invalidated) {
      reject(@"E_BUSY", @"Recorder unavailable", nil);
      return;
    }
    if (!self->_playback) {
      self->_playback = [RNRecorderPlayback new];
      __weak RNRecorder *weakSelf = self;
      self->_playback.onEnd = ^(BOOL success) {
        [weakSelf emitOnPlaybackEnd:success];
      };
      self->_playback.onInterruption = ^(double elapsed) {
        [weakSelf emitOnInterruption:@(elapsed)];
      };
    }
    NSError *error = nil;
    if (![self->_playback play:uri position:position error:&error]) {
      reject(@"E_PLAY", error.localizedDescription, error);
      return;
    }
    resolve(@(self->_playback.position));
  });
}

- (void)seekTo:(double)position resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self->_playback seekTo:position];
    resolve(@(self->_playback.position));
  });
}

- (void)getPlaybackPosition:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    resolve(@(self->_playback.position));
  });
}

- (void)stopPlayback:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    double position = self->_playback.position;
    [self->_playback stop];
    resolve(@(position));
  });
}

- (void)record:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_session || self->_invalidated) {
      reject(@"E_BUSY", @"Recorder unavailable", nil);
      return;
    }
    self->_session = [RNRecorderSession new];
    __weak RNRecorder *weakSelf = self;
    self->_session.onInterruption = ^(double duration) {
      [weakSelf emitOnInterruption:@(duration)];
    };
    self->_session.onPreparation = ^(double seconds) {
      [weakSelf emitOnPreparation:@(seconds)];
    };
    void (^onPermission)(BOOL) = ^(BOOL granted) {
      dispatch_async(dispatch_get_main_queue(), ^{
        if (self->_invalidated) return;
        if (!granted) {
          self->_session = nil;
          reject(@"E_PERMISSION", @"Microphone access denied", nil);
          return;
        }
        NSError *error = nil;
        if (![self->_session startAndReturnError:&error]) {
          self->_session = nil;
          reject(@"E_START", error.localizedDescription, error);
          return;
        }
        resolve(nil);
      });
    };
    if (@available(iOS 17.0, *)) {
      [AVAudioApplication requestRecordPermissionWithCompletionHandler:onPermission];
    } else {
      [[AVAudioSession sharedInstance] requestRecordPermission:onPermission];
    }
  });
}

- (void)pause:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_session.active || self->_session.paused) {
      reject(@"E_STATE", @"Recorder is not recording", nil);
      return;
    }
    resolve(@([self->_session pause]));
  });
}

- (void)resume:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_session.paused) {
      reject(@"E_STATE", @"Recorder is not paused", nil);
      return;
    }
    NSError *error = nil;
    if (![self->_session resumeAndReturnError:&error]) {
      reject(@"E_RESUME", error.localizedDescription, error);
      return;
    }
    resolve(nil);
  });
}

- (void)reset:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSError *error = nil;
    [RNRecorderSession clearWaveform];
    [self->_session resetAndReturnError:&error];
    self->_session = nil;
    if (error) {
      reject(@"E_RESET", error.localizedDescription, error);
      return;
    }
    resolve(nil);
  });
}

- (void)getProgress:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_session.active) {
      reject(@"E_IDLE", @"No active recording", nil);
      return;
    }
    NSError *error = nil;
    NSDictionary *progress = [self->_session progressAndReturnError:&error];
    if (error) {
      reject(@"E_CAPTURE", error.localizedDescription, error);
      return;
    }
    resolve(progress);
  });
}

- (void)stop:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_session.active) {
      reject(@"E_IDLE", @"No active recording", nil);
      return;
    }
    NSError *error = nil;
    NSDictionary *recording = [self->_session stopAndReturnError:&error];
    if (error) {
      [RNRecorderSession clearWaveform];
      self->_session = nil;
      reject(@"E_STOP", error.localizedDescription, error);
      return;
    }
    self->_session = nil;
    resolve(recording);
  });
}

- (void)invalidate
{
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_invalidated = YES;
    [RNRecorderSession clearWaveform];
    [self->_playback stop];
    [self->_session cancel];
    self->_session = nil;
  });
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
    return std::make_shared<facebook::react::NativeRNRecorderSpecJSI>(params);
}

+ (NSString *)moduleName
{
  return @"RNRecorder";
}

@end
