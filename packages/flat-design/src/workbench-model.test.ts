import { describe, expect, test } from "vitest";

import { sampleFlatSceneAtTime } from "./sampling";
import type { FlatDesignScene, FlatShape } from "./scene-types";
import {
  arrangeNodes,
  centerShapeOrigin,
  createShapeInBox,
  formatTransform,
  moveNodes,
  nodeFrame,
  parseTransform,
  resizeNode,
  rotateNodes,
} from "./workbench-model";
import { applyPreset, getTimeline, samplePose, writeKeyframe } from "./workbench-motion";

const ref = { layerIndex: 0, path: [0] };

function sceneWith(...shapes: FlatShape[]): FlatDesignScene {
  return { width: 400, height: 300, layers: [{ id: "layer", shapes }] };
}

function boundsAt(scene: FlatDesignScene, path = [0]) {
  const { x, y, width, height } = nodeFrame(scene, { layerIndex: 0, path })!.bounds;
  return [x, y, width, height].map((value) => Number(value.toFixed(1)));
}

describe("workbench model", () => {
  test("rewrites transform lists as one short equivalent", () => {
    expect(formatTransform(parseTransform("translate(8 0) translate(0,16)")!)).toBe(
      "translate(8 16)",
    );
    expect(formatTransform(parseTransform("rotate(90 10 0)")!)).toBe(
      "translate(10 -10) rotate(90)",
    );
    expect(formatTransform(parseTransform("skewX(20)")!)).toMatch(/^matrix\(/);
    expect(parseTransform("translate(5 5) nonsense(1)")).toBeUndefined();
  });

  test("moves nested shapes by the distance asked for, whatever their parents do", () => {
    const scene = sceneWith({
      kind: "group",
      transform: "rotate(90) scale(2)",
      children: [{ kind: "rect", x: 0, y: 0, width: 10, height: 10 }],
    });
    const [x, y] = boundsAt(scene, [0, 0]);
    const moved = moveNodes(scene, [{ layerIndex: 0, path: [0, 0] }], 30, -12);
    expect(boundsAt(moved, [0, 0])).toEqual([x! + 30, y! - 12, 20, 20]);
  });

  test("resizes simple shapes without scaling their outline", () => {
    const scene = sceneWith(createShapeInBox("rect", "box", { x: 20, y: 30 }, { x: 60, y: 50 }));
    const { box } = nodeFrame(scene, ref)!;
    const resized = resizeNode(scene, ref, 2, 3, { x: box.x, y: box.y });
    expect(boundsAt(resized)).toEqual([20, 30, 80, 60]);
    expect(resized.layers[0]!.shapes[0]).toMatchObject({ width: 80, height: 60 });
    expect(resized.layers[0]!.shapes[0]!.transform).not.toContain("scale");
  });

  test.each<FlatShape>([
    { kind: "path", d: "M 10 10 C 10 10 50 30 50 30 l -5 -5" },
    { kind: "polygon", points: "10,10 50,10 50,30" },
    { kind: "line", x1: 10, y1: 10, x2: 50, y2: 30 },
  ])("centring the origin of a $kind leaves it where it was", (shape) => {
    const before = boundsAt(sceneWith(shape));
    const centered = centerShapeOrigin(shape);
    expect(centered.transform).toMatch(/^translate\(/);
    if (centered.kind === "path") {
      // Relative segments have no position of their own, so only the absolute ones shift.
      expect(centered.d).toMatch(/l -5 -5$/);
    } else {
      expect(boundsAt(sceneWith(centered))).toEqual(before);
    }
  });

  test("a spinning shape turns in place", () => {
    const scene = applyPreset(
      sceneWith({ kind: "rect", x: 200, y: 100, width: 40, height: 40 }),
      ref,
      "spin",
    );
    expect(boundsAt(sampleFlatSceneAtTime(scene, 1_000))).toEqual([200, 100, 40, 40]);
  });

  test("turning a shape keeps its middle in place", () => {
    const scene = sceneWith(createShapeInBox("rect", "box", { x: 0, y: 0 }, { x: 40, y: 20 }));
    const turned = rotateNodes(scene, [ref], 90, { x: 20, y: 10 });
    expect(boundsAt(turned)).toEqual([10, -10, 20, 40]);
  });

  test("reorders siblings and follows the selection", () => {
    const scene = sceneWith(
      ...["a", "b", "c"].map((id): FlatShape => ({ kind: "circle", id, cx: 0, cy: 0, r: 1 })),
    );
    const ids = (value: FlatDesignScene) =>
      value.layers[0]!.shapes.map((shape) => shape.id).join("");
    const forward = arrangeNodes(scene, [ref], "forward");
    expect([ids(forward.scene), forward.refs[0]!.path]).toEqual(["bac", [1]]);
    expect(ids(arrangeNodes(scene, [ref], "front").scene)).toBe("bca");
    expect(ids(arrangeNodes(scene, [{ layerIndex: 0, path: [2] }], "back").scene)).toBe("cab");
    expect(arrangeNodes(scene, [ref], "backward").scene).toBe(scene);
  });
});

describe("workbench keyframes", () => {
  const still: FlatShape = { kind: "rect", x: 0, y: 0, width: 10, height: 10, opacity: 0.5 };

  test("the first keyframe starts a motion that begins and ends at rest", () => {
    const motion = getTimeline(writeKeyframe(still, 1_000, { x: 40 }, 4_000))!;
    expect(motion.keyframes.map(({ timeMs, x }) => [timeMs, x])).toEqual([
      [0, 0],
      [1_000, 40],
      [4_000, 0],
    ]);
    expect(samplePose(motion, 1_000).x).toBe(40);
  });

  test("animating opacity keeps the shape's own opacity elsewhere", () => {
    const motion = getTimeline(writeKeyframe(still, 1_000, { opacity: 1 }, 4_000))!;
    expect(motion.keyframes.map((keyframe) => keyframe.opacity)).toEqual([0.5, 1, 0.5]);
  });

  test("a second value at the same moment changes the same keyframe", () => {
    const once = writeKeyframe(still, 1_000, { x: 40 }, 4_000);
    const motion = getTimeline(writeKeyframe(once, 1_000, { rotate: 30 }, 4_000))!;
    expect(motion.keyframes).toHaveLength(3);
    expect(motion.keyframes[1]).toMatchObject({ timeMs: 1_000, x: 40, rotate: 30 });
  });
});
