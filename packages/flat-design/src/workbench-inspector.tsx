import { useId, useState, type ReactNode } from "react";

import {
  Button,
  Input,
  Label,
  NativeSelect,
  NativeSelectOption,
  NumericInput,
  type NumericInputProps,
} from "@moritzbrantner/ui";

import { getFlatNode, updateFlatNode, updateFlatSceneMetadata } from "./core";
import type { FlatDesignScene, FlatNodeRef, FlatShape } from "./scene-types";
import {
  listShapeColors,
  matrixRotation,
  matrixScale,
  moveNodes,
  nodeFrame,
  nodesBounds,
  replaceShapeColor,
  resizeNode,
  rotateNodes,
  selectionKey,
  uniqueNodeId,
} from "./workbench-model";
import type { SceneHistory } from "./workbench-state";

type NumberFieldProps = Omit<NumericInputProps, "value" | "onValueChange" | "id"> & {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
};

function tidy(value: number) {
  const rounded = Number(value.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function NumberField({ label, value, onValueChange, ...props }: NumberFieldProps) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <NumericInput
        {...props}
        id={id}
        value={tidy(value)}
        onValueChange={onValueChange}
        className="min-h-10"
      />
    </div>
  );
}

function toHex(color: string | undefined) {
  const value = color?.trim() ?? "";
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    return value.toLowerCase();
  }
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) {
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  }
  if (!value || value === "none" || value.startsWith("url(") || typeof document === "undefined") {
    return undefined;
  }
  // A canvas turns any CSS colour name or function into its hex code.
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    return undefined;
  }
  context.fillStyle = value;
  return /^#[0-9a-f]{6}$/.test(context.fillStyle) ? context.fillStyle : undefined;
}

function isColor(value: string) {
  return (
    value === "none" ||
    /^url\(#[^)]+\)$/.test(value) ||
    (typeof CSS === "undefined" || !CSS.supports
      ? toHex(value) !== undefined
      : CSS.supports("color", value))
  );
}

export function ColorField({
  label,
  value,
  fallback,
  allowNone = false,
  disabled,
  onChange,
}: {
  label: string;
  value: string | undefined;
  /** What the shape shows when it has no colour of its own. */
  fallback: string;
  allowNone?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  const text = draft ?? value ?? fallback;
  const invalid = draft !== undefined && !isColor(draft.trim());

  function commitDraft() {
    if (draft !== undefined && !invalid && draft.trim() !== value) {
      onChange(draft.trim());
    }
    setDraft(undefined);
  }

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: pick a colour`}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-border bg-background p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          value={toHex(value ?? fallback) ?? "#ffffff"}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <Input
          id={id}
          className="min-h-10 min-w-0 flex-1"
          value={text}
          disabled={disabled}
          spellCheck={false}
          aria-invalid={invalid || undefined}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitDraft();
            if (event.key === "Escape") setDraft(undefined);
          }}
        />
        {allowNone ? (
          <Button
            type="button"
            size="sm"
            variant={value === "none" ? "secondary" : "ghost"}
            className="min-h-10 px-2"
            disabled={disabled}
            aria-label={`No ${label.toLowerCase()}`}
            aria-pressed={value === "none"}
            onClick={() => onChange("none")}
          >
            None
          </Button>
        ) : null}
      </div>
      {invalid ? (
        <p className="text-xs text-destructive">
          Not a colour. Use a code like #2d7ff9 or a name like orange.
        </p>
      ) : null}
    </div>
  );
}

function NameField({
  shape,
  disabled,
  onRename,
}: {
  shape: FlatShape;
  disabled: boolean;
  onRename: (name: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  function commit() {
    const name = draft?.trim();
    if (name && name !== shape.id) onRename(name);
    setDraft(undefined);
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        Name
      </Label>
      <Input
        id={id}
        className="min-h-10"
        value={draft ?? shape.id ?? ""}
        placeholder="Unnamed"
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setDraft(undefined);
        }}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

export function WorkbenchInspector({
  scene,
  history,
  selection,
  editable,
  readOnly,
  locked,
  isLayerLocked,
  onMoveToLayer,
}: {
  scene: FlatDesignScene;
  history: SceneHistory;
  selection: readonly FlatNodeRef[];
  editable: boolean;
  readOnly: boolean;
  locked: boolean;
  isLayerLocked: (layerIndex: number) => boolean;
  onMoveToLayer: (layerIndex: number) => void;
}) {
  const layerSelectId = useId();
  const ref = selection.at(-1);
  const shape = ref ? getFlatNode(scene, ref) : undefined;
  const key = selectionKey(selection);
  const single = selection.length === 1;

  if (!ref || !shape) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Nothing selected. Click a shape to change its colour, size and position.
        </p>
        <Section title="Page">
          <ColorField
            key="page"
            label="Background"
            value={scene.background}
            fallback="none"
            allowNone
            disabled={readOnly}
            onChange={(background) =>
              history.edit("page-background", (base) =>
                updateFlatSceneMetadata(base, {
                  background: background === "none" ? undefined : background,
                }),
              )
            }
          />
          {scene.viewBox ? null : (
            <div className="grid grid-cols-2 gap-2">
              {(["width", "height"] as const).map((side) => (
                <NumberField
                  key={side}
                  label={side === "width" ? "Width" : "Height"}
                  unit="px"
                  min={16}
                  max={4_000}
                  step={10}
                  disabled={readOnly}
                  value={scene[side]}
                  onValueChange={(value) =>
                    history.edit(`page-${side}`, (base) =>
                      updateFlatSceneMetadata(base, { [side]: value }),
                    )
                  }
                />
              ))}
            </div>
          )}
        </Section>
      </div>
    );
  }

  const bounds = nodesBounds(scene, selection);
  const frame = nodeFrame(scene, ref);
  const scale = frame ? matrixScale(frame.matrix) : { x: 1, y: 1 };
  const width = frame ? frame.box.width * scale.x : 0;
  const height = frame ? frame.box.height * scale.y : 0;
  const rotation = frame ? matrixRotation(frame.matrix) : 0;
  const colors = shape.kind === "group" ? listShapeColors(shape) : [];

  function paint(field: string, patch: Partial<FlatShape>) {
    history.edit(`${field}:${key}`, (base) =>
      selection.reduce(
        (current, item) =>
          updateFlatNode(current, item, (target) => ({ ...target, ...patch }) as FlatShape),
        base,
      ),
    );
  }

  function moveTo(axis: "x" | "y", value: number) {
    history.edit(`move-${axis}:${key}`, (base) => {
      const from = nodesBounds(base, selection);
      if (!from) return base;
      return axis === "x"
        ? moveNodes(base, selection, value - from.x, 0)
        : moveNodes(base, selection, 0, value - from.y);
    });
  }

  function resizeTo(axis: "x" | "y", value: number) {
    history.edit(`size-${axis}:${key}`, (base) => {
      const from = nodeFrame(base, ref!);
      if (!from) return base;
      const size = axis === "x" ? from.box.width : from.box.height;
      const current = size * matrixScale(from.matrix)[axis];
      if (current < 0.01) return base;
      const factor = value / current;
      const anchor = { x: from.box.x, y: from.box.y };
      return shape!.kind === "circle"
        ? resizeNode(base, ref!, factor, factor, anchor)
        : resizeNode(base, ref!, axis === "x" ? factor : 1, axis === "y" ? factor : 1, anchor);
    });
  }

  return (
    <div className="space-y-5">
      {locked ? (
        <p className="text-sm text-muted-foreground">
          This is locked. Unlock it in the layer list to change it.
        </p>
      ) : null}
      {single ? (
        <NameField
          key={key}
          shape={shape}
          disabled={!editable}
          onRename={(name) =>
            history.commit(
              updateFlatNode(scene, ref, (target) => ({
                ...target,
                id: uniqueNodeId(scene, name, shape.id),
              })),
            )
          }
        />
      ) : (
        <p className="text-sm">{selection.length} shapes selected. Changes apply to all of them.</p>
      )}

      <Section title="Colour">
        {shape.kind === "group" && single ? (
          colors.length > 0 ? (
            colors
              .slice(0, 8)
              .map((color, index) => (
                <ColorField
                  key={`${key}-${index}`}
                  label={`Colour ${index + 1}`}
                  value={color}
                  fallback="#000000"
                  disabled={!editable}
                  onChange={(next) =>
                    history.edit(`group-colour-${index}:${key}`, (base) =>
                      updateFlatNode(base, ref, (target) => replaceShapeColor(target, color, next)),
                    )
                  }
                />
              ))
          ) : (
            <p className="text-xs text-muted-foreground">This group has no plain colours.</p>
          )
        ) : (
          <>
            {shape.kind === "line" ? null : (
              <ColorField
                key={`fill-${key}`}
                label="Fill"
                value={shape.fill}
                fallback="#000000"
                allowNone
                disabled={!editable}
                onChange={(fill) => paint("fill", { fill })}
              />
            )}
            <ColorField
              key={`stroke-${key}`}
              label="Stroke"
              value={shape.stroke}
              fallback="none"
              allowNone
              disabled={!editable}
              onChange={(stroke) =>
                paint("stroke", {
                  stroke,
                  // A new outline needs a width to be seen; SVG would draw a hairline.
                  strokeWidth: shape.strokeWidth ?? (stroke === "none" ? undefined : 3),
                })
              }
            />
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Opacity"
            unit="%"
            min={0}
            max={100}
            step={5}
            disabled={!editable}
            value={(shape.opacity ?? 1) * 100}
            onValueChange={(value) => paint("opacity", { opacity: value / 100 })}
          />
          {shape.stroke && shape.stroke !== "none" ? (
            <NumberField
              label="Stroke width"
              unit="px"
              min={0}
              max={200}
              disabled={!editable}
              value={shape.strokeWidth ?? 1}
              onValueChange={(strokeWidth) => paint("stroke-width", { strokeWidth })}
            />
          ) : null}
          {single && shape.kind === "rect" ? (
            <NumberField
              label="Corner radius"
              unit="px"
              min={0}
              max={Math.max(0, Math.min(shape.width, shape.height) / 2)}
              disabled={!editable}
              value={shape.rx ?? 0}
              onValueChange={(rx) => paint("radius", { rx, ry: undefined } as Partial<FlatShape>)}
            />
          ) : null}
        </div>
      </Section>

      <Section title="Position and size">
        {shape.motion ? (
          <p className="text-xs text-muted-foreground">
            Where the shape rests. Its movement is set under Animation.
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="X (from left)"
            unit="px"
            disabled={!editable}
            value={bounds?.x ?? 0}
            onValueChange={(value) => moveTo("x", value)}
          />
          <NumberField
            label="Y (from top)"
            unit="px"
            disabled={!editable}
            value={bounds?.y ?? 0}
            onValueChange={(value) => moveTo("y", value)}
          />
          {single ? (
            <>
              <NumberField
                label="Width"
                unit="px"
                min={1}
                disabled={!editable || width < 0.01}
                value={width}
                onValueChange={(value) => resizeTo("x", value)}
              />
              <NumberField
                label="Height"
                unit="px"
                min={1}
                disabled={!editable || height < 0.01}
                value={height}
                onValueChange={(value) => resizeTo("y", value)}
              />
              <NumberField
                label="Rotation"
                unit="°"
                min={-360}
                max={360}
                step={5}
                disabled={!editable}
                value={rotation}
                onValueChange={(value) =>
                  history.edit(`rotation:${key}`, (base) => {
                    const from = nodeFrame(base, ref);
                    if (!from) return base;
                    return rotateNodes(base, [ref], value - matrixRotation(from.matrix), {
                      x: from.bounds.x + from.bounds.width / 2,
                      y: from.bounds.y + from.bounds.height / 2,
                    });
                  })
                }
              />
            </>
          ) : null}
        </div>
        {scene.layers.length > 1 ? (
          <div className="space-y-1">
            <Label htmlFor={layerSelectId} className="text-xs">
              Move to layer
            </Label>
            <NativeSelect
              id={layerSelectId}
              className="w-full [&_select]:h-10"
              value={String(ref.layerIndex)}
              disabled={!editable}
              onChange={(event) => onMoveToLayer(Number(event.target.value))}
            >
              {scene.layers.map((layer, index) => (
                <NativeSelectOption
                  key={`${layer.id ?? "layer"}-${index}`}
                  value={String(index)}
                  disabled={isLayerLocked(index)}
                >
                  {layer.id || `Layer ${index + 1}`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ) : null}
      </Section>
    </div>
  );
}
