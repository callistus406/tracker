// How finishing things feels: a short sound, a vibration and confetti. All per device and optional.

export type Sound = 'off' | 'soft' | 'chime' | 'pop'
export interface Feel {
  sound: Sound
  haptics: boolean
  confetti: boolean
}
export const SOUNDS: { id: Sound; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'soft', label: 'Soft' },
  { id: 'chime', label: 'Chime' },
  { id: 'pop', label: 'Pop' },
]
export const DEFAULT_FEEL: Feel = { sound: 'soft', haptics: true, confetti: true }
const KEY = 'tt-feel'

export function loadFeel(): Feel {
  try {
    const f = JSON.parse(localStorage.getItem(KEY) ?? '')
    return {
      sound: SOUNDS.some((s) => s.id === f.sound) ? f.sound : DEFAULT_FEEL.sound,
      haptics: f.haptics !== false,
      confetti: f.confetti !== false,
    }
  } catch {
    return DEFAULT_FEEL
  }
}

export function saveFeel(f: Feel) {
  try {
    localStorage.setItem(KEY, JSON.stringify(f))
  } catch {}
}

/** Fired to start a burst of confetti (see Confetti.tsx). */
export const CONFETTI_EVENT = 'tt-confetti'

/** `tick` = one target; `day` = a whole day or week; `unlock` = badge or level; `focus` = a focus session ended. */
export type Moment = 'tick' | 'day' | 'unlock' | 'focus'

type Note = [freq: number, at: number, length: number]
const PATTERNS: Record<Exclude<Sound, 'off'>, { wave: OscillatorType; gain: number; notes: Record<Moment, Note[]> }> = {
  soft: {
    wave: 'sine',
    gain: 0.07,
    notes: {
      tick: [[660, 0, 0.12]],
      day: [[523, 0, 0.16], [659, 0.12, 0.16], [784, 0.24, 0.3]],
      unlock: [[587, 0, 0.16], [740, 0.12, 0.16], [880, 0.24, 0.35]],
      focus: [[523, 0, 0.2], [392, 0.18, 0.3]],
    },
  },
  chime: {
    wave: 'triangle',
    gain: 0.08,
    notes: {
      tick: [[1319, 0, 0.18], [1760, 0.05, 0.22]],
      day: [[1047, 0, 0.2], [1319, 0.14, 0.2], [1568, 0.28, 0.2], [2093, 0.42, 0.4]],
      unlock: [[1175, 0, 0.2], [1568, 0.15, 0.2], [2349, 0.3, 0.45]],
      focus: [[1047, 0, 0.25], [784, 0.2, 0.4]],
    },
  },
  pop: {
    wave: 'square',
    gain: 0.04,
    notes: {
      tick: [[420, 0, 0.05]],
      day: [[420, 0, 0.05], [560, 0.08, 0.05], [740, 0.16, 0.09]],
      unlock: [[500, 0, 0.05], [660, 0.08, 0.05], [880, 0.16, 0.1]],
      focus: [[440, 0, 0.06], [330, 0.1, 0.1]],
    },
  },
}

let audio: AudioContext | undefined

function play(sound: Exclude<Sound, 'off'>, moment: Moment) {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const { wave, gain, notes } = PATTERNS[sound]
    const t0 = audio.currentTime
    for (const [freq, at, length] of notes[moment]) {
      const osc = audio.createOscillator()
      const vol = audio.createGain()
      osc.type = wave
      osc.frequency.value = freq
      // A quick fade in and out avoids clicks.
      vol.gain.setValueAtTime(0.0001, t0 + at)
      vol.gain.exponentialRampToValueAtTime(gain, t0 + at + 0.01)
      vol.gain.exponentialRampToValueAtTime(0.0001, t0 + at + length)
      osc.connect(vol).connect(audio.destination)
      osc.start(t0 + at)
      osc.stop(t0 + at + length + 0.02)
    }
  } catch {
    // No audio on this device, or the browser has not allowed it yet. Silence is fine.
  }
}

const VIBRATION: Record<Moment, number | number[]> = { tick: 12, day: [20, 40, 20, 40, 60], unlock: [20, 40, 20, 40, 60], focus: [60, 40, 60] }

export function celebrate(moment: Moment) {
  const f = loadFeel()
  if (f.sound !== 'off') play(f.sound, moment)
  if (f.haptics) navigator.vibrate?.(VIBRATION[moment])
  if (f.confetti && moment !== 'tick') window.dispatchEvent(new Event(CONFETTI_EVENT))
}

/** Plays the current sound once, for the settings screen. */
export function previewFeel(f: Feel) {
  if (f.sound !== 'off') play(f.sound, 'day')
  if (f.haptics) navigator.vibrate?.(VIBRATION.tick)
}
