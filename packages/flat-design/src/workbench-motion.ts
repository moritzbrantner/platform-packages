import { listFlatNodes, getFlatNode, normalizeEditableMotion, updateFlatNode } from "./core";
import type { FlatBuiltInFigureAnimationPreset } from "./figures";
import { compileFlatMotion, resolveFlatMotion } from "./motion";
import { sampleFlatAnimationAtTime } from "./sampling";
import type {
  FlatDesignScene,
  FlatEditableKeyframe,
  FlatNodeRef,
  FlatShape,
  FlatTimelineMotionSpec,
} from "./scene-types";
import { centerShapeOrigin } from "./workbench-model";

export const defaultMotionLengthMs = 4_000;

/** Two keyframes closer than this are treated as the same moment. */
const sameMomentMs = 15;

export type Pose = { x: number; y: number; scale: number; rotate: number; opacity: number };

export const restPose: Pose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };

export function getTimeline(shape: FlatShape | undefined): FlatTimelineMotionSpec | undefined {
  return shape?.motion ? resolveFlatMotion(shape.motion) : undefined;
}

/** Length of one preview pass: the end of the longest motion in the scene. */
export function sceneMotionLength(scene: FlatDesignScene) {
  let length = 0;
  for (const node of listFlatNodes(scene)) {
    if (!node.hasMotion && !node.hasAnimations) {
      continue;
    }
    const shape = getFlatNode(scene, node.ref)!;
    const timeline = getTimeline(shape);
    if (timeline) {
      length = Math.max(length, (timeline.delayMs ?? 0) + timeline.durationMs);
    }
    for (const animation of shape.animations ?? []) {
      const seconds = Number.parseFloat(animation.dur ?? "6");
      const unit = animation.dur?.trim().endsWith("ms") ? 1 : 1_000;
      length = Math.max(length, Number.isFinite(seconds) ? seconds * unit : 0);
    }
  }
  return length > 0 ? Math.round(length) : defaultMotionLengthMs;
}

/**
 * The end of a loop and its start are the same instant to the sampler. The playhead at the very
 * end should show the last keyframe, so it samples just before it.
 */
export function sampleTime(timeMs: number, lengthMs: number) {
  return timeMs >= lengthMs ? lengthMs - 0.01 : timeMs;
}

/** Where the playhead falls inside a motion that may start late and repeat. */
export function timeInMotion(motion: FlatTimelineMotionSpec, timeMs: number) {
  const elapsed = Math.max(0, timeMs - (motion.delayMs ?? 0));
  const repeats = motion.repeatCount === undefined || motion.repeatCount === "indefinite";
  return Math.round(repeats ? elapsed % motion.durationMs : Math.min(elapsed, motion.durationMs));
}

/** The pose a motion gives its shape at a moment inside the motion. */
export function samplePose(motion: FlatTimelineMotionSpec, timeInMotionMs: number): Pose {
  const pose = { ...restPose };
  const moment =
    (motion.delayMs ?? 0) +
    (timeInMotionMs >= motion.durationMs ? motion.durationMs - 0.01 : timeInMotionMs);
  for (const animation of compileFlatMotion(motion)) {
    const sample = sampleFlatAnimationAtTime(animation, moment);
    if (!sample) {
      continue;
    }
    if (sample.kind === "attribute") {
      if (sample.attributeName === "opacity") pose.opacity = Number(sample.value);
      continue;
    }
    const { value } = sample;
    if (sample.transformType === "translate" && typeof value === "object" && "y" in value) {
      pose.x = value.x;
      pose.y = value.y;
    } else if (sample.transformType === "scale") {
      pose.scale = typeof value === "number" ? value : "x" in value ? value.x : 1;
    } else if (sample.transformType === "rotate") {
      pose.rotate = typeof value === "number" ? value : "angle" in value ? value.angle : 0;
    }
  }
  return pose;
}

export function findKeyframe(motion: FlatTimelineMotionSpec, timeInMotionMs: number) {
  return motion.keyframes.findIndex(
    (keyframe) => Math.abs(keyframe.timeMs - timeInMotionMs) <= sameMomentMs,
  );
}

/** Adds or changes the keyframe at a moment, keeping the rest of the motion as it was. */
export function writeKeyframe(
  shape: FlatShape,
  timeInMotionMs: number,
  patch: Partial<Pose>,
  lengthMs = defaultMotionLengthMs,
): FlatShape {
  const existing = getTimeline(shape);
  const restOpacity = shape.opacity ?? 1;
  const motion: FlatTimelineMotionSpec = existing ?? {
    kind: "timeline",
    durationMs: lengthMs,
    easing: "ease-in-out",
    keyframes: [
      { timeMs: 0, x: 0, y: 0 },
      { timeMs: lengthMs, x: 0, y: 0 },
    ],
  };
  const sampled = samplePose(motion, timeInMotionMs);
  const channels = new Set(Object.keys(patch));
  for (const keyframe of motion.keyframes) {
    for (const channel of ["x", "y", "scale", "rotate", "opacity"] as const) {
      if (keyframe[channel] !== undefined) channels.add(channel);
    }
  }
  const pose: Partial<Pose> = {};
  for (const channel of channels) {
    const key = channel as keyof Pose;
    pose[key] = round(patch[key] ?? sampled[key]);
  }
  const fill = (keyframe: FlatEditableKeyframe): FlatEditableKeyframe =>
    channels.has("opacity") && keyframe.opacity === undefined
      ? { ...keyframe, opacity: restOpacity }
      : keyframe;
  const at = findKeyframe(motion, timeInMotionMs);
  const keyframes = motion.keyframes.map((keyframe, index) =>
    index === at ? { ...keyframe, ...pose } : fill(keyframe),
  );
  if (at < 0) {
    keyframes.push({ timeMs: timeInMotionMs, ...pose });
  }
  const base = existing ? shape : centerShapeOrigin(shape);
  return { ...base, motion: normalizeEditableMotion({ ...motion, keyframes }) };
}

export function updateTimeline(
  scene: FlatDesignScene,
  ref: FlatNodeRef,
  update: (motion: FlatTimelineMotionSpec) => FlatTimelineMotionSpec,
) {
  return updateFlatNode(scene, ref, (shape) => {
    const motion = getTimeline(shape);
    return motion ? { ...shape, motion: normalizeEditableMotion(update(motion)) } : shape;
  });
}

/** Changes the length of a motion and moves its keyframes along with it. */
export function retimeMotion(motion: FlatTimelineMotionSpec, durationMs: number) {
  const ratio = durationMs / motion.durationMs;
  return {
    ...motion,
    durationMs,
    keyframes: motion.keyframes.map((keyframe) => ({
      ...keyframe,
      timeMs: Math.round(keyframe.timeMs * ratio),
    })),
  };
}

export function applyPreset(
  scene: FlatDesignScene,
  ref: FlatNodeRef,
  preset: FlatBuiltInFigureAnimationPreset,
  durationMs = defaultMotionLengthMs,
) {
  return updateFlatNode(scene, ref, (shape) => ({
    ...centerShapeOrigin(shape),
    motion: resolveFlatMotion({
      kind: "preset",
      preset,
      options: { dur: `${durationMs / 1_000}s` },
    }),
  }));
}

function round(value: number) {
  return Number(value.toFixed(3));
}
