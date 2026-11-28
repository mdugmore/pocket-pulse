let context;
let noiseBuffer;
const voices = new Set();

export async function enableDrums() {
  if (!context) {
    context = new AudioContext();
    noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * .5), context.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  await context.resume();
}

function envelope(level, duration) {
  const now = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, now);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  gain.connect(context.destination);
  return gain;
}

function play(source, output, duration) {
  source.connect(output);
  voices.add(source);
  source.onended = () => {
    source.disconnect();
    output.disconnect();
    voices.delete(source);
  };
  source.start();
  source.stop(context.currentTime + duration);
}

function tone(start, end, level, duration) {
  const oscillator = context.createOscillator();
  oscillator.frequency.setValueAtTime(start, context.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(end, context.currentTime + duration);
  play(oscillator, envelope(level, duration), duration);
}

function noise(frequency, level, duration) {
  const sample = context.createBufferSource();
  sample.buffer = noiseBuffer;
  const filter = context.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = frequency;
  filter.connect(envelope(level, duration));
  play(sample, filter, duration);
}

const hits = [
  () => tone(150, 43, .45, .24),
  () => { noise(1000, .26, .16); tone(195, 115, .13, .09); },
  () => noise(6800, .18, .065),
  () => noise(5500, .19, .26),
  () => tone(155, 72, .24, .24),
  () => tone(245, 130, .22, .2),
  () => noise(2100, .25, .18),
  () => noise(3800, .2, .47)
];

export function drumHit(track) {
  if (context?.state === 'running') hits[track]();
}

export function silenceDrums() {
  for (const source of voices) source.stop();
}
