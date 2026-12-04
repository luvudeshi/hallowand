// Plays one ghost wail: a breathy "oooh" that rises and falls. The shape comes from wail.ts.

import type { WailShape } from './wail';

/** Play `shape` into `out`, starting at audio time `at`. Throws only if Web Audio does. */
export function playWail(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, shape: WailShape, at: number): void {
  const end = at + shape.seconds;
  const top = at + shape.seconds * shape.riseShare;
  const stop = end + 0.1;

  // One envelope for the whole wail: swell in, hold to the top of the glide, fade away.
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(shape.peak * 0.7, at + 0.09);
  env.gain.linearRampToValueAtTime(shape.peak, top);
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  env.connect(out);

  // Two formants of an "oo" vowel, in parallel. The second is quieter.
  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.value = shape.formants[0];
  f1.Q.value = 4;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.value = shape.formants[1];
  f2.Q.value = 6;
  const f2Gain = ctx.createGain();
  f2Gain.gain.value = 0.45;
  f1.connect(env);
  f2.connect(f2Gain);
  f2Gain.connect(env);

  // A slow vibrato, shared by every voice.
  const vibrato = ctx.createOscillator();
  vibrato.frequency.value = shape.vibratoHz;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(shape.vibratoCents * 0.3, at);
  depth.gain.linearRampToValueAtTime(shape.vibratoCents, top);
  vibrato.connect(depth);
  vibrato.start(at);
  vibrato.stop(stop);

  const voiceGain = 1.6 / shape.detune.length;
  for (const cents of shape.detune) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = cents;
    depth.connect(osc.detune);
    osc.frequency.setValueAtTime(shape.baseHz, at);
    osc.frequency.exponentialRampToValueAtTime(shape.baseHz * shape.peakRatio, top);
    osc.frequency.exponentialRampToValueAtTime(shape.baseHz * shape.endRatio, end);
    const g = ctx.createGain();
    g.gain.value = voiceGain;
    osc.connect(g);
    g.connect(f1);
    g.connect(f2);
    osc.start(at);
    osc.stop(stop);
  }

  // Breath: noise through a soft band, following the glide a little.
  const breath = ctx.createBufferSource();
  breath.buffer = noise;
  breath.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.9;
  band.frequency.setValueAtTime(shape.formants[1], at);
  band.frequency.exponentialRampToValueAtTime(shape.formants[1] * 1.4, top);
  band.frequency.exponentialRampToValueAtTime(shape.formants[1] * 0.8, end);
  const breathGain = ctx.createGain();
  breathGain.gain.value = shape.breath;
  breath.connect(band);
  band.connect(breathGain);
  breathGain.connect(env);
  breath.start(at, Math.random() * 0.5);
  breath.stop(stop);
}
