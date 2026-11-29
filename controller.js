import { drumHit, enableDrums, silenceDrums } from './drums.js';
import { encodeMidi, hitVelocity, midiHits, patternFromSteps, restorePattern, stepCount, stepLength, swingDelay } from './sequencer.mjs';

const find = id => document.getElementById(id);
const preset = find('preset');
const offset = find('offset');
const editPad = find('edit-pad');
const padName = find('pad-name');
const padNote = find('pad-note');
const learnButton = find('learn');
const learnMessage = find('learn-message');
const testNote = find('test-note');
const confirmSound = find('confirm-sound');
const connectionStatus = find('status');
const setupMessage = find('setup-message');
const octave = find('octave');
const key = find('key');
const scale = find('scale');
const arp = find('arp');
const xy = find('xy');
const tempo = find('tempo');
const swingControl = find('swing');
const output = find('output');
const playButton = find('play');
const muteButton = find('mute');
const sequenceMessage = find('sequence-message');
const performanceButton = find('performance');
const slotButtons = [...find('pattern-slots').querySelectorAll('button')];
const exportButton = find('export-midi');

const layouts = {
  standard: [['Kick', 36], ['Snare', 38], ['Closed hat', 42], ['Open hat', 46],
    ['Low tom', 45], ['High tom', 50], ['Clap', 39], ['Crash', 49]],
  electronic: [['Deep kick', 35], ['Electric snare', 40], ['Closed hat', 42], ['Pedal hat', 44],
    ['Floor tom', 41], ['Mid tom', 47], ['Clap', 39], ['Ride', 51]],
  percussion: [['Low conga', 64], ['Open conga', 63], ['Muted conga', 62], ['Tambourine', 54],
    ['Low bongo', 61], ['High bongo', 60], ['Cowbell', 56], ['Shaker', 70]]
};

const scales = {
  major: [0, 2, 4, 5, 7, 9, 11, 12],
  minor: [0, 2, 3, 5, 7, 8, 10, 12],
  pentatonic: [0, 2, 4, 7, 9, 12],
  minorPentatonic: [0, 3, 5, 7, 10, 12],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
};
const noteNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const noteName = note => noteNames[note % 12] + (Math.floor(note / 12) - 1);
const validNote = note => Number.isInteger(note) && note >= 0 && note <= 127;
const examples = {
  backbeat: [[0, 8, 10], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [], [], [], [], []],
  'four-on-the-floor': [[0, 4, 8, 12], [4, 12], [], [2, 6, 10, 14], [], [], [4, 12], []],
  breakbeat: [[0, 3, 7, 10], [4, 11, 12], [0, 2, 5, 6, 8, 10, 13, 14, 15], [],
    [14], [15], [], [0]]
};
const storageKey = 'pocket-pulse-controller';
function loadSettings() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}
const settings = loadSettings();
const copyLayout = layout => layout.map(([name, note]) => [name, note]);
let customLayout = Array.isArray(settings.customLayout) && settings.customLayout.length === 8 &&
  settings.customLayout.every(pad => Array.isArray(pad) && typeof pad[0] === 'string' &&
    pad[0].trim() && pad[0].length <= 24 && validNote(pad[1]))
  ? copyLayout(settings.customLayout) : copyLayout(layouts.standard);
preset.value = Object.hasOwn(layouts, settings.preset) || settings.preset === 'custom' ? settings.preset : 'standard';
offset.value = ['-12', '0', '12'].includes(settings.offset) ? settings.offset : '0';
output.value = settings.output === 'midi' ? 'midi' : 'browser';
let bpm = Number.isInteger(settings.bpm) && settings.bpm >= 40 && settings.bpm <= 240 ? settings.bpm : 120;
tempo.value = bpm;

function emptyPattern() {
  return patternFromSteps(layouts.standard.map(() => []));
}
const patterns = slotButtons.map((_, slot) => {
  const saved = restorePattern(settings.patterns?.[slot], layouts.standard.length);
  if (saved) return saved;
  if (slot === 0) return restorePattern(settings.pattern, layouts.standard.length) ?? patternFromSteps(examples.backbeat);
  return emptyPattern();
});
let activeSlot = Number.isInteger(settings.activeSlot) && settings.activeSlot >= 0 && settings.activeSlot < patterns.length
  ? settings.activeSlot : 0;
let queuedSlot = null;
let swing = Number.isInteger(settings.swing) && settings.swing >= 0 && settings.swing <= 50 ? settings.swing : 0;
let soundConfirmed = settings.soundConfirmed === true;
let soundCheckSent = false;

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      customLayout, preset: preset.value, offset: offset.value, patterns, activeSlot, swing,
      soundConfirmed, bpm, output: output.value
    }));
  } catch {
    // The controls work in memory when browser storage is unavailable.
  }
}

function currentLayout() {
  return preset.value === 'custom' ? customLayout : layouts[preset.value];
}
function padPitch(index) {
  return currentLayout()[index][1] + (preset.value === 'custom' ? 0 : Number(offset.value));
}

let socket;
let connection = 'connecting';
let reconnectTimer;
const noteOwners = new Map();
const pulseTimers = new Map();

function send(message) {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

function releaseNote(owner) {
  const note = noteOwners.get(owner);
  if (!noteOwners.delete(owner)) return;
  if (![...noteOwners.values()].includes(note)) send({ type: 'off', note });
}

function pressNote(owner, note, velocity) {
  if (!validNote(note) || connection !== 'connected' || noteOwners.get(owner) === note) return;
  releaseNote(owner);
  if (![...noteOwners.values()].includes(note)) send({ type: 'on', note, velocity });
  noteOwners.set(owner, note);
}

function stopPulse(owner) {
  clearTimeout(pulseTimers.get(owner));
  pulseTimers.delete(owner);
  releaseNote(owner);
}

function pulseNote(owner, note, velocity, length = 70) {
  stopPulse(owner);
  pressNote(owner, note, velocity);
  if (noteOwners.has(owner)) pulseTimers.set(owner, setTimeout(() => stopPulse(owner), length));
}

function renderSetup() {
  const connected = connection === 'connected';
  connectionStatus.classList.toggle('connected', connected);
  connectionStatus.textContent = {
    connected: 'MIDI bridge connected',
    connecting: 'Connecting…',
    missing: 'Pairing link missing',
    retrying: 'Disconnected · retrying'
  }[connection];
  setupMessage.textContent = {
    connected: 'Select an unmuted software instrument in GarageBand, then play a test note.',
    connecting: 'Opening the connection to your Mac.',
    missing: 'Scan the QR code on your Mac or open the complete pairing link.',
    retrying: 'Check your Mac and Wi-Fi. If you restarted Pocket Pulse, scan its new QR code.'
  }[connection];
  testNote.disabled = !connected;
  confirmSound.disabled = !connected || !soundCheckSent;
  learnButton.disabled = !connected;
  find('setup').hidden = connected && soundConfirmed;
  find('open-setup').hidden = !find('setup').hidden;
  updateSequenceControls();
}

function connect() {
  const token = location.hash.slice(1);
  if (!token) {
    connection = 'missing';
    renderSetup();
    return;
  }
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${location.host}/control?token=${encodeURIComponent(token)}`);
  socket.onopen = () => {
    connection = 'connected';
    renderSetup();
  };
  socket.onclose = () => {
    connection = 'retrying';
    soundCheckSent = false;
    allNotesOff();
    renderSetup();
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 2000);
  };
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (!learning) return;
    if (message.type === 'learned' && validNote(message.note)) {
      stopLearn();
      padNote.value = message.note;
      learnMessage.textContent = `Learned ${noteName(message.note)} (MIDI ${message.note}). Save pad to apply it.`;
    } else if (message.type === 'learn-unavailable') {
      stopLearn();
      learnMessage.textContent = 'No MIDI input is available. Connect a MIDI device to your Mac or enter a note manually.';
    }
  };
}

window.addEventListener('hashchange', () => {
  allNotesOff();
  clearTimeout(reconnectTimer);
  if (socket) {
    socket.onopen = socket.onclose = socket.onmessage = null;
    socket.close();
    socket = undefined;
  }
  connection = 'connecting';
  soundCheckSent = false;
  renderSetup();
  connect();
});

testNote.addEventListener('click', () => {
  pulseNote('sound-check', 60, 105, 350);
  soundCheckSent = true;
  confirmSound.disabled = false;
  setupMessage.textContent = 'Sent middle C (MIDI 60). If you hear nothing, check the track and Mac audio output.';
});
confirmSound.addEventListener('click', () => {
  soundConfirmed = true;
  saveSettings();
  renderSetup();
  find('open-setup').focus();
});
find('open-setup').addEventListener('click', () => {
  soundCheckSent = false;
  confirmSound.disabled = true;
  setupMessage.textContent = 'Select an unmuted software instrument in GarageBand, then play a test note.';
  find('setup').hidden = false;
  find('open-setup').hidden = true;
  testNote.focus();
});

const padButtons = [];
const heldPads = new Map();
function releasePad(pointerId) {
  const button = heldPads.get(pointerId);
  if (!heldPads.delete(pointerId)) return;
  releaseNote(pointerId);
  if (![...heldPads.values()].includes(button)) button.classList.remove('active');
}
function releasePads() {
  for (const pointerId of heldPads.keys()) releasePad(pointerId);
  padButtons.forEach((_, index) => stopPulse(`keyboard-${index}`));
}

for (let index = 0; index < 8; index++) {
  editPad.add(new Option('', index));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pad';
  button.append(document.createElement('strong'), document.createElement('small'));
  find('pads').append(button);
  padButtons.push(button);
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || connection !== 'connected' || !validNote(padPitch(index))) return;
    event.preventDefault();
    heldPads.set(event.pointerId, button);
    button.setPointerCapture(event.pointerId);
    button.classList.add('active');
    pressNote(event.pointerId, padPitch(index), 100);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, event => releasePad(event.pointerId));
  }
  button.addEventListener('click', event => {
    if (event.detail === 0) pulseNote(`keyboard-${index}`, padPitch(index), 100);
  });
}

let learning = false;
let learnTimeout;
const learnHint = 'Set a note, or learn it from a MIDI device connected to your Mac.';
function stopLearn(message) {
  if (learning) send({ type: 'cancel-learn' });
  clearTimeout(learnTimeout);
  learning = false;
  learnButton.textContent = 'MIDI learn';
  learnButton.setAttribute('aria-pressed', 'false');
  if (message) learnMessage.textContent = message;
}

function fillEditor() {
  stopLearn(learnHint);
  const index = Number(editPad.value);
  const [name] = currentLayout()[index];
  padName.setCustomValidity('');
  padName.value = name;
  padNote.value = padPitch(index);
}

function renderTrackLabels() {
  currentLayout().forEach(([name], index) => {
    trackLabels[index].textContent = output.value === 'browser' ? layouts.standard[index][0] : name;
    gridButtons[index].forEach((_, step) => renderStep(index, step));
  });
}

function renderLayout() {
  offset.disabled = preset.value === 'custom';
  currentLayout().forEach(([name], index) => {
    const pitch = padPitch(index);
    padButtons[index].children[0].textContent = name;
    padButtons[index].children[1].textContent = validNote(pitch) ? `MIDI ${pitch}` : 'Out of MIDI range';
    editPad.options[index].textContent = `${index + 1}. ${name}`;
  });
  renderTrackLabels();
  fillEditor();
}

find('toggle-editor').addEventListener('click', event => {
  const editor = find('pad-editor');
  editor.hidden = !editor.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!editor.hidden));
  if (editor.hidden) stopLearn(learnHint);
  else editPad.focus();
});
editPad.addEventListener('change', fillEditor);
learnButton.addEventListener('click', () => {
  if (learning) {
    stopLearn(learnHint);
    return;
  }
  if (!send({ type: 'learn' })) return;
  learning = true;
  learnButton.textContent = 'Cancel learn';
  learnButton.setAttribute('aria-pressed', 'true');
  learnMessage.textContent = 'Play a note on a MIDI device connected to the Mac.';
  learnTimeout = setTimeout(() => stopLearn('MIDI Learn timed out. Try again or enter a note manually.'), 15000);
});

find('pad-editor').addEventListener('submit', event => {
  event.preventDefault();
  const name = padName.value.trim();
  if (!name) {
    padName.setCustomValidity('Enter a pad name.');
    padName.reportValidity();
    return;
  }
  const note = padNote.valueAsNumber;
  if (!validNote(note)) return;
  releasePads();
  releaseSequenceNotes();
  customLayout = currentLayout().map(([pad], index) => [pad, padPitch(index)]);
  customLayout[Number(editPad.value)] = [name, note];
  preset.value = 'custom';
  saveSettings();
  renderLayout();
  learnMessage.textContent = `Saved ${name} to the custom layout.`;
});
padName.addEventListener('input', () => padName.setCustomValidity(''));
for (const control of [preset, offset]) {
  control.addEventListener('change', () => {
    releasePads();
    releaseSequenceNotes();
    renderLayout();
    saveSettings();
  });
}

const grid = find('grid');
const trackLabels = [];
const gridButtons = [];
const columns = Array.from({ length: stepCount }, () => []);
grid.append(document.createElement('span'));
columns.forEach((column, step) => {
  const beat = document.createElement('span');
  beat.className = 'beat';
  beat.textContent = step % 4 === 0 ? String(step / 4 + 1) : '·';
  beat.setAttribute('aria-hidden', 'true');
  grid.append(beat);
  column.push(beat);
});

for (let track = 0; track < 8; track++) {
  const label = document.createElement('span');
  label.className = 'track';
  grid.append(label);
  trackLabels.push(label);
  gridButtons.push(columns.map((column, step) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = step % 4 === 0 ? 'step beat-start' : 'step';
    button.addEventListener('click', () => {
      const row = patterns[activeSlot][track];
      row[step] = (row[step] + 1) % 3;
      renderStep(track, step);
      updateExportButton();
      saveSettings();
    });
    grid.append(button);
    column.push(button);
    return button;
  }));
}

let playing = false;
let muted = false;
let playRequest = 0;
let stepIndex = 0;
let highlightedStep = -1;
let clockTimer;
let nextTick = 0;
const sequenceOwners = trackLabels.map((_, index) => `sequence-${index}`);

function markStep(step) {
  columns[highlightedStep]?.forEach(cell => cell.classList.remove('current'));
  columns[step]?.forEach(cell => cell.classList.add('current'));
  highlightedStep = step;
}

function releaseSequenceNotes() {
  sequenceOwners.forEach(stopPulse);
  silenceDrums();
}

function updateSequenceControls() {
  const wantsMidi = output.value === 'midi';
  playButton.disabled = !playing && wantsMidi && connection !== 'connected';
  playButton.textContent = playing ? 'Stop' : 'Play';
  playButton.setAttribute('aria-pressed', String(playing));
  muteButton.textContent = muted ? 'Unmute' : 'Mute';
  muteButton.setAttribute('aria-pressed', String(muted));
  sequenceMessage.textContent = wantsMidi
    ? 'Select a drum kit in GarageBand. The loop uses the current pad layout.'
    : 'Use browser drums to keep a beat while the XY pad plays your GarageBand synth.';
}

function slotName(slot) {
  return slotButtons[slot].textContent;
}

function renderSlots() {
  slotButtons.forEach((button, slot) => {
    button.classList.toggle('queued', slot === queuedSlot);
    button.setAttribute('aria-pressed', String(slot === activeSlot));
  });
  const active = `Pattern ${slotName(activeSlot)}`;
  find('slot-status').textContent = queuedSlot === null ? active : `${active} · ${slotName(queuedSlot)} queued for next bar`;
}

function updateExportButton() {
  exportButton.disabled = !patterns[activeSlot].some(row => row.some(Boolean));
  exportButton.setAttribute('aria-label', `Export pattern ${slotName(activeSlot)} as MIDI`);
}

function renderStep(track, step) {
  const button = gridButtons[track][step];
  const hit = patterns[activeSlot][track][step];
  button.setAttribute('aria-pressed', String(hit > 0));
  button.classList.toggle('accented', hit === 2);
  button.textContent = hit === 2 ? '›' : '';
  button.setAttribute('aria-label', `${trackLabels[track].textContent}, step ${step + 1}, ${['off', 'hit', 'accent'][hit]}`);
}

function renderPattern() {
  gridButtons.forEach((row, track) => row.forEach((_, step) => renderStep(track, step)));
  renderSlots();
  updateExportButton();
  saveSettings();
}

function selectSlot(slot) {
  activeSlot = slot;
  queuedSlot = null;
  renderPattern();
}

slotButtons.forEach((button, slot) => {
  button.addEventListener('click', () => {
    if (!playing) selectSlot(slot);
    else {
      queuedSlot = slot === activeSlot ? null : slot;
      renderSlots();
    }
  });
});

exportButton.addEventListener('click', () => {
  const midi = encodeMidi(patterns[activeSlot], { bpm, swing, pitchForTrack: padPitch });
  const url = URL.createObjectURL(new Blob([midi], { type: 'audio/midi' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `pocket-pulse-${slotName(activeSlot).toLowerCase()}.mid`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
});

find('pattern').addEventListener('change', event => {
  if (!event.target.value) return;
  releaseSequenceNotes();
  patterns[activeSlot] = patternFromSteps(examples[event.target.value]);
  renderPattern();
  event.target.value = '';
});
find('clear').addEventListener('click', () => {
  releaseSequenceNotes();
  patterns[activeSlot] = emptyPattern();
  renderPattern();
});

function stopSequence() {
  playRequest++;
  playing = false;
  queuedSlot = null;
  renderSlots();
  markStep(-1);
  releaseSequenceNotes();
  updateSequenceControls();
  syncClock();
}

playButton.addEventListener('click', async () => {
  if (playing) {
    stopSequence();
    return;
  }

  const request = ++playRequest;
  if (output.value === 'browser') {
    try {
      await enableDrums();
    } catch {
      sequenceMessage.textContent = 'Browser audio couldn’t start. Try GarageBand MIDI output.';
      return;
    }
  }
  if (request !== playRequest || document.hidden) return;

  playing = true;
  updateSequenceControls();
  restartClock();
});
muteButton.addEventListener('click', () => {
  muted = !muted;
  if (muted) releaseSequenceNotes();
  updateSequenceControls();
});
output.addEventListener('change', () => {
  stopSequence();
  renderTrackLabels();
  saveSettings();
});
tempo.addEventListener('change', () => {
  const value = tempo.valueAsNumber;
  if (!Number.isFinite(value)) {
    tempo.value = bpm;
    return;
  }
  bpm = Math.min(240, Math.max(40, Math.round(value)));
  tempo.value = bpm;
  if (clockTimer !== undefined) scheduleTick();
  saveSettings();
});

function renderSwing() {
  swingControl.value = swing;
  find('swing-value').value = `${swing}%`;
}

swingControl.addEventListener('input', () => {
  swing = swingControl.valueAsNumber;
  renderSwing();
  if (clockTimer !== undefined) scheduleTick();
});
swingControl.addEventListener('change', saveSettings);

function arpActive() {
  return arp.value !== 'off' && synthTouches.size > 0;
}
function syncClock() {
  if (playing || arpActive()) {
    if (clockTimer === undefined) restartClock();
  } else if (clockTimer !== undefined) {
    clearTimeout(clockTimer);
    clockTimer = undefined;
  }
}
function restartClock() {
  clearTimeout(clockTimer);
  stepIndex = 0;
  nextTick = performance.now();
  clockTick();
}

function scheduleTick() {
  clearTimeout(clockTimer);
  const due = nextTick + swingDelay(stepIndex, swing) * (15000 / bpm);
  clockTimer = setTimeout(clockTick, Math.max(0, due - performance.now()));
}

function playSequenceStep(step, interval) {
  const pattern = patterns[activeSlot];
  if (output.value === 'browser') {
    pattern.forEach((row, track) => {
      const velocity = hitVelocity(row[step]);
      if (velocity) drumHit(track, velocity);
    });
  } else {
    const length = stepLength(step, swing) * interval * .5;
    for (const [pitch, { track, velocity }] of midiHits(pattern, step, padPitch)) {
      pulseNote(sequenceOwners[track], pitch, velocity, length);
    }
  }
}

function clockTick() {
  const now = performance.now();
  const interval = 15000 / bpm;
  // Skip missed steps after a browser stall instead of replaying them in a burst.
  let missed = Math.max(0, Math.floor((now - nextTick) / interval));
  if (missed && now < nextTick + (missed + swingDelay(stepIndex + missed, swing)) * interval) missed--;
  const crossedBar = stepIndex === 0 || stepIndex + missed >= stepCount;
  stepIndex = (stepIndex + missed) % stepCount;
  nextTick += missed * interval;

  if (playing) {
    if (queuedSlot !== null && crossedBar) selectSlot(queuedSlot);
    markStep(stepIndex);
    if (!muted) playSequenceStep(stepIndex, interval);
  }
  if (stepIndex % 2 === 0 && arpActive()) arpStep();
  stepIndex = (stepIndex + 1) % stepCount;
  nextTick += interval;
  scheduleTick();
}

const synthTouches = new Map();
const directNotes = new Set();
const canvas = find('trails');
const ctx = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lanes = find('lanes');
const synthColors = ['#8cfaff', '#ff86e7', '#cba2ff', '#ffe29a'];
let arpIndex = 0;
let arpNote;
let laneNotes = [];
let trails = [];
let trailFrame;

noteNames.forEach((name, value) => key.add(new Option(name, value)));

function drawTrails(now) {
  trailFrame = undefined;
  if (!ctx) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(xy.clientWidth * ratio);
  const height = Math.round(xy.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.clearRect(0, 0, width, height);
  trails = trails.filter(trail => now - trail.time < 650);
  for (const trail of trails) {
    ctx.globalAlpha = Math.max(0, 1 - (now - trail.time) / 650);
    ctx.strokeStyle = trail.color;
    ctx.shadowColor = trail.color;
    ctx.shadowBlur = 12 * ratio;
    ctx.lineWidth = 3 * ratio;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(trail.from.x * width, trail.from.y * height);
    ctx.lineTo(trail.to.x * width, trail.to.y * height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (trails.length) trailFrame = requestAnimationFrame(drawTrails);
}

function renderPlayingNotes() {
  const notes = arpNote === undefined ? directNotes : new Set([arpNote]);
  laneNotes.forEach((note, index) => {
    lanes.children[index].classList.toggle('sounding', notes.has(note));
  });
  find('note-label').textContent = notes.size
    ? `${arpNote === undefined ? 'Playing' : 'Arpeggiator'} · ${[...notes].map(noteName).join('  ')}`
    : 'Touch a note lane to play.';
}

function renderLanes() {
  const root = Number(octave.value) + Number(key.value);
  laneNotes = scales[scale.value].map(interval => root + interval);
  lanes.classList.toggle('dense', laneNotes.length > 8);
  lanes.replaceChildren(...laneNotes.map(note => {
    const lane = document.createElement('button');
    lane.type = 'button';
    lane.className = note % 12 === root % 12 ? 'lane root' : 'lane';
    lane.textContent = noteName(note);
    lane.addEventListener('click', event => {
      if (event.detail === 0) pulseNote('synth-keyboard', note, 95, 220);
    });
    return lane;
  }));
  renderPlayingNotes();
}

function heldSynthNotes() {
  const held = new Map();
  for (const { note, velocity } of synthTouches.values()) {
    if (!held.has(note)) held.set(note, velocity);
  }
  return held;
}

function arpStep() {
  const held = heldSynthNotes();
  const ordered = [...held.keys()].sort((a, b) => arp.value === 'down' ? b - a : a - b);
  releaseNote('arp');
  arpNote = ordered[arpIndex++ % ordered.length];
  pressNote('arp', arpNote, held.get(arpNote));
  renderPlayingNotes();
}

function updateSynth() {
  const held = heldSynthNotes();
  for (const note of directNotes) {
    if (arp.value === 'off' && held.has(note)) continue;
    directNotes.delete(note);
    releaseNote(`synth-${note}`);
  }

  if (arp.value === 'off') {
    for (const [note, velocity] of held) {
      directNotes.add(note);
      pressNote(`synth-${note}`, note, velocity);
    }
  }
  if (!arpActive() || !held.has(arpNote)) {
    releaseNote('arp');
    arpNote = undefined;
    if (!held.size || arp.value === 'off') arpIndex = 0;
  }
  syncClock();
  renderPlayingNotes();
}

function stopSynth() {
  for (const { marker } of synthTouches.values()) marker.remove();
  synthTouches.clear();
  stopPulse('synth-keyboard');
  updateSynth();
}

function moveSynth(event) {
  const touch = synthTouches.get(event.pointerId);
  if (!touch) return;
  const rect = xy.getBoundingClientRect();
  const x = Math.max(0, Math.min(.999999, (event.clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  const note = laneNotes[Math.floor(x * laneNotes.length)];
  touch.marker.style.left = `${x * 100}%`;
  touch.marker.style.top = `${y * 100}%`;
  if (ctx && !reducedMotion.matches && touch.last) {
    trails.push({ from: touch.last, to: { x, y }, time: performance.now(), color: touch.color });
    if (trails.length > 600) trails.shift();
    if (trailFrame === undefined) trailFrame = requestAnimationFrame(drawTrails);
  }
  touch.last = { x, y };
  if (touch.note === note) return;

  touch.note = note;
  touch.velocity = Math.round(127 - y * 95);
  updateSynth();
}

xy.addEventListener('pointerdown', event => {
  if (event.button !== 0 || connection !== 'connected') return;
  event.preventDefault();
  const color = synthColors[event.pointerId % synthColors.length];
  const marker = document.createElement('span');
  marker.className = 'marker';
  marker.style.boxShadow = `0 0 12px white, 0 0 24px ${color}`;
  xy.append(marker);
  synthTouches.set(event.pointerId, { marker, color });
  xy.setPointerCapture(event.pointerId);
  moveSynth(event);
});
xy.addEventListener('pointermove', moveSynth);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  xy.addEventListener(name, event => {
    const touch = synthTouches.get(event.pointerId);
    if (!touch) return;
    touch.marker.remove();
    synthTouches.delete(event.pointerId);
    updateSynth();
  });
}

for (const control of [octave, key, scale]) {
  control.addEventListener('change', () => {
    stopSynth();
    renderLanes();
  });
}
arp.addEventListener('change', () => {
  releaseNote('arp');
  arpNote = undefined;
  arpIndex = 0;
  updateSynth();
});

function setPerformance(enabled) {
  document.body.classList.toggle('performing', enabled);
  performanceButton.textContent = enabled ? 'Exit performance view' : 'Performance view';
  performanceButton.setAttribute('aria-pressed', String(enabled));
}
performanceButton.addEventListener('click', () => {
  setPerformance(!document.body.classList.contains('performing'));
});
function showInstrument(synth) {
  releasePads();
  stopSynth();
  stopLearn(learnHint);
  if (!synth) setPerformance(false);
  find('drums').hidden = synth;
  find('synth').hidden = !synth;
  find('show-drums').setAttribute('aria-pressed', String(!synth));
  find('show-synth').setAttribute('aria-pressed', String(synth));
}
find('show-drums').addEventListener('click', () => showInstrument(false));
find('show-synth').addEventListener('click', () => showInstrument(true));

function allNotesOff() {
  releasePads();
  stopSynth();
  stopSequence();
  stopLearn(learnHint);
  for (const owner of pulseTimers.keys()) stopPulse(owner);
  noteOwners.clear();
  send({ type: 'panic' });
}
find('panic').addEventListener('click', allNotesOff);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) allNotesOff();
});
window.addEventListener('pagehide', allNotesOff);

renderLayout();
renderLanes();
renderSwing();
renderPattern();
connect();
