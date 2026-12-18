import { GestureTracker } from "./gestures.mjs";
import { EXPRESSION_LABELS, getExpressionDetector } from "./expressions.mjs";
import { createVisionTask } from "./vision.mjs";

const byId = (id) => document.getElementById(id);
const photos = JSON.parse(byId("photo-data").textContent);
const photo = byId("current-photo");
const photoStage = photo.parentElement;
const photoName = byId("photo-name");
const photoPlace = byId("photo-place");
const photoIndex = byId("photo-index");
const actionButtons = [...document.querySelectorAll("[data-action]")];
const thumbnails = [...document.querySelectorAll("[data-photo]")];
const gestureCards = [...document.querySelectorAll("[data-gesture]")];
let currentPhoto = 0;

function showPhoto(index) {
  const { src, alt, name, place } = photos[index];
  currentPhoto = index;
  photo.classList.remove("is-flipped");
  photo.src = src;
  photo.alt = alt;
  photoName.textContent = name;
  photoPlace.textContent = place;
  photoIndex.textContent = String(index + 1).padStart(2, "0");

  actionButtons.forEach((button) => {
    button.disabled = destination(button.dataset.action) === index;
  });
  thumbnails.forEach((button, thumbnailIndex) => {
    if (thumbnailIndex === index) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });
}

function destination(action) {
  const last = photos.length - 1;
  switch (action) {
    case "first": return 0;
    case "previous": return currentPhoto === 0 ? last : currentPhoto - 1;
    case "next": return currentPhoto === last ? 0 : currentPhoto + 1;
    case "last": return last;
  }
}

function navigate(action) {
  const index = destination(action);
  if (index !== currentPhoto) showPhoto(index);
}

actionButtons.forEach((button) => button.addEventListener("click", () => navigate(button.dataset.action)));
thumbnails.forEach((button) => button.addEventListener("click", () => {
  const index = Number(button.dataset.photo);
  if (index !== currentPhoto) showPhoto(index);
}));
showPhoto(0);

const cameraStage = byId("camera-stage");
const cameraStatus = byId("camera-status");
const cameraPlaceholder = byId("camera-placeholder");
const cameraTitle = byId("camera-title");
const cameraMessage = byId("camera-message");
const cameraToggle = byId("camera-toggle");
const cameraButtonLabel = byId("camera-button-label");
const video = byId("camera-video");
const overlay = byId("hand-overlay");
const context = overlay.getContext("2d");
const feedback = byId("detection-feedback");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const expressionButtons = [...document.querySelectorAll("[data-expression]")];
const gestureGuide = byId("gesture-guide");
const expressionOptions = byId("expression-options");
const tracker = new GestureTracker();

const CAMERA_STATES = {
  idle: ["未啟用", "攝影機尚未開啟", "請開啟攝影機並允許瀏覽器使用相機。", "開啟攝影機"],
  permission: ["等待授權", "等待攝影機授權", "請在瀏覽器的權限提示選擇允許。", "取消啟用"],
  loading: ["模型載入中", "正在載入偵測模型", "模型下載完成後，即可開始偵測。", "取消啟用"],
  live: ["偵測中", "", "", "關閉攝影機"],
  error: ["無法啟用", "攝影機目前無法使用", "", "重新啟用"],
};
const GESTURE_LABELS = {
  previous: "手掌向左移",
  next: "手掌向右移",
  first: "伸出食指",
  last: "伸出小指",
  flip: "OK 手勢，照片已上下翻轉",
};
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

let stream;
let modelPromise;
let cameraAttempt = 0;
let detectionAttempt = 0;
let frameRequest;
let lastFrameAt = -Infinity;
let lastVideoTime = -1;
let highlightUntil = 0;
let highlightedAction;
let detectionMode = "gesture";
let expressionFilter = "all";
let latestFace = null;

function setFeedback(message, expression) {
  if (feedback.textContent !== message) feedback.textContent = message;
  if (expression) feedback.dataset.expression = expression;
  else delete feedback.dataset.expression;
}

function setCameraState(state, message) {
  const [status, title, help, label] = CAMERA_STATES[state];
  cameraStatus.textContent = status;
  cameraStatus.dataset.state = state;
  cameraStage.dataset.state = state;
  cameraPlaceholder.hidden = state === "live";
  cameraTitle.textContent = title;
  cameraMessage.textContent = message ?? help;
  cameraButtonLabel.textContent = label;
  if (state === "live") {
    setFeedback(detectionMode === "expression" ? "請正面面對鏡頭" : "請將單手放入畫面");
  } else {
    setFeedback(state === "idle" ? "等待啟用" : "");
  }
}

function highlightGesture(action) {
  highlightedAction = action;
  gestureCards.forEach((card) => card.classList.toggle("is-detected", card.dataset.gesture === action));
}

function resetDetection() {
  detectionAttempt += 1;
  cancelAnimationFrame(frameRequest);
  context?.clearRect(0, 0, overlay.width, overlay.height);
  lastVideoTime = -1;
  lastFrameAt = -Infinity;
  highlightUntil = 0;
  latestFace = null;
  highlightGesture(undefined);
  photoStage.classList.remove("is-translucent");
  tracker.reset();
}

function releaseCamera() {
  cameraAttempt += 1;
  resetDetection();
  video.pause();
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
}

function getHandModel() {
  if (!modelPromise) {
    modelPromise = createVisionTask("HandLandmarker", {
      baseOptions: { modelAssetPath: MODEL_URL },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
    }).catch((error) => {
      modelPromise = undefined;
      throw error;
    });
  }
  return modelPromise;
}

function cameraError(error) {
  switch (error.name) {
    case "NotAllowedError": return "攝影機權限被拒絕。請在瀏覽器的網站設定中允許使用攝影機。";
    case "NotFoundError": return "找不到攝影機。請確認攝影機已連接。";
    case "NotReadableError": return "無法讀取攝影機。請確認其他應用程式是否正在使用它。";
    default: return "請確認攝影機可用，再重新啟用。";
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setCameraState("error", "請透過 HTTPS 或 localhost，使用支援攝影機的瀏覽器開啟此頁。");
    return;
  }

  const attempt = ++cameraAttempt;
  setCameraState("permission");

  try {
    const requestedStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (attempt !== cameraAttempt) {
      requestedStream.getTracks().forEach((track) => track.stop());
      return;
    }

    stream = requestedStream;
    stream.getVideoTracks()[0].addEventListener("ended", () => {
      if (attempt !== cameraAttempt) return;
      releaseCamera();
      setCameraState("error", "攝影機已中斷。請檢查裝置後重新啟用。");
    }, { once: true });

    video.srcObject = stream;
    await video.play();
    if (attempt !== cameraAttempt) return;

    await startDetection();
  } catch (error) {
    if (attempt !== cameraAttempt) return;
    releaseCamera();
    setCameraState("error", cameraError(error));
  }
}

async function startDetection() {
  resetDetection();
  const attempt = detectionAttempt;
  const mode = detectionMode;
  setCameraState("loading");

  try {
    const detector = await (mode === "expression" ? getExpressionDetector() : getHandModel());
    if (attempt !== detectionAttempt) return;
    setCameraState("live");
    frameRequest = requestAnimationFrame((now) => detectFrame(detector, mode, attempt, now));
  } catch {
    if (attempt !== detectionAttempt) return;
    releaseCamera();
    setCameraState("error", "無法載入偵測模型。請確認網路可連線到 jsDelivr 與 Google，再重新啟用。");
  }
}

function drawLandmarks(model, points) {
  if (!context) return;
  if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  context.clearRect(0, 0, overlay.width, overlay.height);
  if (!points?.length) return;

  context.strokeStyle = "#d0b8ff";
  context.fillStyle = "#f4edff";
  context.lineWidth = 2;
  context.beginPath();
  for (const { start, end } of model.constructor.HAND_CONNECTIONS) {
    context.moveTo(points[start].x * overlay.width, points[start].y * overlay.height);
    context.lineTo(points[end].x * overlay.width, points[end].y * overlay.height);
  }
  context.stroke();
  for (const point of points) {
    context.beginPath();
    context.arc(point.x * overlay.width, point.y * overlay.height, 3, 0, Math.PI * 2);
    context.fill();
  }
}

function detectGesture(model, now) {
  const { landmarks, worldLandmarks } = model.detectForVideo(video, now);
  const points = landmarks[0];
  drawLandmarks(model, points);
  const action = tracker.update(points, worldLandmarks[0], now);
  photoStage.classList.toggle("is-translucent", tracker.fistActive);

  if (action) {
    if (action === "flip") {
      photo.classList.toggle("is-flipped");
    } else {
      navigate(action);
    }
    highlightGesture(action);
    highlightUntil = now + 1200;
    setFeedback(`已偵測：${GESTURE_LABELS[action]}`);
  } else if (tracker.fistActive) {
    if (highlightedAction !== "fist") {
      highlightGesture("fist");
      highlightUntil = 0;
      setFeedback("已偵測：握拳，照片變淡");
    }
  } else if (now >= highlightUntil) {
    if (highlightedAction) highlightGesture(undefined);
    setFeedback(points ? "已找到手掌，等待手勢" : "請將單手放入畫面");
  }
}

function showExpression() {
  if (!latestFace) {
    setFeedback("請正面面對鏡頭");
    return;
  }

  const { expression } = latestFace;
  if (expression && (expressionFilter === "all" || expressionFilter === expression)) {
    setFeedback(`表情判定：${EXPRESSION_LABELS[expression]}`, expression);
  } else if (expressionFilter === "all") {
    setFeedback("已找到人臉，尚無明確表情");
  } else {
    setFeedback(`尚未偵測到「${EXPRESSION_LABELS[expressionFilter]}」表情`);
  }
}

async function detectFrame(detector, mode, attempt, now) {
  if (attempt !== detectionAttempt) return;
  const interval = mode === "expression" ? 125 : 42;
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime && now - lastFrameAt >= interval) {
    lastFrameAt = now;
    lastVideoTime = video.currentTime;
    try {
      if (mode === "expression") {
        const face = await detector(video, now);
        if (attempt !== detectionAttempt) return;
        if (face !== undefined) {
          latestFace = face;
          showExpression();
        }
      } else {
        detectGesture(detector, now);
      }
    } catch {
      if (attempt !== detectionAttempt) return;
      releaseCamera();
      if (mode === "gesture") {
        detector.close();
        modelPromise = undefined;
      }
      setCameraState("error", "辨識中斷，請重新啟用攝影機。");
      return;
    }
  }
  frameRequest = requestAnimationFrame((timestamp) => detectFrame(detector, mode, attempt, timestamp));
}

modeButtons.forEach((button) => button.addEventListener("click", () => {
  const mode = button.dataset.mode;
  if (mode === detectionMode) return;
  detectionMode = mode;
  gestureGuide.hidden = mode !== "gesture";
  expressionOptions.hidden = mode !== "expression";
  modeButtons.forEach((option) => option.setAttribute("aria-pressed", String(option.dataset.mode === mode)));

  if (cameraStage.dataset.state === "live" || cameraStage.dataset.state === "loading") startDetection();
}));

expressionButtons.forEach((button) => button.addEventListener("click", () => {
  expressionFilter = button.dataset.expression;
  expressionButtons.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
  if (detectionMode === "expression" && cameraStage.dataset.state === "live") showExpression();
}));

cameraToggle.addEventListener("click", () => {
  if (cameraStage.dataset.state === "idle" || cameraStage.dataset.state === "error") {
    startCamera();
  } else {
    releaseCamera();
    setCameraState("idle");
  }
});

window.addEventListener("pagehide", () => {
  releaseCamera();
  setCameraState("idle");
});
