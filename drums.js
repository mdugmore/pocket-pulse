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
  strength => tone(150, 43, .45 * strength, .24),
  strength => { noise(1000, .26 * strength, .16); tone(195, 115, .13 * strength, .09); },
  strength => noise(6800, .18 * strength, .065),
  strength => noise(5500, .19 * strength, .26),
  strength => tone(155, 72, .24 * strength, .24),
  strength => tone(245, 130, .22 * strength, .2),
  strength => noise(2100, .25 * strength, .18),
  strength => noise(3800, .2 * strength, .47)
];

export function drumHit(track, velocity) {
  if (context?.state === 'running') hits[track](velocity / 100);
}

export function silenceDrums() {
  for (const source of voices) source.stop();
}
