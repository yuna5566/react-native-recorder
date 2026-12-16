import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import type { WaveformPreset } from '@yuna5566/react-native-recorder';

const peaks = [
  2, 4, 6, 4, 8, 16, 23, 13, 18, 8, 4, 3, 8, 5, 11, 21, 14, 30, 24, 39, 25, 32,
  17, 12, 7, 14, 8, 4, 2, 4, 3, 8, 15, 8, 19, 28, 17, 35, 24, 13, 21, 10, 5, 3,
  6, 4, 11, 17, 9, 8, 4, 2, 3, 2,
];

const outline = peaks.map((h, i) => [i * 6 + 3, h]);
const ribbon = [
  ...outline.map(([x, h]) => `${x},${45 - h!}`),
  ...outline.reverse().map(([x, h]) => `${x},${45 + h!}`),
].join(' ');

export function WaveformPreview({
  preset,
  color,
  gradient,
}: {
  preset: WaveformPreset;
  color: string;
  gradient: string[];
}) {
  const focus = preset === 'focus';
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 324 90"
      preserveAspectRatio="none"
      accessible={false}
    >
      {preset === 'gradient' ? (
        <>
          <Defs>
            <LinearGradient id="light" x1="0%" y1="0%" x2="100%" y2="0%">
              {gradient.map((stop, i) => (
                <Stop key={stop} offset={i / 2} stopColor={stop} />
              ))}
            </LinearGradient>
          </Defs>
          <Path
            d="M0 66 Q58 9 140 48 T324 39 V90 H0Z"
            fill="url(#light)"
            opacity={0.32}
          />
          <Path
            d="M0 70 C80 96 100 -34 206 32 S265 60 324 47 V90 H0Z"
            fill="url(#light)"
            opacity={0.54}
          />
          <Path
            d="M0 58 C94 16 110 108 206 58 S289 39 324 55 V90 H0Z"
            fill="url(#light)"
            opacity={0.85}
          />
        </>
      ) : preset === 'pulse' ? (
        <>
          <Path
            d="M0 45 C78 45 84 5 134 45 S220 45 324 45"
            stroke={color}
            strokeWidth={3}
            opacity={0.45}
            fill="none"
          />
          <Path
            d="M0 45 C80 45 95 100 151 40 S208 45 324 45"
            stroke={color}
            strokeWidth={4}
            fill="none"
          />
          <Path
            d="M0 45 C83 45 121 22 175 55 S238 45 324 45"
            stroke={color}
            strokeWidth={2}
            opacity={0.65}
            fill="none"
          />
        </>
      ) : preset === 'ribbon' ? (
        <Path d={`M${ribbon}Z`} fill={color} />
      ) : (
        <Path
          d={peaks
            .map((h, i) => {
              const half = preset === 'compact' ? h * 0.55 : h;
              return `M${i * 6 + 3} ${45 - half}v${2 * half}`;
            })
            .join(' ')}
          stroke={color}
          strokeWidth={focus ? 4 : preset === 'compact' ? 4.5 : 2.5}
          strokeLinecap={preset === 'classic' ? 'butt' : 'round'}
        />
      )}
    </Svg>
  );
}
