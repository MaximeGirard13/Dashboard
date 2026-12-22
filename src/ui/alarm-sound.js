/* Sonnerie du minuteur, synthétisée (aucun fichier audio, fonctionne hors ligne). */
const REPEAT_EVERY = 1800;
/** Pour chaque sonnerie : volume et notes [début en s, fréquence en Hz, durée en s]. */
const SOUNDS = {
  soft: { gain: 0.25, wave: 'sine', notes: [[0, 659, 0.6], [0.35, 880, 0.9]] },
  classic: { gain: 0.6, wave: 'triangle', notes: [[0, 880, 0.25], [0.3, 880, 0.25], [0.6, 880, 0.4]] },
  loud: { gain: 0.6, wave: 'square', notes: [[0, 988, 0.14], [0.18, 1319, 0.14], [0.36, 988, 0.14], [0.54, 1319, 0.14], [0.9, 988, 0.14], [1.08, 1319, 0.14]] }
};

let audio = null;
let repeat = null;

/**
 * À appeler pendant un appui : les navigateurs n'autorisent le son qu'à ce moment.
 * Le contexte est ensuite mis en veille jusqu'à la sonnerie.
 */
export function prepareSound() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (!repeat) audio.suspend().catch(() => {});
  } catch { /* pas de son disponible */ }
}

function playOnce(name) {
  const sound = SOUNDS[name] || SOUNDS.classic;
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  if (audio?.state !== 'running') return;
  for (const [at, freq, length] of sound.notes) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    const start = audio.currentTime + at;
    osc.type = sound.wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(sound.gain, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + length);
  }
}

const wake = () => audio?.resume().catch(() => {});

export function startRinging(name) {
  if (repeat) return;
  prepareSound();
  repeat = setInterval(() => playOnce(name), REPEAT_EVERY);
  document.addEventListener('pointerdown', wake); // après un rechargement, le son attend un appui
  audio?.resume().then(() => { if (repeat) playOnce(name); }).catch(() => {});
}

export function stopRinging() {
  if (!repeat) return;
  clearInterval(repeat);
  repeat = null;
  document.removeEventListener('pointerdown', wake);
  navigator.vibrate?.(0);
  audio?.suspend().catch(() => {});
}

/** Fait entendre une sonnerie une fois (bouton « Écouter » des réglages). */
export function previewSound(name) {
  prepareSound();
  audio?.resume().then(() => playOnce(name)).catch(() => {});
}
