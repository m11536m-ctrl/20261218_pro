const VISION_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32";

let visionPromise;
let pendingTask = Promise.resolve();

function getVisionTasks() {
  if (!visionPromise) {
    visionPromise = import(`${VISION_BASE}/vision_bundle.mjs`).then(async ({ FilesetResolver, HandLandmarker, FaceLandmarker }) => {
      const files = await FilesetResolver.forVisionTasks(`${VISION_BASE}/wasm`);
      return { files, HandLandmarker, FaceLandmarker };
    }).catch((error) => {
      visionPromise = undefined;
      throw error;
    });
  }
  return visionPromise;
}

export function createVisionTask(task, options) {
  // MediaPipe uses a shared browser global while initializing its WASM runtime.
  const creation = pendingTask.then(async () => {
    const { files, [task]: Landmarker } = await getVisionTasks();
    return Landmarker.createFromOptions(files, options);
  });
  pendingTask = creation.catch(() => {});
  return creation;
}
