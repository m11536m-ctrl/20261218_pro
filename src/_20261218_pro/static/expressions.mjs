import { createVisionTask } from "./vision.mjs";

const HUMAN_BASE = "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.6";
const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const MIN_HAPPY_SCORE = 0.50;
const MIN_POUT_SCORE = 0.55;
const MIN_BROW_FURROW_SCORE = 0.55;

export const EXPRESSION_LABELS = { happy: "開心", sad: "難過", angry: "生氣" };

export function classifyExpressionCue(categories) {
  const scores = Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score]));
  const pout = scores.mouthPucker ?? 0;
  const furrow = Math.min(scores.browDownLeft ?? 0, scores.browDownRight ?? 0);

  if (pout >= MIN_POUT_SCORE && (furrow < MIN_BROW_FURROW_SCORE || pout >= furrow)) return "sad";
  if (furrow >= MIN_BROW_FURROW_SCORE) return "angry";
  return null;
}

function detectHappiness(scores = []) {
  const strongest = scores.reduce((best, candidate) => candidate.score > best.score ? candidate : best, { score: 0 });
  return strongest.emotion === "happy" && strongest.score >= MIN_HAPPY_SCORE ? "happy" : null;
}

let detectorPromise;

export function getExpressionDetector() {
  if (!detectorPromise) {
    detectorPromise = import(`${HUMAN_BASE}/dist/human.esm.js`).then(async ({ default: Human }) => {
      const human = new Human({
        modelBasePath: `${HUMAN_BASE}/models/`,
        cacheSensitivity: 0,
        filter: { enabled: false, return: false },
        face: {
          enabled: true,
          detector: { maxDetected: 1, minConfidence: 0.5, skipFrames: 0, skipTime: 0 },
          emotion: { enabled: true, skipFrames: 0, skipTime: 0 },
          mesh: { enabled: false },
          attention: { enabled: false },
          iris: { enabled: false },
          description: { enabled: false },
          antispoof: { enabled: false },
          liveness: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        segmentation: { enabled: false },
        gesture: { enabled: false },
      });
      const faceLandmarker = await createVisionTask("FaceLandmarker", {
        baseOptions: { modelAssetPath: FACE_MODEL_URL },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
      });

      try {
        await human.load();
      } catch (error) {
        faceLandmarker.close();
        throw error;
      }

      let detecting = false;
      return async (video, now) => {
        if (detecting) return undefined;
        detecting = true;
        try {
          const { faceBlendshapes } = faceLandmarker.detectForVideo(video, now);
          const categories = faceBlendshapes[0]?.categories;
          if (!categories?.length) return null;

          const expression = classifyExpressionCue(categories);
          if (expression) return { expression };

          const { face, error } = await human.detect(video);
          if (error) throw new Error(error);
          return { expression: detectHappiness(face[0]?.emotion) };
        } finally {
          detecting = false;
        }
      };
    }).catch((error) => {
      detectorPromise = undefined;
      throw error;
    });
  }
  return detectorPromise;
}
