// On-device voices for spoken cues (SPEC R-V10, C-2). Only voices that run on this computer
// (`localService`) are used: other Web Speech voices send the text to a speech service. The cue and
// prompt text is English, so only English voices are used, preferring the browser's own English
// variant (owner, 2026-12-08, PLANS V4 progress point 4).

import { useEffect, useState } from 'react';

/** The parts of a `SpeechSynthesisVoice` the choice reads. */
export interface VoiceInfo {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

const english = (lang: string) => /^en(?:[-_]|$)/i.test(lang);
const norm = (lang: string) => lang.replace('_', '-').toLowerCase();

/**
 * The voice to speak with: an English on-device voice, the one matching the first English entry in
 * the browser's languages if there is one, else the browser's default among them, else the first.
 * Null when there is none.
 */
export function pickVoice<V extends VoiceInfo>(voices: readonly V[], languages: readonly string[]): V | null {
  const local = voices.filter((v) => v.localService && english(v.lang));
  if (local.length === 0) return null;
  for (const want of languages.filter(english).map(norm)) {
    const exact = local.find((v) => norm(v.lang) === want);
    if (exact) return exact;
  }
  return local.find((v) => v.default) ?? local[0]!;
}

export const NO_SPEECH = 'This browser cannot speak, so this choice is not available.';
export const NO_LOCAL_VOICE =
  'This computer has no English voice of its own. Other voices would send the text off this computer, so this choice is not available.';

export type VoiceChoice = { voice: SpeechSynthesisVoice; reason: null } | { voice: null; reason: string };

/** The on-device voice to use now, or why spoken cues are not available. */
export function currentVoice(): VoiceChoice {
  const synth = typeof speechSynthesis === 'undefined' ? null : (speechSynthesis ?? null);
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return { voice: null, reason: NO_SPEECH };
  const voice = pickVoice(synth.getVoices(), typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);
  return voice ? { voice, reason: null } : { voice: null, reason: NO_LOCAL_VOICE };
}

/**
 * `currentVoice()`, kept up to date: browsers load their voice list after the page, and say so with
 * `voiceschanged`.
 */
export function useVoiceChoice(): VoiceChoice {
  const [choice, setChoice] = useState(currentVoice);
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined' || !speechSynthesis) return;
    const synth = speechSynthesis;
    const update = () => setChoice(currentVoice());
    synth.addEventListener?.('voiceschanged', update);
    update();
    return () => synth.removeEventListener?.('voiceschanged', update);
  }, []);
  return choice;
}
