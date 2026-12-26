import { getFlatNode, listFlatNodes, updateFlatNode } from "./core";
import { toFlatNodeRefKey, type FlatBounds } from "./editor-commands";
import type { FlatPoint, FlatPrimitiveKind } from "./editor-commands";
import type { FlatDesignScene, FlatNodeRef, FlatShape } from "./scene-types";

/** SVG matrix(a b c d e f). */
export type Matrix = readonly [number, number, number, number, number, number];

export const identityMatrix: Matrix = [1, 0, 0, 1, 0, 0];

const numberPattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const degrees = Math.PI / 180;

function round(value: number, digits = 3) {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function readNumbers(source: string) {
  return source.match(numberPattern)?.map(Number) ?? [];
}

export function multiplyMatrix(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [g, h, i, j, k, l] = right;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}

export function invertMatrix([a, b, c, d, e, f]: Matrix): Matrix {
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-9) {
    return identityMatrix;
  }
  return [
    d / determinant,
    -b / determinant,
    -c / determinant,
    a / determinant,
    (c * f - d * e) / determinant,
    (b * e - a * f) / determinant,
  ];
}

export function applyMatrix([a, b, c, d, e, f]: Matrix, point: FlatPoint): FlatPoint {
  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f };
}

export function translateMatrix(x: number, y: number): Matrix {
  return [1, 0, 0, 1, x, y];
}

function rotateMatrix(angle: number, center: FlatPoint = { x: 0, y: 0 }): Matrix {
  const cos = Math.cos(angle * degrees);
  const sin = Math.sin(angle * degrees);
  return multiplyMatrix(
    multiplyMatrix(translateMatrix(center.x, center.y), [cos, sin, -sin, cos, 0, 0]),
    translateMatrix(-center.x, -center.y),
  );
}

/** Returns undefined for transform syntax this module does not understand. */
export function parseTransform(transform: string | undefined): Matrix | undefined {
  const source = transform?.trim();
  if (!source) {
    return identityMatrix;
  }

  let matrix: Matrix = identityMatrix;
  const rest = source.replace(/(\w+)\s*\(([^)]*)\)/g, (_, name: string, body: string) => {
    const values = readNumbers(body);
    const [first = 0, second] = values;
    let next: Matrix | undefined;
    if (name === "translate") next = translateMatrix(first, second ?? 0);
    else if (name === "scale") next = [first, 0, 0, second ?? first, 0, 0];
    else if (name === "rotate") next = rotateMatrix(first, { x: second ?? 0, y: values[2] ?? 0 });
    else if (name === "skewX") next = [1, 0, Math.tan(first * degrees), 1, 0, 0];
    else if (name === "skewY") next = [1, Math.tan(first * degrees), 0, 1, 0, 0];
    else if (name === "matrix" && values.length === 6) next = values as unknown as Matrix;
    if (!next) {
      return "?";
    }
    matrix = multiplyMatrix(matrix, next);
    return "";
  });

  return /[^\s,]/.test(rest) ? undefined : matrix;
}

export function matrixRotation([a, b]: Matrix) {
  return Math.atan2(b, a) / degrees;
}

export function matrixScale([a, b, c, d]: Matrix) {
  return { x: Math.hypot(a, b), y: Math.hypot(c, d) };
}

/** Writes a readable translate/rotate/scale list, or matrix() when the matrix is skewed. */
export function formatTransform(matrix: Matrix): string | undefined {
  const [a, b, c, d, e, f] = matrix;
  const scaleX = Math.hypot(a, b);
  const determinant = a * d - b * c;
  if (scaleX < 1e-6 || Math.abs(a * c + b * d) > 1e-4 * scaleX * Math.hypot(c, d)) {
    return `matrix(${matrix.map((value) => round(value, 5)).join(" ")})`;
  }
  const scaleY = determinant / scaleX;
  const angle = matrixRotation(matrix);
  const parts: string[] = [];
  if (round(e) !== 0 || round(f) !== 0) parts.push(`translate(${round(e)} ${round(f)})`);
  if (round(angle) !== 0) parts.push(`rotate(${round(angle)})`);
  if (round(scaleX, 5) !== 1 || round(scaleY, 5) !== 1) {
    parts.push(
      Math.abs(scaleX - scaleY) < 1e-5
        ? `scale(${round(scaleX, 5)})`
        : `scale(${round(scaleX, 5)} ${round(scaleY, 5)})`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function withOuterMatrix<T extends FlatShape>(shape: T, outer: Matrix): T {
  const own = parseTransform(shape.transform);
  return {
    ...shape,
    transform: own
      ? formatTransform(multiplyMatrix(outer, own))
      : [formatTransform(outer), shape.transform].filter(Boolean).join(" "),
  };
}

function withInnerMatrix<T extends FlatShape>(shape: T, inner: Matrix): T {
  const own = parseTransform(shape.transform);
  return {
    ...shape,
    transform: own
      ? formatTransform(multiplyMatrix(own, inner))
      : [shape.transform, formatTransform(inner)].filter(Boolean).join(" "),
  };
}

const pathPointCache = new Map<string, FlatPoint[]>();

function toPoints(values: readonly number[]) {
  const points: FlatPoint[] = [];
  for (let index = 0; index + 1 < values.length; index += 2) {
    points.push({ x: values[index]!, y: values[index + 1]! });
  }
  return points;
}

function pathPoints(d: string): FlatPoint[] {
  if (/^[MLZ\s\d,.eE+-]*$/.test(d)) {
    return toPoints(readNumbers(d));
  }
  const cached = pathPointCache.get(d);
  if (cached) {
    return cached;
  }
  let points = toPoints(readNumbers(d));
  if (typeof document !== "undefined") {
    const element = document.createElementNS("http://www.w3.org/2000/svg", "path");
    if (typeof element.getPointAtLength === "function") {
      element.setAttribute("d", d);
      const length = element.getTotalLength();
      points = Array.from({ length: 97 }, (_, index) => {
        const point = element.getPointAtLength((length * index) / 96);
        return { x: point.x, y: point.y };
      });
    }
  }
  if (pathPointCache.size > 400) {
    pathPointCache.clear();
  }
  pathPointCache.set(d, points);
  return points;
}

/** Points whose hull matches the shape, in the shape's own space before its transform. */
function shapePoints(shape: FlatShape): FlatPoint[] {
  switch (shape.kind) {
    case "rect":
      return [
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.width, y: shape.y },
        { x: shape.x + shape.width, y: shape.y + shape.height },
        { x: shape.x, y: shape.y + shape.height },
      ];
    case "circle":
    case "ellipse": {
      const rx = shape.kind === "circle" ? shape.r : shape.rx;
      const ry = shape.kind === "circle" ? shape.r : shape.ry;
      return Array.from({ length: 24 }, (_, index) => ({
        x: shape.cx + rx * Math.cos((index * Math.PI) / 12),
        y: shape.cy + ry * Math.sin((index * Math.PI) / 12),
      }));
    }
    case "line":
      return [
        { x: shape.x1, y: shape.y1 },
        { x: shape.x2, y: shape.y2 },
      ];
    case "polygon":
      return typeof shape.points === "string" ? toPoints(readNumbers(shape.points)) : shape.points;
    case "path":
      return pathPoints(shape.d);
    case "group":
      return shape.children.flatMap((child) => {
        const matrix = parseTransform(child.transform) ?? identityMatrix;
        return shapePoints(child).map((point) => applyMatrix(matrix, point));
      });
  }
}

export function boundsOfPoints(points: readonly FlatPoint[]): FlatBounds | undefined {
  if (points.length === 0) {
    return undefined;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function unionBounds(bounds: readonly FlatBounds[]): FlatBounds | undefined {
  return boundsOfPoints(
    bounds.flatMap((bound) => [
      { x: bound.x, y: bound.y },
      { x: bound.x + bound.width, y: bound.y + bound.height },
    ]),
  );
}

/** Matrix from the space a node's transform lives in to scene space. */
export function parentMatrix(scene: FlatDesignScene, ref: FlatNodeRef): Matrix {
  let matrix = parseTransform(scene.layers[ref.layerIndex]?.transform) ?? identityMatrix;
  for (let depth = 1; depth < ref.path.length; depth += 1) {
    const ancestor = getFlatNode(scene, { ...ref, path: ref.path.slice(0, depth) });
    matrix = multiplyMatrix(matrix, parseTransform(ancestor?.transform) ?? identityMatrix);
  }
  return matrix;
}

export type NodeFrame = { box: FlatBounds; matrix: Matrix; bounds: FlatBounds };

/** The node's own box, the matrix that places it, and its upright bounds in the scene. */
export function nodeFrame(scene: FlatDesignScene, ref: FlatNodeRef): NodeFrame | undefined {
  const shape = getFlatNode(scene, ref);
  if (!shape) {
    return undefined;
  }
  const points = shapePoints(shape);
  const box = boundsOfPoints(points);
  if (!box) {
    return undefined;
  }
  const matrix = multiplyMatrix(
    parentMatrix(scene, ref),
    parseTransform(shape.transform) ?? identityMatrix,
  );
  return { box, matrix, bounds: boundsOfPoints(points.map((p) => applyMatrix(matrix, p)))! };
}

export function nodesBounds(scene: FlatDesignScene, refs: readonly FlatNodeRef[]) {
  return unionBounds(
    refs.map((ref) => nodeFrame(scene, ref)?.bounds).filter((b): b is FlatBounds => Boolean(b)),
  );
}

function mapPathNumbers(d: string, map: (value: number, axis: "x" | "y") => number) {
  const commands = [...d.matchAll(/([a-z])([^a-z]*(?:e[-+]?\d+[^a-z]*)*)/gi)];
  const output: string[] = [];
  for (const [index, [, command = "", body = ""]] of commands.entries()) {
    const values = readNumbers(body);
    if (command === "Z" || command === "z") {
      output.push(command);
    } else if (command === "H" || command === "V") {
      const axis = command === "H" ? "x" : "y";
      output.push(command, ...values.map((value) => String(round(map(value, axis)))));
    } else if (/^[MLTCSQ]$/.test(command)) {
      output.push(
        command,
        ...values.map((value, at) => String(round(map(value, at % 2 === 0 ? "x" : "y")))),
      );
    } else if (command === "A" && values.length % 7 === 0) {
      output.push(
        command,
        ...values.map((value, at) =>
          at % 7 === 5
            ? String(round(map(value, "x")))
            : at % 7 === 6
              ? String(round(map(value, "y")))
              : String(value),
        ),
      );
    } else if (command === "m" && index === 0) {
      // A path that opens with a relative move starts from the origin.
      const [startX = 0, startY = 0, ...rest] = values;
      output.push(command, String(round(map(startX, "x"))), String(round(map(startY, "y"))));
      output.push(...rest.map(String));
    } else if (command === command.toLowerCase() && index > 0) {
      output.push(command, body.trim());
    } else {
      return undefined;
    }
  }
  return output.join(" ");
}

/** Shifts the geometry itself, leaving the transform alone. */
function shiftGeometry(shape: FlatShape, dx: number, dy: number): FlatShape | undefined {
  switch (shape.kind) {
    case "rect":
      return { ...shape, x: round(shape.x + dx), y: round(shape.y + dy) };
    case "circle":
    case "ellipse":
      return { ...shape, cx: round(shape.cx + dx), cy: round(shape.cy + dy) };
    case "line":
      return {
        ...shape,
        x1: round(shape.x1 + dx),
        y1: round(shape.y1 + dy),
        x2: round(shape.x2 + dx),
        y2: round(shape.y2 + dy),
      };
    case "polygon":
      return {
        ...shape,
        points: shapePoints(shape).map((p) => ({ x: round(p.x + dx), y: round(p.y + dy) })),
      };
    case "path": {
      const d = mapPathNumbers(shape.d, (value, axis) => value + (axis === "x" ? dx : dy));
      return d === undefined ? undefined : { ...shape, d };
    }
    case "group":
      return {
        ...shape,
        children: shape.children.map((child) => withOuterMatrix(child, translateMatrix(dx, dy))),
      };
  }
}

/**
 * Moves the shape's own origin to the middle of its box without moving it on the page.
 * Motion scales and turns around that origin, so an uncentred shape would swing off the page.
 */
export function centerShapeOrigin(shape: FlatShape): FlatShape {
  const box = boundsOfPoints(shapePoints(shape));
  const pivot = shape.motion?.kind === "timeline" ? shape.motion.rotateCenter : undefined;
  if (!box || shape.animations?.length || pivot?.cx || pivot?.cy) {
    return shape;
  }
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (Math.abs(center.x) < 0.01 && Math.abs(center.y) < 0.01) {
    return shape;
  }
  const shifted = shiftGeometry(shape, -center.x, -center.y);
  return shifted ? withInnerMatrix(shifted, translateMatrix(center.x, center.y)) : shape;
}

/** Scales a shape around a point in its own space. Simple shapes keep their stroke width. */
export function scaleShape(
  shape: FlatShape,
  scaleX: number,
  scaleY: number,
  anchor: FlatPoint,
): FlatShape {
  const x = (value: number) => round(anchor.x + (value - anchor.x) * scaleX);
  const y = (value: number) => round(anchor.y + (value - anchor.y) * scaleY);
  switch (shape.kind) {
    case "rect":
      return {
        ...shape,
        x: x(shape.x),
        y: y(shape.y),
        width: round(shape.width * scaleX),
        height: round(shape.height * scaleY),
      };
    case "circle": {
      const scale = Math.max(scaleX, scaleY);
      return {
        ...shape,
        cx: round(anchor.x + (shape.cx - anchor.x) * scale),
        cy: round(anchor.y + (shape.cy - anchor.y) * scale),
        r: round(shape.r * scale),
      };
    }
    case "ellipse":
      return {
        ...shape,
        cx: x(shape.cx),
        cy: y(shape.cy),
        rx: round(shape.rx * scaleX),
        ry: round(shape.ry * scaleY),
      };
    case "line":
      return { ...shape, x1: x(shape.x1), y1: y(shape.y1), x2: x(shape.x2), y2: y(shape.y2) };
    case "polygon":
      return { ...shape, points: shapePoints(shape).map((p) => ({ x: x(p.x), y: y(p.y) })) };
    case "path":
    case "group":
      return withInnerMatrix(
        shape,
        multiplyMatrix(
          translateMatrix(anchor.x, anchor.y),
          multiplyMatrix([scaleX, 0, 0, scaleY, 0, 0], translateMatrix(-anchor.x, -anchor.y)),
        ),
      );
  }
}

export function resizeNode(
  scene: FlatDesignScene,
  ref: FlatNodeRef,
  scaleX: number,
  scaleY: number,
  anchor: FlatPoint,
) {
  return updateFlatNode(scene, ref, (shape) =>
    centerShapeOrigin(scaleShape(shape, scaleX, scaleY, anchor)),
  );
}

export function moveNodes(
  scene: FlatDesignScene,
  refs: readonly FlatNodeRef[],
  dx: number,
  dy: number,
) {
  return refs.reduce((current, ref) => {
    const delta = toLocalDelta(parentMatrix(scene, ref), dx, dy);
    return updateFlatNode(current, ref, (shape) =>
      withOuterMatrix(shape, translateMatrix(delta.x, delta.y)),
    );
  }, scene);
}

export function toLocalDelta([a, b, c, d]: Matrix, dx: number, dy: number) {
  return applyMatrix(invertMatrix([a, b, c, d, 0, 0]), { x: dx, y: dy });
}

export function rotateNodes(
  scene: FlatDesignScene,
  refs: readonly FlatNodeRef[],
  angle: number,
  center: FlatPoint,
) {
  const turn = rotateMatrix(angle, center);
  return refs.reduce((current, ref) => {
    const parent = parentMatrix(scene, ref);
    return updateFlatNode(current, ref, (shape) =>
      withOuterMatrix(shape, multiplyMatrix(invertMatrix(parent), multiplyMatrix(turn, parent))),
    );
  }, scene);
}

export function moveLineEnd(
  scene: FlatDesignScene,
  ref: FlatNodeRef,
  end: "start" | "end",
  point: FlatPoint,
) {
  return updateFlatNode(scene, ref, (shape) =>
    shape.kind === "line"
      ? centerShapeOrigin(
          end === "start"
            ? { ...shape, x1: round(point.x), y1: round(point.y) }
            : { ...shape, x2: round(point.x), y2: round(point.y) },
        )
      : shape,
  );
}

/** Builds a new shape that fills the dragged box, with its origin in the middle. */
export function createShapeInBox(
  kind: FlatPrimitiveKind,
  id: string,
  start: FlatPoint,
  end: FlatPoint,
): FlatShape {
  const fill = "#5b8def";
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.max(1, Math.abs(end.x - start.x));
  const height = Math.max(1, Math.abs(end.y - start.y));
  const at = (fx: number, fy: number) => `${round(x + width * fx)} ${round(y + height * fy)}`;
  let shape: FlatShape;
  switch (kind) {
    case "rect":
      shape = { kind, id, x, y, width, height, fill };
      break;
    case "circle": {
      const r = Math.max(width, height) / 2;
      shape = {
        kind,
        id,
        cx: start.x + (end.x < start.x ? -r : r),
        cy: start.y + (end.y < start.y ? -r : r),
        r,
        fill,
      };
      break;
    }
    case "ellipse":
      shape = {
        kind,
        id,
        cx: x + width / 2,
        cy: y + height / 2,
        rx: width / 2,
        ry: height / 2,
        fill,
      };
      break;
    case "line":
      shape = {
        kind,
        id,
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        stroke: "#1f2937",
        strokeWidth: 4,
        strokeLinecap: "round",
      };
      break;
    case "polygon":
      shape = {
        kind,
        id,
        points: [
          { x: x + width / 2, y },
          { x: x + width, y: y + height },
          { x, y: y + height },
        ],
        fill,
      };
      break;
    case "path":
      shape = {
        kind,
        id,
        d: `M ${at(0, 0.6)} C ${at(0.05, -0.15)} ${at(0.7, -0.1)} ${at(1, 0.4)} C ${at(1.1, 0.95)} ${at(0.3, 1.2)} ${at(0, 0.6)} Z`,
        fill,
      };
      break;
  }
  return centerShapeOrigin(shape);
}

type Arrange = "back" | "backward" | "forward" | "front";

export function haveSameParent(refs: readonly FlatNodeRef[]) {
  const parentKey = (ref: FlatNodeRef) => `${ref.layerIndex}:${ref.path.slice(0, -1).join(".")}`;
  return refs.length > 0 && refs.every((ref) => parentKey(ref) === parentKey(refs[0]!));
}

/** Changes the stacking order of siblings and reports where the selection ended up. */
export function arrangeNodes(
  scene: FlatDesignScene,
  refs: readonly FlatNodeRef[],
  direction: Arrange,
): { scene: FlatDesignScene; refs: readonly FlatNodeRef[] } {
  if (!haveSameParent(refs)) {
    return { scene, refs };
  }
  const { layerIndex, path } = refs[0]!;
  const parentPath = path.slice(0, -1);
  const parent = getFlatNode(scene, { layerIndex, path: parentPath });
  const siblings =
    parentPath.length === 0
      ? scene.layers[layerIndex]!.shapes
      : parent?.kind === "group"
        ? parent.children
        : [];
  const selected = new Set(refs.map((ref) => ref.path.at(-1)!));
  const order = siblings.map((_, index) => index);
  if (direction === "front" || direction === "back") {
    const moving = order.filter((index) => selected.has(index));
    const staying = order.filter((index) => !selected.has(index));
    order.splice(
      0,
      order.length,
      ...(direction === "front" ? [...staying, ...moving] : [...moving, ...staying]),
    );
  } else {
    const step = direction === "forward" ? 1 : -1;
    const start = step === 1 ? order.length - 2 : 1;
    for (let at = start; at >= 0 && at < order.length; at -= step) {
      if (selected.has(order[at]!) && !selected.has(order[at + step]!)) {
        [order[at], order[at + step]] = [order[at + step]!, order[at]!];
      }
    }
  }
  if (order.every((index, at) => index === at)) {
    return { scene, refs };
  }
  const shapes = order.map((index) => siblings[index]!);
  const nextScene =
    parentPath.length === 0
      ? {
          ...scene,
          layers: scene.layers.map((layer, index) =>
            index === layerIndex ? { ...layer, shapes } : layer,
          ),
        }
      : updateFlatNode(scene, { layerIndex, path: parentPath }, (shape) =>
          shape.kind === "group" ? { ...shape, children: shapes } : shape,
        );
  return {
    scene: nextScene,
    refs: refs.map((ref) => ({
      layerIndex,
      path: [...parentPath, order.indexOf(ref.path.at(-1)!)],
    })),
  };
}

function eachShape(shape: FlatShape, visit: (shape: FlatShape) => void) {
  visit(shape);
  if (shape.kind === "group") {
    shape.children.forEach((child) => eachShape(child, visit));
  }
}

/** The different paint colours used inside a group, in drawing order. */
export function listShapeColors(shape: FlatShape) {
  const colors = new Set<string>();
  eachShape(shape, ({ fill, stroke }) => {
    for (const paint of [fill, stroke]) {
      if (paint && paint !== "none" && !paint.startsWith("url(")) {
        colors.add(paint);
      }
    }
  });
  return [...colors];
}

export function replaceShapeColor(shape: FlatShape, from: string, to: string): FlatShape {
  const next = {
    ...shape,
    fill: shape.fill === from ? to : shape.fill,
    stroke: shape.stroke === from ? to : shape.stroke,
  };
  return next.kind === "group"
    ? { ...next, children: next.children.map((child) => replaceShapeColor(child, from, to)) }
    : next;
}

export function uniqueNodeId(scene: FlatDesignScene, name: string, currentId?: string) {
  const existing = new Set(listFlatNodes(scene).map((node) => node.id));
  existing.delete(currentId);
  const base =
    name
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
      .replace(/^-|-$/g, "") || "shape";
  let id = base;
  for (let sequence = 2; existing.has(id); sequence += 1) {
    id = `${base}-${sequence}`;
  }
  return id;
}

export function selectionKey(refs: readonly FlatNodeRef[]) {
  return refs.map(toFlatNodeRefKey).join("|");
}

/** Closest edge or centre line within reach, used for the alignment guides. */
export function snapToLines(
  candidates: readonly number[],
  lines: readonly number[],
  reach: number,
): { offset: number; line: number } | undefined {
  let best: { offset: number; line: number } | undefined;
  for (const candidate of candidates) {
    for (const line of lines) {
      const offset = line - candidate;
      if (Math.abs(offset) <= reach && (!best || Math.abs(offset) < Math.abs(best.offset))) {
        best = { offset, line };
      }
    }
  }
  return best;
}
