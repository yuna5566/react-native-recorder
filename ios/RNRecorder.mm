#import "RNRecorder.h"
#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>
#if __has_include(<RNRecorder/RNRecorder-Swift.h>)
#import <RNRecorder/RNRecorder-Swift.h>
#else
#import "RNRecorder-Swift.h"
#endif

@implementation RNRecorder {
  RNRecorderSession *_session;
  RNRecorderPlayback *_playback;
  BOOL _invalidated;
  NSURL *_currentClip;
  double _speechID;
  NSArray<NSString *> *_speechHints;
  SFSpeechRecognizer *_recognizer;
  SFSpeechAudioBufferRecognitionRequest *_request;
  SFSpeechRecognitionTask *_task;
  BOOL _finishingSpeech;
}

- (void)cancelSpeech
{
  _speechID = 0;
  _speechHints = nil;
  _request = nil;
  [_task cancel];
  _task = nil;
  _recognizer = nil;
  _finishingSpeech = NO;
}

- (void)startTranscription:(double)sessionID hints:(NSArray *)hints resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    [self cancelSpeech];
    NSString *purpose = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"NSSpeechRecognitionUsageDescription"];
    if (![purpose isKindOfClass:NSString.class] ||
        ![purpose stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
      reject(@"E_SPEECH", @"Add NSSpeechRecognitionUsageDescription to Info.plist.", nil);
      return;
    }
    self->_speechID = sessionID;
    self->_speechHints = [hints copy];
    [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus status) {
      dispatch_async(dispatch_get_main_queue(), ^{
        if (self->_speechID != sessionID || self->_invalidated) {
          resolve(nil);
          return;
        }
        if (status != SFSpeechRecognizerAuthorizationStatusAuthorized) {
          [self cancelSpeech];
          reject(@"E_SPEECH", @"Speech recognition permission denied.", nil);
          return;
        }
        NSLocale *locale = [NSLocale localeWithLocaleIdentifier:@"en-US"];
        self->_recognizer = [[SFSpeechRecognizer alloc] initWithLocale:locale];
        if (!self->_recognizer.supportsOnDeviceRecognition || !self->_recognizer.available) {
          [self cancelSpeech];
          reject(@"E_SPEECH", @"On-device English recognition is unavailable.", nil);
          return;
        }
        resolve(nil);
      });
    }];
  });
}

- (void)speechEvent:(NSString *)kind text:(NSString *)text
{
  [self emitOnSpeech:@{@"id": @(_speechID), @"kind": kind, @"text": text}];
}

- (void)appendSpeech:(AVAudioPCMBuffer *)buffer
{
  if (!_request) {
    _request = [SFSpeechAudioBufferRecognitionRequest new];
    _request.requiresOnDeviceRecognition = YES;
    _request.shouldReportPartialResults = YES;
    _request.contextualStrings = _speechHints;
    if (@available(iOS 16.0, *)) _request.addsPunctuation = YES;
    __weak RNRecorder *weakSelf = self;
    __weak SFSpeechAudioBufferRecognitionRequest *request = _request;
    _task = [_recognizer recognitionTaskWithRequest:_request
        resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
      RNRecorder *owner = weakSelf;
      if (!owner || !request || owner->_request != request) return;
      if (result) {
        [owner speechEvent:result.isFinal ? @"final" : @"partial"
                      text:result.bestTranscription.formattedString];
      }
      if (error || result.isFinal) {
        owner->_request = nil;
        owner->_task = nil;
        if (error || owner->_finishingSpeech) {
          [owner speechEvent:error ? @"error" : @"end" text:error.localizedDescription ?: @""];
          [owner cancelSpeech];
        }
      }
    }];
  }
  [_request appendAudioPCMBuffer:buffer];
}

- (void)attachSpeech
{
  if (!_recognizer) {
    _session.onAudio = nil;
    return;
  }
  double sessionID = _speechID;
  __weak RNRecorder *weakSelf = self;
  _session.onAudio = ^(AVAudioPCMBuffer *buffer) {
    dispatch_async(dispatch_get_main_queue(), ^{
      RNRecorder *owner = weakSelf;
      if (owner && owner->_speechID == sessionID && !owner->_finishingSpeech) {
        [owner appendSpeech:buffer];
      }
    });
  };
}

- (void)stopTranscription:(BOOL)cancel
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (cancel || !self->_request) {
      if (!cancel && self->_speechID) [self speechEvent:@"end" text:@""];
      [self cancelSpeech];
    } else if (!self->_finishingSpeech) {
      self->_finishingSpeech = YES;
      [self->_request endAudio];
    }
  });
}

- (void)play:(NSString *)uri position:(double)position
     resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_session || self->_invalidated) {
      reject(@"E_BUSY", @"Recorder unavailable", nil);
      return;
    }
    if (!self->_currentClip || ![self->_currentClip.absoluteString isEqualToString:uri]) {
      reject(@"E_STATE", @"No matching recording", nil);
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
    NSString *purpose = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"NSMicrophoneUsageDescription"];
    if (![purpose isKindOfClass:NSString.class] ||
        ![purpose stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
      reject(@"E_PERMISSION", @"Add NSMicrophoneUsageDescription to Info.plist.", nil);
      return;
    }
    self->_session = [RNRecorderSession new];
    [self attachSpeech];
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
        self->_currentClip = nil;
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
    [self attachSpeech];
    if (![self->_session resumeAndReturnError:&error]) {
      reject(@"E_RESUME", error.localizedDescription, error);
      return;
    }
    resolve(nil);
  });
}

- (void)deleteRecording:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_currentClip || self->_session) {
      reject(@"E_STATE", @"No recording available", nil);
      return;
    }
    NSError *error = nil;
    if (![NSFileManager.defaultManager removeItemAtURL:self->_currentClip error:&error] &&
        !([error.domain isEqualToString:NSCocoaErrorDomain] && error.code == NSFileNoSuchFileError)) {
      reject(@"E_DELETE", @"Could not delete recording", nil);
      return;
    }
    self->_currentClip = nil;
    [RNRecorderSession clearWaveform];
    resolve(nil);
  });
}

- (void)reset:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSError *error = nil;
    self->_currentClip = nil;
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
    self->_currentClip = [NSURL URLWithString:recording[@"uri"]];
    resolve(recording);
  });
}

- (void)invalidate
{
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_invalidated = YES;
    [self cancelSpeech];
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
