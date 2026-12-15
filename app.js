"use strict";

const STEPS = 16;
const ROWS = [
  { day: "MON", name: "Lead", symbol: "♫", kind: "synth" },
  { day: "TUE", name: "Harmony", symbol: "♪", kind: "synth" },
  { day: "WED", name: "Pulse", symbol: "♬", kind: "synth" },
  { day: "THU", name: "Bassline", symbol: "♩", kind: "synth" },
  { day: "FRI", name: "Hi-hat", symbol: "H", kind: "hat" },
  { day: "SAT", name: "Snare", symbol: "S", kind: "snare" },
  { day: "SUN", name: "Kick", symbol: "K", kind: "kick" }
];
const PRESETS = {
  copilot: {
    name: "Copilot Day", bpm: 112,
    rows: ["40024004 20024002".replaceAll(" ", ""), "00030002 00040002".replaceAll(" ", ""), "02000200 03000200".replaceAll(" ", ""), "40004000 40004000".replaceAll(" ", ""), "20202020 20202020".replaceAll(" ", ""), "00004000 00004000".replaceAll(" ", ""), "40004000 40004000".replaceAll(" ", "")]
  },
  midnight: {
    name: "Midnight Deploy", bpm: 92,
    rows: ["40000020 04000030".replaceAll(" ", ""), "00030000 00020000".replaceAll(" ", ""), "00200004 00200003".replaceAll(" ", ""), "40000000 30000000".replaceAll(" ", ""), "10101010 10101010".replaceAll(" ", ""), "00004000 00004000".replaceAll(" ", ""), "40000000 00004000".replaceAll(" ", "")]
  },
  merge: {
    name: "Merge Conflict", bpm: 140,
    rows: ["40003004 20004002".replaceAll(" ", ""), "00200003 00400002".replaceAll(" ", ""), "04000200 03000400".replaceAll(" ", ""), "40004000 30004000".replaceAll(" ", ""), "20202020 20202020".replaceAll(" ", ""), "00004000 00004000".replaceAll(" ", ""), "40004000 40004000".replaceAll(" ", "")]
  }
};
const MELODY_SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];
const MELODY_MOTIF = [0, 0, 1, 0, 2, 1, 0, 1, 3, 1, 2, 0, 1, 0, 2, 1];

const sequencer = document.querySelector("#sequencer");
const playButton = document.querySelector("#play-button");
const playLabel = document.querySelector("#play-label");
const tempo = document.querySelector("#tempo");
const tempoValue = document.querySelector("#tempo-value");
const statusMessage = document.querySelector("#status-message");
const stepIndicator = document.querySelector("#step-indicator");
const audioState = document.querySelector("#audio-state");
const visualizer = document.querySelector("#visualizer");
let pattern = createEmptyPattern();
let activePreset = "copilot";
let isPlaying = false;
let currentStep = 0;
let paintingPointer = null;
let paintLevel = 0;
let audio = null;
let schedulerTimer = null;
let animationFrame = null;
let nextNoteTime = 0;
let scheduledStep = 0;
let visualAnchorTime = 0;
let visualAnchorStep = 0;

function createEmptyPattern() {
  return ROWS.map(() => Array(STEPS).fill(0));
}

function setStatus(message) {
  statusMessage.textContent = message;
}

function createVisualizer() {
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < 36; index += 1) {
    const bar = document.createElement("span");
    bar.className = "visualizer-bar";
    fragment.append(bar);
  }
  visualizer.append(fragment);
}

function renderGrid() {
  const fragment = document.createDocumentFragment();
  const corner = document.createElement("span");
  corner.setAttribute("aria-hidden", "true");
  fragment.append(corner);

  for (let step = 0; step < STEPS; step += 1) {
    const label = document.createElement("span");
    label.className = `step-number${step % 4 === 0 ? " is-beat" : ""}`;
    label.textContent = String(step + 1).padStart(2, "0");
    label.dataset.step = String(step);
    fragment.append(label);
  }

  ROWS.forEach((row, rowIndex) => {
    const label = document.createElement("div");
    label.className = "row-label";
    label.innerHTML = `<span class="row-symbol" aria-hidden="true">${row.symbol}</span><span>${row.day}<small>${row.name}</small></span>`;
    fragment.append(label);

    for (let step = 0; step < STEPS; step += 1) {
      const cell = document.createElement("button");
      cell.className = "cell";
      cell.type = "button";
      cell.dataset.row = String(rowIndex);
      cell.dataset.step = String(step);
      cell.dataset.level = String(pattern[rowIndex][step]);
      cell.setAttribute("aria-label", `${row.day} ${row.name}, step ${step + 1}, intensity ${pattern[rowIndex][step]}`);
      cell.setAttribute("aria-pressed", String(pattern[rowIndex][step] > 0));
      fragment.append(cell);
    }
  });
  sequencer.replaceChildren(fragment);
  updatePlayhead(currentStep, false);
}

function updateCell(row, step, level) {
  pattern[row][step] = level;
  const cell = sequencer.querySelector(`.cell[data-row="${row}"][data-step="${step}"]`);
  if (!cell) return;
  cell.dataset.level = String(level);
  cell.setAttribute("aria-label", `${ROWS[row].day} ${ROWS[row].name}, step ${step + 1}, intensity ${level}`);
  cell.setAttribute("aria-pressed", String(level > 0));
  activePreset = null;
  updatePresetSelection();
  updateHash();
}

function updatePresetSelection() {
  document.querySelectorAll(".preset-button").forEach((button) => {
    const selected = button.dataset.preset === activePreset;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function setPattern(nextPattern, presetName) {
  pattern = nextPattern.map((row) => row.slice());
  activePreset = presetName || null;
  renderGrid();
  updatePresetSelection();
  updateHash();
}

function updatePlayhead(step, pulse) {
  currentStep = step;
  sequencer.querySelectorAll(".step-number, .cell").forEach((element) => {
    const active = Number(element.dataset.step) === step;
    element.classList.toggle("is-playhead", active);
    if (element.classList.contains("cell")) {
      if (pulse && active && Number(element.dataset.level) > 0) {
        element.classList.remove("is-playing");
        void element.offsetWidth;
        element.classList.add("is-playing");
      } else {
        element.classList.remove("is-playing");
      }
    }
  });
  stepIndicator.textContent = isPlaying ? String(step + 1).padStart(2, "0") : "—";
}

function encodePattern() {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, bpm: Number(tempo.value), p: pattern }));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function updateHash() {
  const nextHash = `#p=${encodePattern()}`;
  if (window.location.hash !== nextHash) history.replaceState(null, "", nextHash);
}

function importHash() {
  const match = window.location.hash.match(/^#p=([A-Za-z0-9_-]+)$/);
  if (!match) return false;
  try {
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data.v !== 1 || !Array.isArray(data.p) || data.p.length !== ROWS.length ||
        !data.p.every((row) => Array.isArray(row) && row.length === STEPS &&
          row.every((level) => Number.isInteger(level) && level >= 0 && level <= 4))) {
      throw new Error("The shared pattern has an invalid shape.");
    }
    if (Number.isInteger(data.bpm) && data.bpm >= 80 && data.bpm <= 160) {
      tempo.value = String(data.bpm);
      updateTempoLabel();
    }
    setPattern(data.p, null);
    setStatus("Shared beat loaded. Press play when you're ready.");
    return true;
  } catch (error) {
    setStatus(`Couldn't load that share link: ${error.message}`);
    return false;
  }
}

function updateTempoLabel() {
  tempoValue.innerHTML = `${tempo.value} <small>BPM</small>`;
}

function loadPreset(name) {
  const preset = PRESETS[name];
  if (!preset) return;
  tempo.value = String(preset.bpm);
  updateTempoLabel();
  setPattern(preset.rows.map((row) => Array.from(row, Number)), name);
  setStatus(`${preset.name} loaded. Tweak the grid or press play.`);
  if (isPlaying) resetSchedulerAtCurrentStep();
}

function initializeAudio() {
  if (audio) return audio;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Web Audio isn't supported by this browser.");
  const context = new AudioContextClass();
  const analyser = context.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.8;
  const master = context.createGain();
  master.gain.value = 0.72;
  master.connect(analyser);
  analyser.connect(context.destination);

  const delay = context.createDelay(0.35);
  delay.delayTime.value = 0.19;
  const feedback = context.createGain();
  feedback.gain.value = 0.16;
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(master);

  const noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noiseData.length; index += 1) noiseData[index] = Math.random() * 2 - 1;
  audio = { context, analyser, master, delay, noiseBuffer };
  return audio;
}

function playMelody(row, step, velocity, time) {
  const { context, master, delay } = audio;
  const baseIndex = [0, 2, 4, 1][row];
  const scaleIndex = (baseIndex + MELODY_MOTIF[step]) % MELODY_SCALE.length;
  const frequency = MELODY_SCALE[scaleIndex] * (row === 3 ? 0.5 : 1);
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  oscillator.type = ["triangle", "sine", "triangle", "sawtooth"][row];
  oscillator.frequency.setValueAtTime(frequency, time);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(row === 3 ? 520 : 1450, time);
  filter.Q.value = 0.65;
  envelope.gain.setValueAtTime(0.0001, time);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, velocity * (row === 3 ? 0.22 : 0.12)), time + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + (row === 3 ? 0.24 : 0.19));
  oscillator.connect(filter);
  filter.connect(envelope);
  envelope.connect(master);
  envelope.connect(delay);
  oscillator.start(time);
  oscillator.stop(time + 0.27);
}

function playNoiseDrum(kind, velocity, time) {
  const { context, master, noiseBuffer } = audio;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = noiseBuffer;
  filter.type = kind === "hat" ? "highpass" : "bandpass";
  filter.frequency.value = kind === "hat" ? 7500 : 1850;
  filter.Q.value = kind === "hat" ? 0.7 : 0.8;
  const duration = kind === "hat" ? 0.055 : 0.17;
  envelope.gain.setValueAtTime(Math.max(0.0001, velocity * (kind === "hat" ? 0.08 : 0.2)), time);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(master);
  source.start(time);
  source.stop(time + duration);
}

function playKick(velocity, time) {
  const { context, master } = audio;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(145, time);
  oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.13);
  envelope.gain.setValueAtTime(Math.max(0.0001, velocity * 0.5), time);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
  oscillator.connect(envelope);
  envelope.connect(master);
  oscillator.start(time);
  oscillator.stop(time + 0.23);
}

function triggerStep(step, time) {
  for (let row = 0; row < ROWS.length; row += 1) {
    const level = pattern[row][step];
    if (!level) continue;
    const velocity = 0.2 + level * 0.2;
    if (row < 4) playMelody(row, step, velocity, time);
    else if (row === 4) playNoiseDrum("hat", velocity, time);
    else if (row === 5) playNoiseDrum("snare", velocity, time);
    else playKick(velocity, time);
  }
}

function stepDuration() {
  return 60 / Number(tempo.value) / 4;
}

function scheduler() {
  const lookahead = 0.12;
  while (nextNoteTime < audio.context.currentTime + lookahead) {
    triggerStep(scheduledStep, nextNoteTime);
    visualAnchorTime = nextNoteTime;
    visualAnchorStep = scheduledStep;
    scheduledStep = (scheduledStep + 1) % STEPS;
    nextNoteTime += stepDuration();
  }
}

function animate() {
  if (!audio) return;
  const { context, analyser } = audio;
  if (isPlaying) {
    const elapsed = Math.max(0, context.currentTime - visualAnchorTime);
    const step = (visualAnchorStep + Math.floor(elapsed / stepDuration())) % STEPS;
    if (step !== currentStep) updatePlayhead(step, true);
  }
  const levels = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(levels);
  const bars = visualizer.children;
  for (let index = 0; index < bars.length; index += 1) {
    const bin = levels[Math.min(levels.length - 1, Math.floor(index * levels.length / bars.length))] / 255;
    const idle = isPlaying ? 0.08 : 0.025;
    bars[index].style.transform = `scaleY(${Math.max(idle, bin * 1.65)})`;
    bars[index].style.opacity = String(Math.max(0.28, 0.38 + bin * 0.62));
  }
  animationFrame = requestAnimationFrame(animate);
}

function resetSchedulerAtCurrentStep() {
  if (!isPlaying || !audio) return;
  scheduledStep = currentStep;
  nextNoteTime = audio.context.currentTime + 0.04;
  visualAnchorTime = nextNoteTime;
  visualAnchorStep = scheduledStep;
}

async function startPlayback() {
  try {
    initializeAudio();
    await audio.context.resume();
    isPlaying = true;
    scheduledStep = 0;
    currentStep = STEPS - 1;
    nextNoteTime = audio.context.currentTime + 0.05;
    visualAnchorTime = nextNoteTime;
    visualAnchorStep = 0;
    scheduler();
    schedulerTimer = window.setInterval(scheduler, 25);
    playButton.setAttribute("aria-label", "Pause beat");
    playLabel.textContent = "Pause beat";
    playButton.querySelector(".play-icon").textContent = "Ⅱ";
    audioState.textContent = "PLAYING";
    updatePlayhead(0, true);
    setStatus("Your loop is playing. Press Space or Pause beat to stop.");
    if (animationFrame === null) animate();
  } catch (error) {
    setStatus(error.message);
  }
}

function stopPlayback() {
  isPlaying = false;
  if (schedulerTimer !== null) window.clearInterval(schedulerTimer);
  schedulerTimer = null;
  playButton.setAttribute("aria-label", "Play beat");
  playLabel.textContent = "Play beat";
  playButton.querySelector(".play-icon").textContent = "▶";
  audioState.textContent = "READY";
  updatePlayhead(currentStep, false);
  setStatus("Playback paused. Your pattern is saved in this link.");
}

function randomizePattern() {
  const next = createEmptyPattern();
  for (let row = 0; row < 4; row += 1) {
    for (let step = 0; step < STEPS; step += 1) {
      if (Math.random() < 0.27) next[row][step] = Math.ceil(Math.random() * 4);
    }
  }
  for (let step = 0; step < STEPS; step += 1) {
    if (step % 2 === 0 || Math.random() < 0.35) next[4][step] = Math.random() < 0.7 ? 2 : 1;
    if (step % 4 === 2 && Math.random() < 0.8) next[5][step] = 3 + Math.floor(Math.random() * 2);
    if (step % 4 === 0 || Math.random() < 0.18) next[6][step] = 3 + Math.floor(Math.random() * 2);
  }
  setPattern(next, null);
  setStatus("A new beat is in the room. Keep it or roll again.");
}

async function copyShareLink() {
  updateHash();
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    setStatus("Share link copied. Anyone opening it gets this exact beat.");
  } catch {
    const temporary = document.createElement("textarea");
    temporary.value = url;
    temporary.setAttribute("readonly", "");
    temporary.style.position = "fixed";
    temporary.style.opacity = "0";
    document.body.append(temporary);
    temporary.select();
    const copied = document.execCommand("copy");
    temporary.remove();
    setStatus(copied ? "Share link copied. Anyone opening it gets this exact beat." : `Copy this link: ${url}`);
  }
}

sequencer.addEventListener("pointerdown", (event) => {
  const cell = event.target.closest(".cell");
  if (!cell || !event.isPrimary) return;
  event.preventDefault();
  paintingPointer = event.pointerId;
  const row = Number(cell.dataset.row);
  const step = Number(cell.dataset.step);
  paintLevel = (pattern[row][step] + 1) % 5;
  updateCell(row, step, paintLevel);
});

sequencer.addEventListener("pointermove", (event) => {
  if (paintingPointer !== event.pointerId) return;
  const underPointer = document.elementFromPoint(event.clientX, event.clientY);
  const cell = underPointer && underPointer.closest(".cell");
  if (cell && sequencer.contains(cell)) updateCell(Number(cell.dataset.row), Number(cell.dataset.step), paintLevel);
});

document.addEventListener("pointerup", (event) => {
  if (paintingPointer === event.pointerId) paintingPointer = null;
});
document.addEventListener("pointercancel", () => { paintingPointer = null; });

sequencer.addEventListener("click", (event) => {
  const cell = event.target.closest(".cell");
  if (!cell || event.detail !== 0) return;
  const row = Number(cell.dataset.row);
  const step = Number(cell.dataset.step);
  updateCell(row, step, (pattern[row][step] + 1) % 5);
});

playButton.addEventListener("click", () => {
  if (isPlaying) stopPlayback();
  else startPlayback();
});
document.querySelector("#clear-button").addEventListener("click", () => {
  setPattern(createEmptyPattern(), null);
  setStatus("Grid cleared. Paint in a new rhythm.");
});
document.querySelector("#random-button").addEventListener("click", randomizePattern);
document.querySelector("#copy-button").addEventListener("click", copyShareLink);
document.querySelectorAll(".preset-button").forEach((button) => {
  button.addEventListener("click", () => loadPreset(button.dataset.preset));
});
tempo.addEventListener("input", () => {
  updateTempoLabel();
  updateHash();
  if (isPlaying) resetSchedulerAtCurrentStep();
});
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.repeat || event.target.matches("button, input, textarea, select, [contenteditable='true']")) return;
  event.preventDefault();
  if (isPlaying) stopPlayback();
  else startPlayback();
});

createVisualizer();
if (!importHash()) loadPreset("copilot");
