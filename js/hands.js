import { HandLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';

export async function createHandTracker() {
  try {
    const wasmPath = new URL('../vendor/mediapipe/wasm/', import.meta.url).href;
    const modelPath = new URL('../vendor/mediapipe/hand_landmarker.task', import.meta.url).href;
    const vision = await FilesetResolver.forVisionTasks(wasmPath);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: modelPath, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      return await HandLandmarker.createFromOptions(vision, options('GPU'));
    } catch {
      return await HandLandmarker.createFromOptions(vision, options('CPU'));
    }
  } catch (err) {
    console.error('HandLandmarker init failed:', err);
    const e = new Error('MODEL_LOAD_FAILED');
    e.cause = err;
    throw e;
  }
}
