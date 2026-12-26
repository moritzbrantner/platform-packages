import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Kbd,
  cn,
} from "@moritzbrantner/ui";

import { getFlatNode, insertFlatNode, listFlatNodes, updateFlatNode } from "./core";
import type { FlatSceneEditorFigureDefinition } from "./editor";
import {
  applyFlatEditorCommand,
  normalizeFlatNodeRefs,
  type FlatPoint,
  type FlatPrimitiveKind,
} from "./editor-commands";
import {
  createFlatBadgeFigure,
  createFlatCardFigure,
  createFlatCloudFigure,
  createFlatSparkleFigure,
  createFlatSunFigure,
} from "./figures";
import type { FlatDesignScene, FlatNodeRef } from "./scene-types";
import {
  WorkbenchCanvas,
  recordMove,
  type FlatViewBox,
  type WorkbenchTool,
} from "./workbench-canvas";
import { Icon, type WorkbenchIconName } from "./workbench-icons";
import { WorkbenchInspector } from "./workbench-inspector";
import { WorkbenchLayers } from "./workbench-layers";
import {
  arrangeNodes,
  createShapeInBox,
  haveSameParent,
  moveNodes,
  selectionKey,
  uniqueNodeId,
} from "./workbench-model";
import { sceneMotionLength } from "./workbench-motion";
import { useSceneHistory, type Playhead } from "./workbench-state";
import { WorkbenchTimeline } from "./workbench-timeline";

export type FlatDesignWorkbenchProps = {
  scene: FlatDesignScene;
  onSceneChange?: (scene: FlatDesignScene) => void;
  selectedNodeRef?: FlatNodeRef;
  onSelectedNodeChange?: (ref: FlatNodeRef | undefined) => void;
  readOnly?: boolean;
  className?: string;
  availableFigures?: FlatSceneEditorFigureDefinition[];
  showExportPanel?: boolean;
  gridSize?: number;
};

type ToolDefinition = {
  tool: WorkbenchTool;
  label: string;
  icon: WorkbenchIconName;
  shortcut: string;
};

const tools: ToolDefinition[] = [
  { tool: "select", label: "Select", icon: "select", shortcut: "V" },
  { tool: "hand", label: "Pan", icon: "hand", shortcut: "H" },
  { tool: "rect", label: "Rectangle", icon: "rect", shortcut: "R" },
  { tool: "circle", label: "Circle", icon: "circle", shortcut: "C" },
  { tool: "ellipse", label: "Ellipse", icon: "ellipse", shortcut: "E" },
  { tool: "line", label: "Line", icon: "line", shortcut: "L" },
  { tool: "polygon", label: "Triangle", icon: "polygon", shortcut: "T" },
  { tool: "path", label: "Blob", icon: "path", shortcut: "B" },
];

const shortcutGroups: Array<{ title: string; items: Array<[keys: string, action: string]> }> = [
  {
    title: "Tools",
    items: [
      ...tools.map(({ shortcut, label }): [string, string] => [shortcut, label]),
      ["Enter", "Place a shape in the middle of the page while the canvas has focus"],
      ["Esc", "Cancel a drag, go back to Select, then clear the selection"],
    ],
  },
  {
    title: "Selected shapes",
    items: [
      ["Arrow keys", "Move by 1 px"],
      ["Shift + Arrow keys", "Move by 10 px"],
      ["Delete", "Delete"],
      ["Ctrl + D", "Duplicate"],
      ["Ctrl + G", "Group"],
      ["Ctrl + Shift + G", "Ungroup"],
      ["]  or  [", "Bring forward or send backward"],
      ["Shift + ]  or  [", "Bring to front or send to back"],
      ["Ctrl + A", "Select everything"],
      ["Shift + click", "Add a shape to the selection or take it out"],
    ],
  },
  {
    title: "While dragging",
    items: [
      ["Shift", "Keep proportions, move in a straight line, or turn in steps of 15°"],
      ["Esc", "Put everything back"],
    ],
  },
  {
    title: "View and preview",
    items: [
      ["P", "Play or pause"],
      ["+  or  −", "Zoom in or out (also Ctrl + scroll)"],
      ["0", "Fit the page"],
      ["Ctrl + Z", "Undo"],
      ["Ctrl + Shift + Z", "Redo"],
      ["?", "Show this list"],
    ],
  },
];

const defaultFigures: FlatSceneEditorFigureDefinition[] = [
  { id: "cloud", label: "Cloud", create: ({ id, x, y }) => createFlatCloudFigure({ id, x, y }) },
  { id: "badge", label: "Badge", create: ({ id, x, y }) => createFlatBadgeFigure({ id, x, y }) },
  { id: "card", label: "Card", create: ({ id, x, y }) => createFlatCardFigure({ id, x, y }) },
  {
    id: "sparkle",
    label: "Sparkle",
    create: ({ id, x, y }) => createFlatSparkleFigure({ id, x, y }),
  },
  { id: "sun", label: "Sun", create: ({ id, x, y }) => createFlatSunFigure({ id, x, y }) },
];

const minZoom = 0.05;
const maxZoom = 16;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function getEffectiveFlatViewBox(scene: FlatDesignScene): FlatViewBox {
  const numbers = scene.viewBox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (
    numbers?.length === 4 &&
    numbers.every(Number.isFinite) &&
    numbers[2]! > 0 &&
    numbers[3]! > 0
  ) {
    return {
      minX: numbers[0]!,
      minY: numbers[1]!,
      width: numbers[2]!,
      height: numbers[3]!,
      value: `${numbers[0]} ${numbers[1]} ${numbers[2]} ${numbers[3]}`,
    };
  }
  return {
    minX: 0,
    minY: 0,
    width: scene.width,
    height: scene.height,
    value: `0 0 ${scene.width} ${scene.height}`,
  };
}

function oldToNewLayerIndex(length: number, source: number, target: number) {
  const order = Array.from({ length }, (_, index) => index);
  const [moved] = order.splice(source, 1);
  if (moved === undefined) {
    return new Map<number, number>();
  }
  order.splice(clamp(target, 0, order.length), 0, moved);
  return new Map(order.map((oldIndex, newIndex) => [oldIndex, newIndex]));
}

export function remapFlatLayerIndexSetForMove(
  current: ReadonlySet<number>,
  source: number,
  target: number,
  length: number,
) {
  const mapping = oldToNewLayerIndex(length, source, target);
  return new Set(
    [...current]
      .map((index) => mapping.get(index))
      .filter((index): index is number => index !== undefined),
  );
}

export function remapFlatLayerIndexSetForDelete(current: ReadonlySet<number>, deleted: number) {
  return new Set(
    [...current]
      .filter((index) => index !== deleted)
      .map((index) => (index > deleted ? index - 1 : index)),
  );
}

function toggled<T>(current: ReadonlySet<T>, value: T) {
  const next = new Set(current);
  if (!next.delete(value)) next.add(value);
  return next;
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && target.type !== "range" && target.type !== "color") ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

type PanelName = "properties" | "animation" | "layers";

const panelLabels: Record<PanelName, string> = {
  properties: "Properties",
  animation: "Animation",
  layers: "Layers",
};

/** The editor without file handling. `fileActions` sit at the start of the top bar. */
export function FlatWorkbenchView({
  scene,
  onSceneChange,
  selectedNodeRef,
  onSelectedNodeChange,
  readOnly: requestedReadOnly = false,
  className,
  availableFigures = defaultFigures,
  gridSize = 8,
  playhead,
  fileActions,
}: FlatDesignWorkbenchProps & { playhead: Playhead; fileActions?: ReactNode }) {
  const readOnly = requestedReadOnly || !onSceneChange;
  const rootRef = useRef<HTMLDivElement>(null);
  const panelIdPrefix = useId();
  const hintId = useId();
  const history = useSceneHistory(scene, onSceneChange, readOnly);
  const [selectedRefs, setSelectedRefs] = useState<readonly FlatNodeRef[]>(() =>
    selectedNodeRef ? [selectedNodeRef] : [],
  );
  const [tool, setTool] = useState<WorkbenchTool>("select");
  const [requestedZoom, setRequestedZoom] = useState<number>();
  const [fitZoom, setFitZoom] = useState(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [selectSeveral, setSelectSeveral] = useState(false);
  const [recording, setRecording] = useState(false);
  const [hiddenLayers, setHiddenLayers] = useState<ReadonlySet<number>>(() => new Set());
  const [lockedLayers, setLockedLayers] = useState<ReadonlySet<number>>(() => new Set());
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [lockedIds, setLockedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [panel, setPanel] = useState<PanelName>("properties");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notice, setNotice] = useState<string>();

  const viewBox = useMemo(() => getEffectiveFlatViewBox(scene), [scene]);
  const lengthMs = useMemo(() => sceneMotionLength(scene), [scene]);
  const selection = useMemo(
    () => selectedRefs.filter((ref) => Boolean(getFlatNode(scene, ref))),
    [scene, selectedRefs],
  );
  const zoom = requestedZoom ?? fitZoom;

  const idsAlong = (ref: FlatNodeRef) =>
    ref.path.flatMap(
      (_, depth) => getFlatNode(scene, { ...ref, path: ref.path.slice(0, depth + 1) })?.id ?? [],
    );
  const isHidden = (ref: FlatNodeRef) =>
    hiddenLayers.has(ref.layerIndex) ||
    (hiddenIds.size > 0 && idsAlong(ref).some((id) => hiddenIds.has(id)));
  const isLocked = (ref: FlatNodeRef) =>
    lockedLayers.has(ref.layerIndex) ||
    (lockedIds.size > 0 && idsAlong(ref).some((id) => lockedIds.has(id)));

  const locked = selection.some(isLocked);
  const editable = !readOnly && !locked;
  const primaryRef = selection.at(-1);
  const primaryShape = primaryRef ? getFlatNode(scene, primaryRef) : undefined;
  const insertionLayer = Math.min(
    primaryRef?.layerIndex ?? scene.layers.length - 1,
    scene.layers.length - 1,
  );
  const canGroup = editable && selection.length > 1 && haveSameParent(selection);
  const canArrange = editable && haveSameParent(selection);

  useEffect(() => playhead.setLength(lengthMs), [lengthMs, playhead]);

  useEffect(() => {
    if (selectedNodeRef) {
      setSelectedRefs([selectedNodeRef]);
    }
  }, [selectedNodeRef]);

  useEffect(() => {
    if (selection.length !== selectedRefs.length) {
      setSelectedRefs(selection);
      onSelectedNodeChange?.(selection.at(-1));
    }
  }, [onSelectedNodeChange, selectedRefs, selection]);

  function select(refs: readonly FlatNodeRef[]) {
    const next = normalizeFlatNodeRefs(refs);
    setSelectedRefs(next);
    setNotice(undefined);
    onSelectedNodeChange?.(next.at(-1));
  }

  function chooseTool(next: WorkbenchTool) {
    setTool(next);
    setNotice(undefined);
    if (next !== "select" && next !== "hand") {
      setRecording(false);
    }
  }

  const zoomBy = useCallback(
    (factor: number) =>
      setRequestedZoom((current) => clamp((current ?? fitZoom) * factor, minZoom, maxZoom)),
    [fitZoom],
  );

  function insertionBlocked() {
    if (readOnly) {
      return true;
    }
    const blocked = hiddenLayers.has(insertionLayer)
      ? "hidden"
      : lockedLayers.has(insertionLayer)
        ? "locked"
        : undefined;
    if (blocked) {
      const name = scene.layers[insertionLayer]?.id || `Layer ${insertionLayer + 1}`;
      setNotice(`Layer “${name}” is ${blocked}, so nothing was added. Change that under Layers.`);
    }
    return Boolean(blocked);
  }

  function insert(name: string, create: (id: string) => Parameters<typeof insertFlatNode>[2]) {
    if (insertionBlocked()) {
      return;
    }
    const latest = history.current.current;
    const index = latest.layers[insertionLayer]?.shapes.length ?? 0;
    const id = uniqueNodeId(latest, name);
    history.commit(insertFlatNode(latest, { layerIndex: insertionLayer, index }, create(id)));
    setTool("select");
    select([{ layerIndex: insertionLayer, path: [index] }]);
  }

  function createShape(kind: FlatPrimitiveKind, start: FlatPoint, end: FlatPoint) {
    const name = tools.find((item) => item.tool === kind)?.label ?? kind;
    insert(name, (id) => createShapeInBox(kind, id, start, end));
  }

  function insertFigure(figure: FlatSceneEditorFigureDefinition) {
    const sequence = listFlatNodes(scene).length;
    const offset = (sequence % 5) * 18;
    insert(figure.id, (id) =>
      figure.create({
        id,
        scene,
        sequence,
        x: viewBox.minX + Math.round(viewBox.width * 0.45) + offset,
        y: viewBox.minY + Math.round(viewBox.height * 0.4) + offset,
      }),
    );
  }

  function remove() {
    history.commit(applyFlatEditorCommand(scene, { kind: "delete", refs: [...selection] }));
    select([]);
  }

  function duplicate() {
    const idsBefore = new Set(listFlatNodes(scene).map((node) => node.id));
    const next = applyFlatEditorCommand(scene, { kind: "duplicate", refs: [...selection] });
    history.commit(next);
    const depth = primaryRef?.path.length;
    const copies = listFlatNodes(next).filter(
      (node) => node.id && !idsBefore.has(node.id) && node.ref.path.length === depth,
    );
    if (copies.length > 0) {
      select(copies.map((node) => node.ref));
    }
  }

  function group() {
    const id = uniqueNodeId(scene, "group");
    const next = applyFlatEditorCommand(scene, { kind: "group", refs: [...selection], id });
    history.commit(next);
    const ref = listFlatNodes(next).find((node) => node.id === id)?.ref;
    select(ref ? [ref] : []);
  }

  function ungroup() {
    if (primaryRef && primaryShape?.kind === "group") {
      // Ungrouping keeps the members where they are, so pass the group's placement on to them.
      const { transform, children } = primaryShape;
      const placed = transform
        ? updateFlatNode(scene, primaryRef, (shape) =>
            shape.kind === "group"
              ? {
                  ...shape,
                  children: children.map((child) => ({
                    ...child,
                    transform: [transform, child.transform].filter(Boolean).join(" "),
                  })),
                }
              : shape,
          )
        : scene;
      history.commit(applyFlatEditorCommand(placed, { kind: "ungroup", ref: primaryRef }));
      const parentPath = primaryRef.path.slice(0, -1);
      const first = primaryRef.path.at(-1)!;
      select(
        children.map((_, index) => ({
          layerIndex: primaryRef.layerIndex,
          path: [...parentPath, first + index],
        })),
      );
    }
  }

  function arrange(direction: Parameters<typeof arrangeNodes>[2]) {
    const next = arrangeNodes(scene, selection, direction);
    if (next.scene !== scene) {
      history.commit(next.scene);
      select(next.refs);
    }
  }

  function toggleNode(kind: "hidden" | "locked", ref: FlatNodeRef) {
    let id = getFlatNode(scene, ref)?.id;
    if (!id) {
      // The setting is remembered by name, so an unnamed shape gets one first.
      id = uniqueNodeId(scene, getFlatNode(scene, ref)?.kind ?? "shape");
      const newId = id;
      history.commit(updateFlatNode(scene, ref, (shape) => ({ ...shape, id: newId })));
    }
    const nodeId = id;
    (kind === "hidden" ? setHiddenIds : setLockedIds)((current) => toggled(current, nodeId));
  }

  function moveLayer(source: number, target: number) {
    const { length } = scene.layers;
    const mapping = oldToNewLayerIndex(length, source, target);
    const remap = (current: ReadonlySet<number>) =>
      remapFlatLayerIndexSetForMove(current, source, target, length);
    setHiddenLayers(remap);
    setLockedLayers(remap);
    history.commit(
      applyFlatEditorCommand(scene, { kind: "move-layer", layerIndex: source, toIndex: target }),
    );
    select(
      selection.map((ref) => ({
        ...ref,
        layerIndex: mapping.get(ref.layerIndex) ?? ref.layerIndex,
      })),
    );
  }

  function deleteLayer(layerIndex: number) {
    setHiddenLayers((current) => remapFlatLayerIndexSetForDelete(current, layerIndex));
    setLockedLayers((current) => remapFlatLayerIndexSetForDelete(current, layerIndex));
    history.commit(applyFlatEditorCommand(scene, { kind: "delete-layer", layerIndex }));
    select(
      selection
        .filter((ref) => ref.layerIndex !== layerIndex)
        .map((ref) => ({
          ...ref,
          layerIndex: ref.layerIndex > layerIndex ? ref.layerIndex - 1 : ref.layerIndex,
        })),
    );
  }

  function moveToLayer(layerIndex: number) {
    if (!scene.layers[layerIndex] || lockedLayers.has(layerIndex)) {
      return;
    }
    const refs = selection.filter((ref) => ref.layerIndex !== layerIndex);
    const next = applyFlatEditorCommand(scene, { kind: "move-to-layer", refs, layerIndex });
    history.commit(next);
    const count = next.layers[layerIndex]!.shapes.length;
    select(refs.map((_, index) => ({ layerIndex, path: [count - refs.length + index] })));
  }

  function handleShortcut(event: KeyboardEvent) {
    const modifier = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (event.altKey) {
      return false;
    }
    if (modifier) {
      if (key === "z") {
        if (event.shiftKey) history.redo();
        else history.undo();
        return true;
      }
      if (key === "y") {
        history.redo();
        return true;
      }
      if (key === "a") {
        select(
          listFlatNodes(scene)
            .filter((node) => node.depth === 0 && !isHidden(node.ref) && !isLocked(node.ref))
            .map((node) => node.ref),
        );
        return true;
      }
      if (key === "d" && editable && selection.length > 0) {
        duplicate();
        return true;
      }
      if (key === "g") {
        if (event.shiftKey && editable) ungroup();
        else if (!event.shiftKey && canGroup) group();
        return true;
      }
      return false;
    }

    if (event.key === "Escape") {
      if (tool !== "select") chooseTool("select");
      else if (selection.length > 0) select([]);
      else return false;
      return true;
    }
    if (event.key === "?") {
      setShortcutsOpen(true);
      return true;
    }
    if (key === "p") {
      if (playhead.getSnapshot().playing) playhead.pause();
      else playhead.play();
      return true;
    }
    if (key === "+" || key === "=" || key === "-") {
      zoomBy(key === "-" ? 1 / 1.25 : 1.25);
      return true;
    }
    if (key === "0") {
      setRequestedZoom(undefined);
      return true;
    }
    const nextTool = event.shiftKey
      ? undefined
      : tools.find((item) => item.shortcut.toLowerCase() === key);
    if (nextTool && (!readOnly || nextTool.tool === "hand")) {
      chooseTool(nextTool.tool);
      rootRef.current?.querySelector<HTMLElement>('[role="application"]')?.focus();
      return true;
    }
    if (!editable || selection.length === 0) {
      return false;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      remove();
      return true;
    }
    if (event.code === "BracketRight" || key === "]") {
      arrange(event.shiftKey ? "front" : "forward");
      return true;
    }
    if (event.code === "BracketLeft" || key === "[") {
      arrange(event.shiftKey ? "back" : "backward");
      return true;
    }
    const step = event.shiftKey ? 10 : 1;
    const direction = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key];
    if (direction) {
      const [dx = 0, dy = 0] = direction;
      const { timeMs } = playhead.getSnapshot();
      playhead.pause();
      history.edit(`nudge:${selectionKey(selection)}`, (_, latest) =>
        recording
          ? recordMove(latest, selection, dx, dy, timeMs, lengthMs)
          : moveNodes(latest, selection, dx, dy),
      );
      return true;
    }
    return false;
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const { target } = event;
      const inside =
        target === document.body ||
        (target instanceof Node && Boolean(rootRef.current?.contains(target)));
      if (event.defaultPrevented || !inside || isTypingTarget(target)) {
        return;
      }
      // The playhead slider uses the arrow keys itself.
      if (target instanceof HTMLInputElement && /^(Arrow|Page|Home|End)/.test(event.key)) {
        return;
      }
      if (handleShortcut(event)) {
        event.preventDefault();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  function handleTabKeys(event: ReactKeyboardEvent) {
    const names = Object.keys(panelLabels) as PanelName[];
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      event.stopPropagation();
      const next = names[(names.indexOf(panel) + step + names.length) % names.length]!;
      setPanel(next);
      document.getElementById(`${panelIdPrefix}-${next}-tab`)?.focus();
    }
  }

  const activeTool = tools.find((item) => item.tool === tool)!;
  const hint =
    notice ??
    (readOnly
      ? "This drawing is view only."
      : tool === "hand"
        ? "Drag to move the view. Zoom in first if the whole page is visible."
        : tool !== "select"
          ? `Drag on the canvas to draw. A click or Enter places a ${activeTool.label.toLowerCase()}. Esc goes back to Select.`
          : selection.length > 0
            ? locked
              ? "This is locked. Unlock it under Layers to change it."
              : recording
                ? "Recording: dragging now sets a keyframe at the playhead."
                : "Drag to move. Square handles resize, the round one turns."
            : "Click a shape to select it, or drag around several. Double-click opens a group.");

  function panelProps(name: PanelName) {
    return {
      id: `${panelIdPrefix}-${name}`,
      className: cn(
        "min-w-0 rounded-xl border border-border/60 bg-background/70 p-3",
        panel !== name && "max-lg:hidden",
      ),
    };
  }

  const actionButton = "min-h-10 gap-1.5 px-2.5";

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex min-w-0 flex-col gap-3 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)_16.5rem] lg:items-start",
        className,
      )}
    >
      <div
        role="toolbar"
        aria-label="File, history and view"
        className="flex flex-wrap items-center gap-1.5 lg:col-span-3"
      >
        {fileActions}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={actionButton}
          disabled={!history.canUndo}
          onClick={history.undo}
          aria-label="Undo"
          title="Undo (Ctrl + Z)"
        >
          <Icon name="undo" />
          <span className="max-sm:hidden">Undo</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={actionButton}
          disabled={!history.canRedo}
          onClick={history.redo}
          aria-label="Redo"
          title="Redo (Ctrl + Shift + Z)"
        >
          <Icon name="redo" />
          <span className="max-sm:hidden">Redo</span>
        </Button>
        <div className="flex items-center gap-1.5 lg:ml-auto" role="group" aria-label="Zoom">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="size-10 p-0"
            aria-label="Zoom out"
            onClick={() => zoomBy(1 / 1.25)}
          >
            −
          </Button>
          <span className="w-12 text-center text-sm tabular-nums" aria-label="Zoom level">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="size-10 p-0"
            aria-label="Zoom in"
            onClick={() => zoomBy(1.25)}
          >
            +
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={actionButton}
            disabled={requestedZoom === undefined}
            onClick={() => setRequestedZoom(undefined)}
          >
            <Icon name="fit" />
            Fit
          </Button>
        </div>
        <Button
          type="button"
          size="sm"
          variant={snapEnabled ? "secondary" : "outline"}
          className={actionButton}
          aria-pressed={snapEnabled}
          title={`Line shapes up with each other and with a ${gridSize} px grid`}
          onClick={() => setSnapEnabled((value) => !value)}
        >
          Snap {snapEnabled ? "on" : "off"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={cn(actionButton, "max-sm:hidden")}
          onClick={() => setShortcutsOpen(true)}
        >
          Shortcuts
        </Button>
      </div>

      <div className="min-w-0 space-y-2 max-lg:sticky max-lg:top-0 max-lg:z-20 max-lg:bg-background max-lg:pb-2 lg:col-start-2 lg:row-start-2">
        <div
          role="toolbar"
          aria-label="Drawing tools"
          className="grid grid-cols-4 gap-1 rounded-xl border border-border/60 bg-background/80 p-1 sm:grid-cols-8 lg:grid-cols-4 xl:grid-cols-8"
        >
          {tools.map((item) => {
            const active = item.tool === tool;
            return (
              <Button
                key={item.tool}
                type="button"
                size="sm"
                variant={active ? "default" : "ghost"}
                className="h-11 min-w-0 flex-col gap-0.5 px-1 text-xs shadow-none"
                aria-pressed={active}
                title={`${item.label} (${item.shortcut})`}
                disabled={readOnly && item.tool !== "select" && item.tool !== "hand"}
                onClick={() => chooseTool(item.tool)}
              >
                <Icon name={item.icon} />
                {item.label}
              </Button>
            );
          })}
        </div>
        <p id={hintId} role="status" className="px-1 text-xs text-muted-foreground">
          {hint}
        </p>
        <WorkbenchCanvas
          scene={scene}
          viewBox={viewBox}
          history={history}
          playhead={playhead}
          lengthMs={lengthMs}
          selection={selection}
          onSelect={select}
          tool={tool}
          isHidden={isHidden}
          isLocked={isLocked}
          readOnly={readOnly}
          editable={editable}
          snapEnabled={snapEnabled}
          gridSize={gridSize}
          selectSeveral={selectSeveral}
          recording={recording}
          insertionLayer={insertionLayer}
          onCreate={createShape}
          zoom={zoom}
          fitZoom={fitZoom}
          onFitZoomChange={setFitZoom}
          onZoomBy={zoomBy}
          hintId={hintId}
        />
      </div>

      <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-3">
        <div
          role="toolbar"
          aria-label="Selected shapes"
          className="grid grid-cols-4 gap-1 sm:flex sm:flex-wrap"
        >
          <ActionButton
            icon="several"
            label="Select more"
            pressed={selectSeveral}
            onClick={() => {
              setSelectSeveral((value) => !value);
              chooseTool("select");
            }}
          />
          <ActionButton
            icon="duplicate"
            label="Duplicate"
            disabled={!editable || selection.length === 0}
            onClick={duplicate}
          />
          <ActionButton
            icon="delete"
            label="Delete"
            disabled={!editable || selection.length === 0}
            onClick={remove}
          />
          <ActionButton
            icon="forward"
            label="Forward"
            disabled={!canArrange}
            onClick={() => arrange("forward")}
          />
          <ActionButton
            icon="backward"
            label="Backward"
            disabled={!canArrange}
            onClick={() => arrange("backward")}
          />
          <ActionButton icon="group" label="Group" disabled={!canGroup} onClick={group} />
          <ActionButton
            icon="ungroup"
            label="Ungroup"
            disabled={!editable || selection.length !== 1 || primaryShape?.kind !== "group"}
            onClick={ungroup}
          />
        </div>
        {availableFigures.length > 0 ? (
          <div className="flex items-center gap-1 overflow-x-auto" aria-label="Ready-made figures">
            <span className="shrink-0 pl-1 pr-1 text-xs text-muted-foreground">Add a figure:</span>
            {availableFigures.map((figure) => {
              const label = figure.label.replace(/^Add\s+/i, "");
              return (
                <Button
                  key={figure.id}
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-10 shrink-0 px-2.5"
                  aria-label={`Add ${label}`}
                  disabled={readOnly}
                  onClick={() => insertFigure(figure)}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        ) : null}
        <div
          role="tablist"
          aria-label="Editor panels"
          className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 lg:hidden"
          onKeyDown={handleTabKeys}
        >
          {(Object.keys(panelLabels) as PanelName[]).map((name) => (
            <Button
              key={name}
              id={`${panelIdPrefix}-${name}-tab`}
              type="button"
              role="tab"
              size="sm"
              variant={panel === name ? "secondary" : "ghost"}
              className={cn("min-h-10 px-1", panel === name && "bg-background shadow-sm")}
              aria-selected={panel === name}
              aria-controls={`${panelIdPrefix}-${name}`}
              tabIndex={panel === name ? 0 : -1}
              onClick={() => setPanel(name)}
            >
              {panelLabels[name]}
            </Button>
          ))}
        </div>
        <section {...panelProps("animation")} aria-label="Animation">
          <h3 className="mb-2 text-sm font-semibold max-lg:hidden">Animation</h3>
          <WorkbenchTimeline
            scene={scene}
            history={history}
            playhead={playhead}
            lengthMs={lengthMs}
            selection={selection}
            onSelect={select}
            editable={editable}
            readOnly={readOnly}
            recording={recording}
            onRecordingChange={(next) => {
              setRecording(next);
              if (next) setTool("select");
            }}
          />
        </section>
      </div>

      <section
        {...panelProps("layers")}
        aria-label="Layers"
        className={cn(
          panelProps("layers").className,
          "lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:max-h-[56rem] lg:overflow-y-auto",
        )}
      >
        <h3 className="mb-1 text-sm font-semibold max-lg:hidden">Layers</h3>
        <WorkbenchLayers
          scene={scene}
          selection={selection}
          selectSeveral={selectSeveral}
          readOnly={readOnly}
          hiddenLayers={hiddenLayers}
          lockedLayers={lockedLayers}
          isHidden={isHidden}
          isLocked={isLocked}
          onSelect={select}
          onToggleLayer={(kind, layerIndex) =>
            (kind === "hidden" ? setHiddenLayers : setLockedLayers)((current) =>
              toggled(current, layerIndex),
            )
          }
          onToggleNode={toggleNode}
          onAddLayer={() => {
            const names = new Set(scene.layers.map((layer) => layer.id));
            let sequence = scene.layers.length + 1;
            while (names.has(`layer-${sequence}`)) sequence += 1;
            history.commit(
              applyFlatEditorCommand(scene, { kind: "add-layer", id: `layer-${sequence}` }),
            );
            select([]);
          }}
          onRenameLayer={(layerIndex, name) =>
            history.edit(`rename-layer-${layerIndex}`, (base) =>
              applyFlatEditorCommand(base, {
                kind: "rename-layer",
                layerIndex,
                id: name || undefined,
              }),
            )
          }
          onMoveLayer={moveLayer}
          onDeleteLayer={deleteLayer}
        />
      </section>

      <section
        {...panelProps("properties")}
        aria-label="Properties"
        className={cn(
          panelProps("properties").className,
          "lg:col-start-3 lg:row-span-2 lg:row-start-2 lg:max-h-[56rem] lg:overflow-y-auto",
        )}
      >
        <h3 className="mb-2 text-sm font-semibold max-lg:hidden">Properties</h3>
        <WorkbenchInspector
          scene={scene}
          history={history}
          selection={selection}
          editable={editable}
          readOnly={readOnly}
          locked={locked}
          isLayerLocked={(layerIndex) => lockedLayers.has(layerIndex)}
          onMoveToLayer={moveToLayer}
        />
      </section>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              They work while nothing is being typed. On a Mac, use Cmd instead of Ctrl.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {shortcutGroups.map((shortcutGroup) => (
              <section key={shortcutGroup.title}>
                <h3 className="mb-2 text-sm font-semibold">{shortcutGroup.title}</h3>
                <dl className="space-y-1.5 text-sm">
                  {shortcutGroup.items.map(([keys, action]) => (
                    <div key={keys} className="flex items-baseline justify-between gap-3">
                      <dt className="shrink-0">
                        <Kbd className="whitespace-pre">{keys}</Kbd>
                      </dt>
                      <dd className="text-right text-muted-foreground">{action}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionButton({
  icon,
  label,
  pressed,
  disabled,
  onClick,
}: {
  icon: WorkbenchIconName;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? "secondary" : "outline"}
      className="min-h-10 min-w-0 gap-1 px-2 text-xs max-sm:h-12 max-sm:flex-col max-sm:gap-0.5 max-sm:px-0.5"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
      <span className="truncate">{label}</span>
    </Button>
  );
}
