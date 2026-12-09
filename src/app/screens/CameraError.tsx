import { cameraErrorText, type CameraErrorKind } from '../../pose/cameraErrors';
import ui from '../components/ui.module.css';

/** AC 2: says what went wrong and how to allow access. No set can start from here. */
export function CameraError({ kind, onRetry, onBack, backLabel = 'Back to exercises' }: { kind: CameraErrorKind; onRetry: () => void; onBack: () => void; backLabel?: string }) {
  const { title, help } = cameraErrorText(kind);
  return (
    <section role="alert" className={ui.alert}>
      <h1 className={ui.pageHeading}>{title}</h1>
      <p>{help}</p>
      <div className={ui.actions}>
        <button type="button" className={ui.primary} onClick={onRetry}>Try again</button>
        <button type="button" className={ui.secondary} onClick={onBack}>{backLabel}</button>
      </div>
    </section>
  );
}
