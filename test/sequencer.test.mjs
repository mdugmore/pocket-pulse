import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeMidi, patternFromSteps, restorePattern, stepLength } from '../sequencer.mjs';

test('restores legacy patterns and retains saved accent levels', () => {
  const legacy = [[...Array(15).fill(false), true]];
  assert.deepEqual(restorePattern(legacy, 1), [[...Array(15).fill(0), 1]]);
  const accented = [[2, ...Array(15).fill(0)]];
  assert.deepEqual(restorePattern(accented, 1), accented);
  assert.equal(restorePattern([[3, ...Array(15).fill(0)]], 1), null);
});

test('swing redistributes time within each pair of steps', () => {
  assert.equal(stepLength(0, 0), 1);
  assert.equal(stepLength(0, 40), 1.4);
  assert.equal(stepLength(1, 40), .6);
  assert.equal(stepLength(14, 50) + stepLength(15, 50), 2);
});

test('exports one bar with tempo, swung timing and velocity on the selected pad pitches', () => {
  const pattern = patternFromSteps([[0, 1], [1], [2]]);
  pattern[1][1] = 2;
  const file = Buffer.from(encodeMidi(pattern, { bpm: 150, swing: 50, pitchForTrack: i => [40, 40, 46][i] }));
  assert.equal(file.toString('ascii', 0, 4), 'MThd');
  assert.equal(file.readUInt32BE(4), 6);
  assert.equal(file.readUInt16BE(8), 0);
  assert.equal(file.readUInt16BE(10), 1);
  assert.equal(file.readUInt16BE(12), 480);
  assert.equal(file.toString('ascii', 14, 18), 'MTrk');
  assert.equal(file.readUInt32BE(18), file.length - 22);
  assert.deepEqual([...file.subarray(22)], [
    0, 0xff, 0x51, 3, 0x06, 0x1a, 0x80, // 400,000 microseconds per quarter note
    0, 0xff, 0x58, 4, 4, 2, 24, 8,       // 4/4
    0, 0x99, 40, 100,                    // Tick 0
    90, 0x89, 40, 0,
    90, 0x99, 40, 125,                   // Tick 180, stronger hit wins on a shared pitch
    30, 0x89, 40, 0,
    30, 0x99, 46, 100,                   // Tick 240
    90, 0x89, 46, 0,
    0x8c, 0x36, 0xff, 0x2f, 0            // 1590 ticks of silence to the end of the bar
  ]);
});
