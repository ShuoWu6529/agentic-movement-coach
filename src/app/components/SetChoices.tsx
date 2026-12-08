import { useState, type ReactNode } from 'react';
import { canRecordVideo } from '../../pose/videoRecorder';
import { useVoiceChoice } from '../speech/voices';
import styles from './SetChoices.module.css';

export interface Choices {
  record: boolean;
  speak: boolean;
}

/**
 * "Record video for review" (R-V6) and "Speak cues aloud" (R-V10): off by default, and chosen again
 * each time the page is shown, so they are made before every set (AC 33, 39).
 */
export function useSetChoices(legend = 'For this set'): { choices: Choices; element: ReactNode } {
  const [record, setRecord] = useState(false);
  const recordable = canRecordVideo();
  const [speak, setSpeak] = useState(false);
  const voice = useVoiceChoice();
  const speakable = voice.voice !== null;
  const element = (
    <fieldset className={styles.options}>
      <legend className={styles.legend}>{legend}</legend>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={record && recordable}
          disabled={!recordable}
          onChange={(e) => setRecord(e.target.checked)}
          aria-describedby="record-help"
        />
        <span>Record video for review</span>
      </label>
      <p id="record-help" className={styles.help}>
        {recordable
          ? 'After the set you can watch the video with the feedback you were shown, download it, or delete it. The video stays on this computer and is deleted when you go back to the exercises or close the page.'
          : 'This browser cannot record video, so this choice is not available.'}
      </p>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={speak && speakable}
          disabled={!speakable}
          onChange={(e) => setSpeak(e.target.checked)}
          aria-describedby="speak-help"
        />
        <span>Speak cues aloud</span>
      </label>
      <p id="speak-help" className={styles.help}>
        {voice.reason ??
          'The app says each tip, your repetition count and each step out loud, so you can follow along without looking at the screen. It uses a voice on this computer, so the text stays on this computer.'}
      </p>
    </fieldset>
  );
  return { choices: { record: record && recordable, speak: speak && speakable }, element };
}
