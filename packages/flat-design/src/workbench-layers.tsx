import { useState } from "react";

import { Button, Input, cn } from "@moritzbrantner/ui";

import { listFlatNodes } from "./core";
import { flatNodeRefsEqual, toFlatNodeRefKey } from "./editor-commands";
import type { FlatDesignScene, FlatNodeRef, FlatNodeSummary } from "./scene-types";
import { Icon, shapeIcon, type WorkbenchIconName } from "./workbench-icons";

export type WorkbenchLayersProps = {
  scene: FlatDesignScene;
  selection: readonly FlatNodeRef[];
  selectSeveral: boolean;
  readOnly: boolean;
  hiddenLayers: ReadonlySet<number>;
  lockedLayers: ReadonlySet<number>;
  isHidden: (ref: FlatNodeRef) => boolean;
  isLocked: (ref: FlatNodeRef) => boolean;
  onSelect: (refs: readonly FlatNodeRef[]) => void;
  onToggleLayer: (kind: "hidden" | "locked", layerIndex: number) => void;
  onToggleNode: (kind: "hidden" | "locked", ref: FlatNodeRef) => void;
  onAddLayer: () => void;
  onRenameLayer: (layerIndex: number, name: string) => void;
  onMoveLayer: (layerIndex: number, toIndex: number) => void;
  onDeleteLayer: (layerIndex: number) => void;
};

function IconToggle({
  icon,
  label,
  active,
  onClick,
}: {
  icon: WorkbenchIconName;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className={cn("size-10 shrink-0 p-0", active ? "text-foreground" : "text-muted-foreground")}
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
    </Button>
  );
}

export function WorkbenchLayers({
  scene,
  selection,
  selectSeveral,
  readOnly,
  hiddenLayers,
  lockedLayers,
  isHidden,
  isLocked,
  onSelect,
  onToggleLayer,
  onToggleNode,
  onAddLayer,
  onRenameLayer,
  onMoveLayer,
  onDeleteLayer,
}: WorkbenchLayersProps) {
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const [editedLayer, setEditedLayer] = useState<number>();
  const nodes = listFlatNodes(scene);

  /** Children of one parent, topmost first, the way they are stacked on the canvas. */
  function childrenOf(layerIndex: number, parentPath: readonly number[]) {
    return nodes
      .filter(
        ({ ref }) =>
          ref.layerIndex === layerIndex &&
          ref.path.length === parentPath.length + 1 &&
          parentPath.every((segment, index) => segment === ref.path[index]),
      )
      .reverse();
  }

  function renderNode(node: FlatNodeSummary) {
    const { ref } = node;
    const key = toFlatNodeRefKey(ref);
    const selected = selection.some((item) => flatNodeRefsEqual(item, ref));
    const holdsSelection = selection.some(
      (item) =>
        item.layerIndex === ref.layerIndex &&
        item.path.length > ref.path.length &&
        ref.path.every((segment, index) => segment === item.path[index]),
    );
    const open = openGroups.has(key) || holdsSelection;
    const hidden = isHidden(ref);
    const locked = isLocked(ref);
    return (
      <li key={key}>
        <div
          className={cn("flex items-center rounded-md", selected && "bg-accent")}
          style={{ paddingLeft: node.depth * 14 }}
        >
          {node.kind === "group" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-10 w-7 shrink-0 p-0"
              aria-expanded={open}
              aria-label={`Parts of ${node.label}`}
              onClick={() =>
                setOpenGroups((current) => {
                  const next = new Set(current);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                })
              }
            >
              <Icon name={open ? "open" : "closed"} />
            </Button>
          ) : (
            <span className="w-7 shrink-0" />
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={cn(
              "h-10 min-w-0 flex-1 justify-start gap-2 px-1 font-normal hover:bg-transparent",
              selected && "font-medium",
              hidden && "opacity-50",
            )}
            aria-pressed={selected}
            onClick={(event) => {
              if (event.shiftKey || event.ctrlKey || event.metaKey || selectSeveral) {
                onSelect(
                  selected
                    ? selection.filter((item) => !flatNodeRefsEqual(item, ref))
                    : [...selection, ref],
                );
              } else {
                onSelect([ref]);
              }
            }}
          >
            <Icon name={shapeIcon(node.kind)} />
            <span className="truncate">{node.label}</span>
          </Button>
          {node.depth === 0 ? (
            <>
              <IconToggle
                icon={hidden ? "hide" : "show"}
                label={hidden ? `Show ${node.label}` : `Hide ${node.label}`}
                active={hidden}
                onClick={() => onToggleNode("hidden", ref)}
              />
              <IconToggle
                icon={locked ? "lock" : "unlock"}
                label={locked ? `Unlock ${node.label}` : `Lock ${node.label}`}
                active={locked}
                onClick={() => onToggleNode("locked", ref)}
              />
            </>
          ) : null}
        </div>
        {node.kind === "group" && open ? (
          <ul>{childrenOf(ref.layerIndex, ref.path).map(renderNode)}</ul>
        ) : null}
      </li>
    );
  }

  const layerIndexes = scene.layers.map((_, index) => index).reverse();

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Top of the list is in front. Hiding and locking only help while you edit; hidden shapes are
        still in the saved file.
      </p>
      <ul className="space-y-3">
        {layerIndexes.map((layerIndex) => {
          const layer = scene.layers[layerIndex]!;
          const name = layer.id || `Layer ${layerIndex + 1}`;
          const hidden = hiddenLayers.has(layerIndex);
          const locked = lockedLayers.has(layerIndex);
          const editing = editedLayer === layerIndex;
          const children = childrenOf(layerIndex, []);
          return (
            <li
              key={layerIndex}
              draggable={!readOnly && !editing}
              onDragStart={(event) =>
                event.dataTransfer.setData("text/flat-layer-index", String(layerIndex))
              }
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const source = event.dataTransfer.getData("text/flat-layer-index");
                if (source !== "" && Number(source) !== layerIndex) {
                  onMoveLayer(Number(source), layerIndex);
                }
              }}
            >
              <div className="flex items-center border-b border-border">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-10 min-w-0 flex-1 justify-start gap-2 px-1 font-semibold"
                  aria-expanded={editing}
                  aria-label={`Layer ${name}: rename, reorder or delete`}
                  onClick={() => setEditedLayer(editing ? undefined : layerIndex)}
                >
                  <Icon name="layer" />
                  <span className="truncate">{name}</span>
                  <Icon
                    name={editing ? "open" : "closed"}
                    className="size-3 shrink-0 text-muted-foreground"
                  />
                </Button>
                <IconToggle
                  icon={hidden ? "hide" : "show"}
                  label={hidden ? `Show layer ${name}` : `Hide layer ${name}`}
                  active={hidden}
                  onClick={() => onToggleLayer("hidden", layerIndex)}
                />
                <IconToggle
                  icon={locked ? "lock" : "unlock"}
                  label={locked ? `Unlock layer ${name}` : `Lock layer ${name}`}
                  active={locked}
                  onClick={() => onToggleLayer("locked", layerIndex)}
                />
              </div>
              {editing ? (
                <div className="space-y-2 rounded-b-md bg-muted/50 p-2">
                  <Input
                    className="min-h-10"
                    aria-label={`Name of layer ${layerIndex + 1}`}
                    placeholder={`Layer ${layerIndex + 1}`}
                    value={layer.id ?? ""}
                    disabled={readOnly}
                    onChange={(event) => onRenameLayer(layerIndex, event.target.value)}
                  />
                  <div className="grid grid-cols-3 gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10"
                      disabled={readOnly || layerIndex === scene.layers.length - 1}
                      onClick={() => {
                        onMoveLayer(layerIndex, layerIndex + 1);
                        setEditedLayer(layerIndex + 1);
                      }}
                    >
                      Move up
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10"
                      disabled={readOnly || layerIndex === 0}
                      onClick={() => {
                        onMoveLayer(layerIndex, layerIndex - 1);
                        setEditedLayer(layerIndex - 1);
                      }}
                    >
                      Down
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10"
                      disabled={readOnly || scene.layers.length <= 1}
                      onClick={() => {
                        onDeleteLayer(layerIndex);
                        setEditedLayer(undefined);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ) : null}
              {children.length > 0 ? (
                <ul>{children.map(renderNode)}</ul>
              ) : (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  Empty. Pick a tool and draw to add a shape.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="min-h-10 w-full"
        disabled={readOnly}
        onClick={onAddLayer}
      >
        <Icon name="add" />
        Add layer
      </Button>
    </div>
  );
}
