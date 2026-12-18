const SWIPE_WINDOW_MS = 470;
const SWIPE_DISTANCE = 0.13;
const POSE_HOLD_MS = 320;
const POSE_RELEASE_MS = 180;
const COOLDOWN_MS = 650;

function offset(from, to) {
  return [to.x - from.x, to.y - from.y, to.z - from.z];
}

function direction(from, to) {
  const vector = offset(from, to);
  const length = Math.hypot(...vector);
  return length ? vector.map((value) => value / length) : [0, 0, 0];
}

function dot(first, second) {
  return first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
}

function fingerExtended(points, base) {
  const wristToBase = direction(points[0], points[base]);
  const proximal = direction(points[base], points[base + 1]);
  const middle = direction(points[base + 1], points[base + 2]);
  const distal = direction(points[base + 2], points[base + 3]);
  return dot(wristToBase, proximal) > 0.15 && dot(proximal, middle) > 0.76 && dot(middle, distal) > 0.68;
}

function fingerCurled(points, base) {
  const [knuckle, firstJoint, secondJoint, tip] = points.slice(base, base + 4);
  const fingerLength = Math.hypot(...offset(knuckle, firstJoint))
    + Math.hypot(...offset(firstJoint, secondJoint))
    + Math.hypot(...offset(secondJoint, tip));
  return Math.hypot(...offset(knuckle, tip)) < fingerLength * 0.72;
}

export function classifyPose(points) {
  if (!points || points.length < 21) return null;

  const fingerBases = [5, 9, 13, 17];
  const [index, middle, ring, pinky] = fingerBases.map((base) => fingerExtended(points, base));
  if (index && middle && ring && pinky) return "palm";
  if (!index && middle && ring && pinky) {
    const tipGap = Math.hypot(...offset(points[4], points[8]));
    const palmWidth = Math.hypot(...offset(points[5], points[17]));
    if (tipGap < palmWidth * 0.32) return "flip";
  }
  if (index && !middle && !ring && !pinky) return "first";
  if (pinky && !index && !middle && !ring) return "last";
  if (fingerBases.every((base) => fingerCurled(points, base))) return "fist";
  return null;
}

export class GestureTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.palmHistory = [];
    this.pose = null;
    this.poseSince = 0;
    this.lockedPose = null;
    this.lastLockedPoseSeen = 0;
    this.fistActive = false;
    this.lastFistSeen = 0;
    this.readyAt = 0;
    this.lastFrameAt = 0;
  }

  update(imagePoints, worldPoints, now) {
    const pose = classifyPose(worldPoints?.length ? worldPoints : imagePoints);

    if (pose !== this.pose || now - this.lastFrameAt > 250) {
      this.pose = pose;
      this.poseSince = now;
      this.palmHistory = [];
    }
    this.lastFrameAt = now;

    if (pose === "fist") {
      this.lastFistSeen = now;
      if (now - this.poseSince >= POSE_HOLD_MS) this.fistActive = true;
    } else if (pose || now - this.lastFistSeen >= POSE_RELEASE_MS) {
      this.fistActive = false;
    }

    if (pose && pose === this.lockedPose) {
      this.lastLockedPoseSeen = now;
    } else if (now - this.lastLockedPoseSeen >= POSE_RELEASE_MS) {
      this.lockedPose = null;
    }

    if (pose === "fist" || now < this.readyAt) return null;
    if (pose === "palm" && imagePoints?.length) return this.trackSwipe(imagePoints, now);

    if (pose && pose !== "palm" && pose !== this.lockedPose && now - this.poseSince >= POSE_HOLD_MS) {
      this.lockedPose = pose;
      this.lastLockedPoseSeen = now;
      this.readyAt = now + COOLDOWN_MS;
      return pose;
    }
    return null;
  }

  trackSwipe(points, now) {
    const palm = [0, 5, 9, 13, 17].map((index) => points[index]);
    const sample = {
      x: 1 - palm.reduce((total, point) => total + point.x, 0) / palm.length,
      y: palm.reduce((total, point) => total + point.y, 0) / palm.length,
      time: now,
    };

    this.palmHistory.push(sample);
    while (now - this.palmHistory[0].time > SWIPE_WINDOW_MS) this.palmHistory.shift();

    const start = this.palmHistory[0];
    const dx = sample.x - start.x;
    const dy = sample.y - start.y;
    if (now - start.time < 85 || Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy)) return null;

    this.palmHistory = [];
    this.readyAt = now + COOLDOWN_MS;
    return dx > 0 ? "next" : "previous";
  }
}
