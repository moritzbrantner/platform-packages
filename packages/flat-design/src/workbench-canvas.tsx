import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { cn } from "@moritzbrantner/ui";

import { getFlatNode, updateFlatNode } from "./core";
import {
  flatNodeRefsEqual,
  toFlatNodeRefKey,
  type FlatBounds,
  type FlatPoint,
  type FlatPrimitiveKind,
} from "./editor-commands";
import { FlatScene } from "./flat-scene";
import { sampleFlatSceneAtTime } from "./sampling";
import type { FlatDesignScene, FlatNodeRef } from "./scene-types";
import {
  applyMatrix,
  boundsOfPoints,
  createShapeInBox,
  invertMatrix,
  moveLineEnd,
  moveNodes,
  nodeFrame,
  nodesBounds,
  parentMatrix,
  parseTransform,
  identityMatrix,
  multiplyMatrix,
  resizeNode,
  rotateNodes,
  snapToLines,
  toLocalDelta,
  type Matrix,
} from "./workbench-model";
import {
  getTimeline,
  samplePose,
  sampleTime,
  timeInMotion,
  writeKeyframe,
} from "./workbench-motion";
import { usePlayheadSnapshot, type Playhead, type SceneHistory } from "./workbench-state";

export type WorkbenchTool = "select" | "hand" | FlatPrimitiveKind;

export type FlatViewBox = {
  minX: number;
  minY: number;
  width: number;
  height: number;
  value: string;
};

type Corner = "nw" | "ne" | "se" | "sw";

type Gesture =
  | {
      kind: "move";
      base: FlatDesignScene;
      refs: readonly FlatNodeRef[];
      start: FlatPoint;
      bounds: FlatBounds;
      started: boolean;
    }
  | {
      kind: "resize";
      base: FlatDesignScene;
      ref: FlatNodeRef;
      inverse: Matrix;
      corner: FlatPoint;
      anchor: FlatPoint;
      grab: FlatPoint;
    }
  | {
      kind: "line-end";
      base: FlatDesignScene;
      ref: FlatNodeRef;
      inverse: Matrix;
      end: "start" | "end";
      grab: FlatPoint;
    }
  | {
      kind: "rotate";
      base: FlatDesignScene;
      refs: readonly FlatNodeRef[];
      center: FlatPoint;
      startAngle: number;
    }
  | { kind: "marquee"; start: FlatPoint; current: FlatPoint; additive: boolean }
  | { kind: "draw"; shape: FlatPrimitiveKind; start: FlatPoint; current: FlatPoint }
  | { kind: "pan"; clientX: number; clientY: number; left: number; top: number };

type SnapLines = { xs: number[]; ys: number[] };
type Guides = { x?: number; y?: number };

const accent = "#2563eb";
/** Pointer travel in screen pixels before a press becomes a drag. */
const dragThreshold = 4;

const defaultSizes: Record<FlatPrimitiveKind, { width: number; height: number }> = {
  rect: { width: 96, height: 64 },
  circle: { width: 72, height: 72 },
  ellipse: { width: 96, height: 64 },
  line: { width: 96, height: 64 },
  polygon: { width: 96, height: 80 },
  path: { width: 112, height: 80 },
};

export function clientToScene(
  clientX: number,
  clientY: number,
  svg: Element | null,
  viewBox: FlatViewBox,
): FlatPoint {
  const rect = svg?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) {
    return { x: viewBox.minX, y: viewBox.minY };
  }
  // The SVG fits its viewBox inside the element and centres it, so account for the empty bars.
  const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
  const offsetX = (rect.width - viewBox.width * scale) / 2;
  const offsetY = (rect.height - viewBox.height * scale) / 2;
  return {
    x: viewBox.minX + (clientX - rect.left - offsetX) / scale,
    y: viewBox.minY + (clientY - rect.top - offsetY) / scale,
  };
}

function readRef(target: EventTarget | null): FlatNodeRef | undefined {
  const value =
    target instanceof Element
      ? target.closest("[data-flat-node-ref]")?.getAttribute("data-flat-node-ref")
      : undefined;
  if (!value) {
    return undefined;
  }
  const [layerIndex = "0", path = ""] = value.split(":");
  return { layerIndex: Number(layerIndex), path: path.split(".").map(Number) };
}

function isSameOrInside(outer: FlatNodeRef, inner: FlatNodeRef) {
  return (
    outer.layerIndex === inner.layerIndex &&
    outer.path.length <= inner.path.length &&
    outer.path.every((segment, index) => segment === inner.path[index])
  );
}

/** A click picks the whole figure first. Inside an opened group it picks one of its members. */
function resolveHit(hit: FlatNodeRef, selection: readonly FlatNodeRef[]): FlatNodeRef {
  const already = selection.find((ref) => isSameOrInside(ref, hit));
  if (already) {
    return already;
  }
  const openGroup = selection.find(
    (ref) =>
      ref.path.length > 1 &&
      hit.path.length >= ref.path.length &&
      isSameOrInside({ ...ref, path: ref.path.slice(0, -1) }, hit),
  );
  return { ...hit, path: hit.path.slice(0, openGroup?.path.length ?? 1) };
}

function angleTo(center: FlatPoint, point: FlatPoint) {
  return Math.atan2(point.y - center.y, point.x - center.x) * (180 / Math.PI);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export type WorkbenchCanvasProps = {
  scene: FlatDesignScene;
  viewBox: FlatViewBox;
  history: SceneHistory;
  playhead: Playhead;
  lengthMs: number;
  selection: readonly FlatNodeRef[];
  onSelect: (refs: readonly FlatNodeRef[]) => void;
  tool: WorkbenchTool;
  isHidden: (ref: FlatNodeRef) => boolean;
  isLocked: (ref: FlatNodeRef) => boolean;
  readOnly: boolean;
  editable: boolean;
  snapEnabled: boolean;
  gridSize: number;
  selectSeveral: boolean;
  recording: boolean;
  insertionLayer: number;
  onCreate: (kind: FlatPrimitiveKind, start: FlatPoint, end: FlatPoint) => void;
  zoom: number;
  fitZoom: number;
  onFitZoomChange: (zoom: number) => void;
  onZoomBy: (factor: number) => void;
  hintId: string;
};

export function WorkbenchCanvas({
  scene,
  viewBox,
  history,
  playhead,
  lengthMs,
  selection,
  onSelect,
  tool,
  isHidden,
  isLocked,
  readOnly,
  editable,
  snapEnabled,
  gridSize,
  selectSeveral,
  recording,
  insertionLayer,
  onCreate,
  zoom,
  fitZoom,
  onFitZoomChange,
  onZoomBy,
  hintId,
}: WorkbenchCanvasProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const gestureRef = useRef<Gesture>(undefined);
  const snapLinesRef = useRef<SnapLines>({ xs: [], ys: [] });
  const previousZoomRef = useRef(zoom);
  const [gesture, setGestureState] = useState<Gesture>();
  const [guides, setGuides] = useState<Guides>({});
  const { timeMs, playing } = usePlayheadSnapshot(playhead);

  /** Screen pixels per scene unit. */
  const scale = zoom * Math.min(scene.width / viewBox.width, scene.height / viewBox.height);

  const displayScene = useMemo(() => {
    const sampled = sampleFlatSceneAtTime(scene, sampleTime(timeMs, lengthMs));
    // The surrounding surface is already labelled; an SVG title would show as a hover tooltip.
    return { ...sampled, title: undefined, description: undefined };
  }, [lengthMs, scene, timeMs]);

  const drawing =
    gesture?.kind === "draw"
      ? createShapeInBox(gesture.shape, "flat-workbench-preview", gesture.start, gesture.current)
      : undefined;
  const renderedScene = drawing
    ? {
        ...displayScene,
        layers: displayScene.layers.map((layer, index) =>
          index === insertionLayer ? { ...layer, shapes: [...layer.shapes, drawing] } : layer,
        ),
      }
    : displayScene;

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    function measure() {
      const width = scroller!.offsetWidth - 34;
      if (width <= 0) {
        return;
      }
      const height = clamp(window.innerHeight * 0.46, 200, 720);
      onFitZoomChange(clamp(Math.min(width / scene.width, height / scene.height), 0.02, 8));
    }
    measure();
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(scroller);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [onFitZoomChange, scene.height, scene.width]);

  // Keep the middle of the view in place when the zoom changes.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const ratio = zoom / previousZoomRef.current;
    previousZoomRef.current = zoom;
    if (scroller && ratio !== 1) {
      scroller.scrollLeft =
        (scroller.scrollLeft + scroller.clientWidth / 2) * ratio - scroller.clientWidth / 2;
      scroller.scrollTop =
        (scroller.scrollTop + scroller.clientHeight / 2) * ratio - scroller.clientHeight / 2;
    }
  }, [zoom]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    function handleWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        onZoomBy(Math.exp(-event.deltaY * 0.002));
      }
    }
    scroller?.addEventListener("wheel", handleWheel, { passive: false });
    return () => scroller?.removeEventListener("wheel", handleWheel);
  }, [onZoomBy]);

  // Escape abandons the drag in progress before it does anything else.
  useEffect(() => {
    if (!gesture) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        history.cancelGesture();
        finish();
      }
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  });

  function setGesture(next: Gesture | undefined) {
    gestureRef.current = next;
    setGestureState(next);
  }

  function finish() {
    history.endGesture();
    setGesture(undefined);
    setGuides({});
  }

  function toScene(event: Pick<ReactPointerEvent, "clientX" | "clientY">) {
    return clientToScene(event.clientX, event.clientY, overlayRef.current, viewBox);
  }

  function siblingRefs(): FlatNodeRef[] {
    return displayScene.layers.flatMap((layer, layerIndex) =>
      layer.shapes.map((_, index) => ({ layerIndex, path: [index] })),
    );
  }

  function collectSnapLines(moving: readonly FlatNodeRef[]) {
    const page = { x: viewBox.minX, y: viewBox.minY, width: viewBox.width, height: viewBox.height };
    const boxes: FlatBounds[] = [page];
    for (const ref of siblingRefs()) {
      if (!isHidden(ref) && !moving.some((item) => isSameOrInside(ref, item))) {
        const frame = nodeFrame(displayScene, ref);
        if (frame) boxes.push(frame.bounds);
      }
    }
    snapLinesRef.current = {
      xs: boxes.flatMap((box) => [box.x, box.x + box.width / 2, box.x + box.width]),
      ys: boxes.flatMap((box) => [box.y, box.y + box.height / 2, box.y + box.height]),
    };
  }

  function snapAxis(candidates: number[], lines: number[]) {
    const match = snapToLines(candidates, lines, 6 / scale);
    if (match) {
      return match;
    }
    const first = candidates[0]!;
    const offset = gridSize > 0 ? Math.round(first / gridSize) * gridSize - first : 0;
    return { offset, line: undefined };
  }

  /** Snaps a point to nearby shape edges, or to the grid when none is close. */
  function snapPoint(point: FlatPoint): FlatPoint {
    if (!snapEnabled) {
      return point;
    }
    const x = snapAxis([point.x], snapLinesRef.current.xs);
    const y = snapAxis([point.y], snapLinesRef.current.ys);
    setGuides({ x: x.line, y: y.line });
    return { x: point.x + x.offset, y: point.y + y.offset };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (gestureRef.current || event.button > 1) {
      return;
    }
    const surface = event.currentTarget;
    if (event.button === 1 || tool === "hand") {
      const scroller = scrollerRef.current;
      if (scroller && event.pointerType !== "touch") {
        event.preventDefault();
        surface.setPointerCapture(event.pointerId);
        setGesture({
          kind: "pan",
          clientX: event.clientX,
          clientY: event.clientY,
          left: scroller.scrollLeft,
          top: scroller.scrollTop,
        });
      }
      return;
    }
    if (readOnly) {
      return;
    }
    playhead.pause();
    surface.focus({ preventScroll: true });
    surface.setPointerCapture(event.pointerId);
    const point = toScene(event);

    if (tool !== "select") {
      collectSnapLines([]);
      const start = snapPoint(point);
      setGesture({ kind: "draw", shape: tool, start, current: start });
      return;
    }

    const handle =
      event.target instanceof Element
        ? event.target.closest("[data-handle]")?.getAttribute("data-handle")
        : undefined;
    if (handle && startHandleGesture(handle, point)) {
      return;
    }

    const hit = readRef(event.target);
    const additive = event.shiftKey || selectSeveral;
    if (!hit || isHidden(hit) || isLocked(hit)) {
      setGesture({ kind: "marquee", start: point, current: point, additive });
      return;
    }
    const ref = resolveHit(hit, selection);
    const selected = selection.some((item) => flatNodeRefsEqual(item, ref));
    if (additive) {
      onSelect(
        selected
          ? selection.filter((item) => !flatNodeRefsEqual(item, ref))
          : [...selection.filter((item) => !isSameOrInside(item, ref)), ref],
      );
      return;
    }
    const refs = selected ? selection : [ref];
    if (!selected) {
      onSelect(refs);
    }
    const bounds = nodesBounds(displayScene, refs);
    if (bounds && !refs.some(isLocked)) {
      collectSnapLines(refs);
      const base = history.beginGesture();
      setGesture({ kind: "move", base, refs, start: point, bounds, started: false });
    }
  }

  function startHandleGesture(handle: string, point: FlatPoint) {
    const ref = selection[0];
    if (handle === "rotate") {
      const bounds = nodesBounds(displayScene, selection);
      if (!bounds) {
        return false;
      }
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      setGesture({
        kind: "rotate",
        base: history.beginGesture(),
        refs: selection,
        center,
        startAngle: angleTo(center, point),
      });
      return true;
    }
    const frame = ref && nodeFrame(displayScene, ref);
    if (!ref || !frame) {
      return false;
    }
    collectSnapLines([ref]);
    const inverse = invertMatrix(frame.matrix);
    if (handle === "start" || handle === "end") {
      const shape = getFlatNode(displayScene, ref);
      if (shape?.kind !== "line") {
        return false;
      }
      const local =
        handle === "start" ? { x: shape.x1, y: shape.y1 } : { x: shape.x2, y: shape.y2 };
      const placed = applyMatrix(frame.matrix, local);
      setGesture({
        kind: "line-end",
        base: history.beginGesture(),
        ref,
        inverse,
        end: handle,
        grab: { x: point.x - placed.x, y: point.y - placed.y },
      });
      return true;
    }
    const { box } = frame;
    const west = handle.endsWith("w");
    const north = handle.startsWith("n");
    const corner = {
      x: west ? box.x : box.x + box.width,
      y: north ? box.y : box.y + box.height,
    };
    const placed = applyMatrix(frame.matrix, corner);
    setGesture({
      kind: "resize",
      base: history.beginGesture(),
      ref,
      inverse,
      corner,
      anchor: { x: west ? box.x + box.width : box.x, y: north ? box.y + box.height : box.y },
      grab: { x: point.x - placed.x, y: point.y - placed.y },
    });
    return true;
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const active = gestureRef.current;
    if (!active) {
      return;
    }
    if (active.kind === "pan") {
      const scroller = scrollerRef.current!;
      scroller.scrollLeft = active.left - (event.clientX - active.clientX);
      scroller.scrollTop = active.top - (event.clientY - active.clientY);
      return;
    }

    const point = toScene(event);
    switch (active.kind) {
      case "marquee":
        setGesture({ ...active, current: point });
        return;
      case "draw": {
        const current = snapPoint(point);
        if (event.shiftKey) {
          const dx = current.x - active.start.x;
          const dy = current.y - active.start.y;
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          current.x = active.start.x + side * (dx < 0 ? -1 : 1);
          current.y = active.start.y + side * (dy < 0 ? -1 : 1);
        }
        setGesture({ ...active, current });
        return;
      }
      case "move": {
        let dx = point.x - active.start.x;
        let dy = point.y - active.start.y;
        if (!active.started) {
          if (Math.hypot(dx, dy) * scale < dragThreshold) {
            return;
          }
          active.started = true;
        }
        if (event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (snapEnabled) {
          const left = active.bounds.x + dx;
          const top = active.bounds.y + dy;
          const { width, height } = active.bounds;
          const { xs, ys } = snapLinesRef.current;
          const x = dx === 0 ? undefined : snapAxis([left, left + width / 2, left + width], xs);
          const y = dy === 0 ? undefined : snapAxis([top, top + height / 2, top + height], ys);
          dx += x?.offset ?? 0;
          dy += y?.offset ?? 0;
          setGuides({ x: x?.line, y: y?.line });
        }
        history.updateGesture(
          recording
            ? recordMove(active.base, active.refs, dx, dy, timeMs, lengthMs)
            : moveNodes(active.base, active.refs, dx, dy),
        );
        return;
      }
      case "resize": {
        const target = snapPoint({ x: point.x - active.grab.x, y: point.y - active.grab.y });
        const local = applyMatrix(active.inverse, target);
        const width = active.corner.x - active.anchor.x;
        const height = active.corner.y - active.anchor.y;
        const factor = (value: number, size: number) =>
          Math.abs(size) < 0.01 ? 1 : Math.max(value / size, 1 / Math.max(1, Math.abs(size)));
        let scaleX = factor(local.x - active.anchor.x, width);
        let scaleY = factor(local.y - active.anchor.y, height);
        if (event.shiftKey) {
          scaleX = Math.max(scaleX, scaleY);
          scaleY = scaleX;
        }
        history.updateGesture(resizeNode(active.base, active.ref, scaleX, scaleY, active.anchor));
        return;
      }
      case "line-end": {
        const target = snapPoint({ x: point.x - active.grab.x, y: point.y - active.grab.y });
        history.updateGesture(
          moveLineEnd(active.base, active.ref, active.end, applyMatrix(active.inverse, target)),
        );
        return;
      }
      case "rotate": {
        const step = event.shiftKey ? 15 : 1;
        const angle = angleTo(active.center, point) - active.startAngle;
        history.updateGesture(
          rotateNodes(active.base, active.refs, Math.round(angle / step) * step, active.center),
        );
      }
    }
  }

  function handlePointerUp() {
    const active = gestureRef.current;
    if (active?.kind === "marquee") {
      const area = boundsOfPoints([active.start, active.current])!;
      const isClick = Math.hypot(area.width, area.height) * scale < dragThreshold;
      const matches = isClick
        ? []
        : siblingRefs().filter((ref) => {
            const bounds = nodeFrame(displayScene, ref)?.bounds;
            return (
              bounds &&
              !isHidden(ref) &&
              !isLocked(ref) &&
              bounds.x <= area.x + area.width &&
              bounds.x + bounds.width >= area.x &&
              bounds.y <= area.y + area.height &&
              bounds.y + bounds.height >= area.y
            );
          });
      if (!active.additive) {
        onSelect(matches);
      } else if (matches.length > 0) {
        onSelect([
          ...selection.filter((ref) => !matches.some((match) => isSameOrInside(match, ref))),
          ...matches,
        ]);
      }
    }
    if (active?.kind === "draw") {
      const { start, current } = active;
      const isClick = Math.hypot(current.x - start.x, current.y - start.y) * scale < dragThreshold;
      if (isClick) placeAt(active.shape, start);
      else onCreate(active.shape, start, current);
    }
    finish();
  }

  function handlePointerCancel() {
    history.cancelGesture();
    finish();
  }

  function placeAt(kind: FlatPrimitiveKind, center: FlatPoint) {
    const { width, height } = defaultSizes[kind];
    const unit = Math.min(1, viewBox.width / 480, viewBox.height / 280);
    onCreate(
      kind,
      { x: center.x - (width * unit) / 2, y: center.y - (height * unit) / 2 },
      { x: center.x + (width * unit) / 2, y: center.y + (height * unit) / 2 },
    );
  }

  function handleDoubleClick(event: React.MouseEvent) {
    // Pointer capture retargets the click, so look up what is really under the pointer.
    const hit = readRef(document.elementFromPoint(event.clientX, event.clientY));
    const outer = hit && selection.find((ref) => isSameOrInside(ref, hit));
    if (hit && outer && hit.path.length > outer.path.length && !isLocked(hit)) {
      onSelect([{ ...hit, path: hit.path.slice(0, outer.path.length + 1) }]);
    }
  }

  const single = selection.length === 1 ? selection[0] : undefined;
  const frames = selection.flatMap((ref) => nodeFrame(displayScene, ref) ?? []);
  const showHandles = editable && !recording && !playing && gesture?.kind !== "move";
  const marquee =
    gesture?.kind === "marquee" ? boundsOfPoints([gesture.start, gesture.current]) : undefined;

  return (
    <div
      ref={scrollerRef}
      className="w-full overflow-auto overscroll-contain rounded-lg border border-border bg-muted/40"
      style={{ height: Math.ceil(scene.height * fitZoom) + 34 }}
    >
      <div
        ref={surfaceRef}
        role="application"
        aria-label="Drawing canvas"
        aria-describedby={hintId}
        tabIndex={0}
        data-tool={tool}
        className={cn(
          "grid min-h-full w-max min-w-full select-none place-items-center p-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          tool === "hand"
            ? gesture?.kind === "pan"
              ? "cursor-grabbing"
              : "cursor-grab"
            : tool === "select"
              ? "cursor-default"
              : "cursor-crosshair",
        )}
        style={{
          touchAction: readOnly || tool === "select" || tool === "hand" ? "pan-x pan-y" : "none",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onDoubleClick={handleDoubleClick}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) {
            return;
          }
          if (event.key === "Enter" && tool !== "select" && tool !== "hand" && !readOnly) {
            event.preventDefault();
            placeAt(tool, {
              x: viewBox.minX + viewBox.width / 2,
              y: viewBox.minY + viewBox.height / 2,
            });
          }
        }}
      >
        <div
          className="relative shadow-md"
          style={{
            width: scene.width * zoom,
            height: scene.height * zoom,
            background: scene.background ?? "#ffffff",
          }}
        >
          <FlatScene
            scene={renderedScene}
            width={scene.width * zoom}
            height={scene.height * zoom}
            style={{ display: "block" }}
            getShapeProps={({ ref }) => ({
              "data-flat-node-ref": toFlatNodeRefKey(ref),
              style: isHidden(ref)
                ? { display: "none" }
                : tool === "select" && !readOnly && !isLocked(ref)
                  ? { cursor: "move", touchAction: "none" }
                  : undefined,
            })}
          />
          <svg
            ref={overlayRef}
            className="pointer-events-none absolute inset-0 overflow-visible"
            width={scene.width * zoom}
            height={scene.height * zoom}
            viewBox={viewBox.value}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            {guides.x === undefined ? null : (
              <line
                data-guide="vertical"
                x1={guides.x}
                x2={guides.x}
                y1={viewBox.minY}
                y2={viewBox.minY + viewBox.height}
                stroke="#db2777"
                strokeWidth={1.5 / scale}
              />
            )}
            {guides.y === undefined ? null : (
              <line
                data-guide="horizontal"
                x1={viewBox.minX}
                x2={viewBox.minX + viewBox.width}
                y1={guides.y}
                y2={guides.y}
                stroke="#db2777"
                strokeWidth={1.5 / scale}
              />
            )}
            {playing
              ? null
              : frames.map(({ box, matrix }, index) => (
                  <polygon
                    key={index}
                    data-selection-outline=""
                    points={cornersOf(box, matrix)
                      .map((point) => `${point.x},${point.y}`)
                      .join(" ")}
                    fill="none"
                    stroke={recording ? "#dc2626" : accent}
                    strokeWidth={1.5 / scale}
                  />
                ))}
            {showHandles && frames.length > 0 ? (
              <SelectionHandles
                scene={displayScene}
                single={single}
                frames={frames}
                scale={scale}
                minY={viewBox.minY}
              />
            ) : null}
            {marquee ? (
              <rect
                {...marquee}
                fill={accent}
                fillOpacity={0.1}
                stroke={accent}
                strokeWidth={1 / scale}
                strokeDasharray={`${4 / scale} ${3 / scale}`}
              />
            ) : null}
          </svg>
        </div>
      </div>
    </div>
  );
}

function cornersOf(box: FlatBounds, matrix: Matrix) {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ].map((point) => applyMatrix(matrix, point));
}

function SelectionHandles({
  scene,
  single,
  frames,
  scale,
  minY,
}: {
  scene: FlatDesignScene;
  single: FlatNodeRef | undefined;
  frames: ReadonlyArray<{ box: FlatBounds; matrix: Matrix; bounds: FlatBounds }>;
  scale: number;
  minY: number;
}) {
  const shape = single ? getFlatNode(scene, single) : undefined;
  const corners =
    single && frames[0]
      ? cornersOf(frames[0].box, frames[0].matrix)
      : cornersOf(
          boundsOfPoints(frames.flatMap(({ box, matrix }) => cornersOf(box, matrix)))!,
          identityMatrix,
        );
  const center = {
    x: (corners[0]!.x + corners[2]!.x) / 2,
    y: (corners[0]!.y + corners[2]!.y) / 2,
  };
  const push = (point: FlatPoint, pixels: number) => {
    const distance = Math.hypot(point.x - center.x, point.y - center.y) || 1;
    return {
      x: point.x + ((point.x - center.x) / distance) * (pixels / scale),
      y: point.y + ((point.y - center.y) / distance) * (pixels / scale),
    };
  };
  const middle = (left: FlatPoint, right: FlatPoint) => ({
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  });

  if (shape?.kind === "line" && frames[0]) {
    const { matrix } = frames[0];
    return (
      <>
        {(["start", "end"] as const).map((end) => (
          <Handle
            key={end}
            name={end}
            scale={scale}
            cursor="move"
            point={applyMatrix(
              matrix,
              end === "start" ? { x: shape.x1, y: shape.y1 } : { x: shape.x2, y: shape.y2 },
            )}
          />
        ))}
      </>
    );
  }

  const width = Math.hypot(corners[1]!.x - corners[0]!.x, corners[1]!.y - corners[0]!.y);
  const height = Math.hypot(corners[3]!.x - corners[0]!.x, corners[3]!.y - corners[0]!.y);
  // Four touch-sized handles would cover a small shape and leave nothing to drag.
  const small = Math.min(width, height) * scale < 56;
  const names: Corner[] = ["nw", "ne", "se", "sw"];
  const top = push(middle(corners[0]!, corners[1]!), 30);
  const stem = middle(corners[0]!, corners[1]!);
  const below = top.y < minY - 8 / scale;
  const rotatePoint = below ? push(middle(corners[2]!, corners[3]!), 30) : top;
  const rotateStem = below ? middle(corners[2]!, corners[3]!) : stem;

  return (
    <>
      <line
        x1={rotateStem.x}
        y1={rotateStem.y}
        x2={rotatePoint.x}
        y2={rotatePoint.y}
        stroke={accent}
        strokeWidth={1.5 / scale}
      />
      <Handle name="rotate" round point={rotatePoint} scale={scale} cursor="grab" />
      {single
        ? names.map((name, index) =>
            small && name !== "se" ? null : (
              <Handle
                key={name}
                name={name}
                point={push(corners[index]!, small ? 10 : 2)}
                scale={scale}
                cursor={name === "nw" || name === "se" ? "nwse-resize" : "nesw-resize"}
              />
            ),
          )
        : null}
    </>
  );
}

function Handle({
  name,
  point,
  scale,
  cursor,
  round = false,
}: {
  name: string;
  point: FlatPoint;
  scale: number;
  cursor: string;
  round?: boolean;
}) {
  const size = 11 / scale;
  return (
    <g data-handle={name} className="pointer-events-auto" style={{ cursor, touchAction: "none" }}>
      <circle cx={point.x} cy={point.y} r={20 / scale} fill="transparent" />
      <rect
        x={point.x - size / 2}
        y={point.y - size / 2}
        width={size}
        height={size}
        rx={round ? size / 2 : 2 / scale}
        fill="#ffffff"
        stroke={accent}
        strokeWidth={2 / scale}
      />
    </g>
  );
}

/** Turns a move into a keyframe at the playhead instead of a new resting position. */
export function recordMove(
  scene: FlatDesignScene,
  refs: readonly FlatNodeRef[],
  dx: number,
  dy: number,
  timeMs: number,
  lengthMs: number,
) {
  return refs.reduce((current, ref) => {
    const own = parseTransform(getFlatNode(scene, ref)?.transform) ?? identityMatrix;
    const delta = toLocalDelta(multiplyMatrix(parentMatrix(scene, ref), own), dx, dy);
    return updateFlatNode(current, ref, (shape) => {
      const motion = getTimeline(shape);
      const moment = motion ? timeInMotion(motion, sampleTime(timeMs, lengthMs)) : timeMs;
      const pose = motion ? samplePose(motion, moment) : { x: 0, y: 0 };
      return writeKeyframe(
        shape,
        Math.round(moment),
        { x: pose.x + delta.x, y: pose.y + delta.y },
        lengthMs,
      );
    });
  }, scene);
}
