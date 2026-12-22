import React, { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Camera, useFrameOutput, type Frame } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

/**
 * Streams the average red and green of the middle of each camera frame, with the torch on.
 * Written for VisionCamera v5. This is the only file that depends on it, so a version change only touches here.
 * Needs a development build (not Expo Go).
 */
interface Props {
  active: boolean;
  onSample: (frameTime: number, red: number, green: number) => void;
  onError: (message: string) => void;
}

export function PpgCamera({ active, onSample, onError }: Props) {
  const [started, setStarted] = useState(false);

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      try {
        if (!frame.hasPixelBuffer) return;
        const fmt = String(frame.pixelFormat);
        const w = frame.width;
        const h = frame.height;
        const stride = frame.bytesPerRow;
        const bpp = stride >= w * 4 ? 4 : 3; // 4 bytes per pixel for BGRA/RGBA, 3 for packed RGB
        // Channel positions inside one pixel, read from the format name.
        let rOff = 0;
        let gOff = 1;
        if (bpp === 4) {
          if (fmt.includes('bgra')) { rOff = 2; gOff = 1; }
          else if (fmt.includes('rgba')) { rOff = 0; gOff = 1; }
          else if (fmt.includes('argb')) { rOff = 1; gOff = 2; }
          else if (fmt.includes('abgr')) { rOff = 3; gOff = 2; }
          else { scheduleOnRN(onError, `Unsupported camera format: ${fmt}`); return; }
        } else if (fmt.includes('bgr')) {
          rOff = 2;
        }
        const px = new Uint8Array(frame.getPixelBuffer());
        // Average the middle of the frame, every 6th pixel: cheap, and the finger covers the middle.
        let sr = 0;
        let sg = 0;
        let n = 0;
        for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y += 6) {
          const row = y * stride;
          for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x += 6) {
            const o = row + x * bpp;
            sr += px[o + rOff];
            sg += px[o + gOff];
            n++;
          }
        }
        if (n > 0) scheduleOnRN(onSample, frame.timestamp, sr / n, sg / n);
      } finally {
        frame.dispose(); // frames hold native memory; always release them
      }
    },
    [onSample, onError],
  );

  const frameOutput = useFrameOutput({ pixelFormat: 'rgb', dropFramesWhileBusy: true, onFrame });

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device="back"
      isActive={active}
      outputs={[frameOutput]}
      constraints={[{ fps: 30 }]}
      onPreviewStarted={() => setStarted(true)}
      onPreviewStopped={() => setStarted(false)}
      {...(active && started ? { torchMode: 'on' as const } : {})}
      onError={(e) => { if (!e.message.includes('Camera is not active')) onError(e.message); }}
    />
  );
}

