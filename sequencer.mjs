export const stepCount = 16;
const velocities = [0, 100, 125];

export function patternFromSteps(tracks) {
  return tracks.map(steps => Array.from({ length: stepCount }, (_, step) => Number(steps.includes(step))));
}

export function restorePattern(pattern, trackCount) {
  if (!Array.isArray(pattern) || pattern.length !== trackCount ||
      !pattern.every(row => Array.isArray(row) && row.length === stepCount &&
        row.every(hit => hit === false || hit === true || hit === 0 || hit === 1 || hit === 2))) {
    return null;
  }
  return pattern.map(row => row.map(Number));
}

export function swingDelay(step, swing) {
  return step % 2 === 0 ? 0 : swing / 100;
}

export function stepLength(step, swing) {
  return 1 + swingDelay(step + 1, swing) - swingDelay(step, swing);
}

export function hitVelocity(hit) {
  return velocities[hit];
}

// Pads assigned to the same pitch share one MIDI event. Keep the stronger hit.
export function midiHits(pattern, step, pitchForTrack) {
  const hits = new Map();
  pattern.forEach((row, track) => {
    const velocity = hitVelocity(row[step]);
    if (!velocity) return;

    const pitch = pitchForTrack(track);
    if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) return;
    if (!hits.has(pitch) || hits.get(pitch).velocity < velocity) hits.set(pitch, { track, velocity });
  });
  return hits;
}

function variableLength(value) {
  const bytes = [value & 0x7f];
  while (value >= 0x80) {
    value >>>= 7;
    bytes.unshift((value & 0x7f) | 0x80);
  }
  return bytes;
}

export function encodeMidi(pattern, { bpm, swing, pitchForTrack }) {
  const ticksPerQuarter = 480;
  const ticksPerStep = ticksPerQuarter / 4;
  const track = [];
  let lastTick = 0;

  function event(tick, ...bytes) {
    track.push(...variableLength(tick - lastTick), ...bytes);
    lastTick = tick;
  }

  const microsPerQuarter = Math.round(60_000_000 / bpm);
  event(0, 0xff, 0x51, 3, microsPerQuarter >>> 16, (microsPerQuarter >>> 8) & 0xff, microsPerQuarter & 0xff);
  event(0, 0xff, 0x58, 4, 4, 2, 24, 8);
  for (let step = 0; step < stepCount; step++) {
    const hits = midiHits(pattern, step, pitchForTrack);
    const start = Math.round((step + swingDelay(step, swing)) * ticksPerStep);
    const end = start + Math.round(stepLength(step, swing) * ticksPerStep * .5);
    for (const [pitch, { velocity }] of hits) event(start, 0x99, pitch, velocity);
    for (const pitch of hits.keys()) event(end, 0x89, pitch, 0);
  }
  event(stepCount * ticksPerStep, 0xff, 0x2f, 0);

  const length = track.length;
  return Uint8Array.from([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, ticksPerQuarter >>> 8, ticksPerQuarter & 0xff,
    0x4d, 0x54, 0x72, 0x6b, length >>> 24, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff,
    ...track
  ]);
}
