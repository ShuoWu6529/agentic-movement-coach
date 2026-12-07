// Browser edges the app depends on, injectable so component tests can drive the app from traces.

import type { PoseTrace } from '../core/trace/schema';
import { openCamera } from '../pose/camera';
import { createPoseEngine } from '../pose/poseEngine';
import { openTrace } from '../pose/traceSource';
import type { FrameSource } from '../pose/types';

export interface AppDeps {
  openCamera(): Promise<FrameSource>;
  openTrace(trace: PoseTrace): FrameSource;
}

/**
 * Research only: `?delegate=cpu` in the page URL runs the pose model on its CPU delegate instead of
 * trying the GPU first. scripts/compare-live.mjs uses it, because a headless browser has only a software
 * GPU, far too slow for a live set. The delegate is logged in `model.delegate` as always, and a device
 * too slow on either delegate is still refused at the position check (R-F1). Patients never see it.
 */
export function requestedDelegate(search: string): 'CPU' | undefined {
  return new URLSearchParams(search).get('delegate') === 'cpu' ? 'CPU' : undefined;
}

export const defaultDeps: AppDeps = {
  openCamera: () => openCamera(() => createPoseEngine({ delegate: requestedDelegate(window.location.search) })),
  openTrace: (trace) => openTrace(trace, { speed: 1 }),
};
