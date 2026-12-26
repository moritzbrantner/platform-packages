import { useId } from "react";

import { Button, Label, NativeSelect, NativeSelectOption, cn } from "@moritzbrantner/ui";

import { clearFlatNodeMotion, getFlatNode, listFlatNodes, updateFlatNode } from "./core";
import { flatNodeRefsEqual, toFlatNodeRefKey } from "./editor-commands";
import type { FlatBuiltInFigureAnimationPreset } from "./figures";
import type { FlatDesignScene, FlatMotionEasingPreset, FlatNodeRef } from "./scene-types";
import { Icon } from "./workbench-icons";
import { NumberField } from "./workbench-inspector";
import {
  applyPreset,
  findKeyframe,
  getTimeline,
  restPose,
  retimeMotion,
  samplePose,
  sampleTime,
  timeInMotion,
  updateTimeline,
  writeKeyframe,
  type Pose,
} from "./workbench-motion";
import { usePlayheadSnapshot, type Playhead, type SceneHistory } from "./workbench-state";

const presets: Array<{ preset: FlatBuiltInFigureAnimationPreset; label: string }> = [
  { preset: "bobbing", label: "Bob up and down" },
  { preset: "drift", label: "Drift sideways" },
  { preset: "float", label: "Float" },
  { preset: "pulse", label: "Pulse" },
  { preset: "pop", label: "Pop" },
  { preset: "sway", label: "Sway" },
  { preset: "spin", label: "Spin" },
  { preset: "blink", label: "Blink" },
];

const easings: Array<{ easing: FlatMotionEasingPreset; label: string }> = [
  { easing: "linear", label: "Even speed" },
  { easing: "ease-in-out", label: "Slow start and end" },
  { easing: "ease-in", label: "Slow start" },
  { easing: "ease-out", label: "Slow end" },
];

/** Room at both ends so that keyframes at the start and end stay on the track. */
const trackInset = 10;

export function formatSeconds(timeMs: number) {
  return (timeMs / 1_000).toFixed(2);
}

function trackPosition(timeMs: number, lengthMs: number) {
  const ratio = Math.min(1, timeMs / lengthMs);
  return `calc(${trackInset}px + (100% - ${trackInset * 2}px) * ${ratio})`;
}

export function WorkbenchTimeline({
  scene,
  history,
  playhead,
  lengthMs,
  selection,
  onSelect,
  editable,
  readOnly,
  recording,
  onRecordingChange,
}: {
  scene: FlatDesignScene;
  history: SceneHistory;
  playhead: Playhead;
  lengthMs: number;
  selection: readonly FlatNodeRef[];
  onSelect: (refs: readonly FlatNodeRef[]) => void;
  editable: boolean;
  readOnly: boolean;
  recording: boolean;
  onRecordingChange: (recording: boolean) => void;
}) {
  const { timeMs, playing } = usePlayheadSnapshot(playhead);
  const presetId = useId();
  const easingId = useId();
  const ref = selection.length === 1 ? selection[0] : undefined;
  const shape = ref ? getFlatNode(scene, ref) : undefined;
  const motion = getTimeline(shape);
  const selectedKey = ref ? toFlatNodeRefKey(ref) : "";
  const canEdit = editable && !playing;

  // The selected shape comes first so that its keyframes are visible in a long list.
  const tracks = listFlatNodes(scene).filter(
    (node) => node.hasMotion && !(ref && flatNodeRefsEqual(node.ref, ref)),
  );
  const selectedNode = ref && listFlatNodes(scene).find((node) => flatNodeRefsEqual(node.ref, ref));
  if (selectedNode) tracks.unshift(selectedNode);

  // Without a motion the first keyframe lands exactly where the playhead is.
  const moment = Math.round(motion ? timeInMotion(motion, sampleTime(timeMs, lengthMs)) : timeMs);
  const keyframeIndex = motion ? findKeyframe(motion, moment) : -1;
  const pose: Pose = motion
    ? samplePose(motion, moment)
    : { ...restPose, opacity: shape?.opacity ?? 1 };

  function setPose(channel: keyof Pose, value: number) {
    if (!ref) return;
    history.edit(`pose-${channel}-${moment}:${selectedKey}`, (base) =>
      updateFlatNode(base, ref, (target) =>
        writeKeyframe(target, moment, { [channel]: value }, lengthMs),
      ),
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="min-h-10 min-w-24"
          onClick={() => (playing ? playhead.pause() : playhead.play())}
        >
          <Icon name={playing ? "pause" : "play"} />
          {playing ? "Pause" : "Play"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="size-10 p-0"
          aria-label="Back to the start"
          title="Back to the start"
          onClick={() => playhead.seek(0)}
        >
          <Icon name="start" />
        </Button>
        <span className="text-sm tabular-nums">
          {formatSeconds(timeMs)} <span className="text-muted-foreground">of</span>{" "}
          {formatSeconds(lengthMs)} s
        </span>
        <Button
          type="button"
          size="sm"
          variant={recording ? "destructive" : "outline"}
          className="ml-auto min-h-10"
          aria-pressed={recording}
          disabled={readOnly}
          onClick={() => onRecordingChange(!recording)}
        >
          <Icon name="record" className="size-3 shrink-0" />
          {recording ? "Recording moves" : "Record moves"}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {recording
          ? "Recording: move the playhead, then drag a shape. Each move is saved as a keyframe at the playhead."
          : "To animate: select a shape, choose a ready-made motion below, or move the playhead and change a value. Then press Play."}
      </p>

      <div className="space-y-1">
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <span className="text-xs font-medium">Playhead</span>
          <input
            type="range"
            aria-label="Playhead"
            aria-valuetext={`${formatSeconds(timeMs)} seconds`}
            className="h-10 w-full cursor-pointer accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
            min={0}
            max={lengthMs}
            step={50}
            value={Math.round(timeMs)}
            onChange={(event) => playhead.seek(Number(event.target.value))}
          />
        </div>
        {tracks.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing in this drawing moves yet.</p>
        ) : (
          <ul className="max-h-40 overflow-y-auto">
            {tracks.map((node) => {
              const trackMotion = getTimeline(getFlatNode(scene, node.ref));
              const active = ref ? flatNodeRefsEqual(node.ref, ref) : false;
              const delay = trackMotion?.delayMs ?? 0;
              return (
                <li
                  key={toFlatNodeRefKey(node.ref)}
                  className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[8rem_minmax(0,1fr)]"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={active ? "secondary" : "ghost"}
                    className="h-10 min-w-0 justify-start px-2 font-normal"
                    aria-pressed={active}
                    onClick={() => onSelect([node.ref])}
                  >
                    <span className="truncate">{node.label}</span>
                  </Button>
                  <div className="relative h-10">
                    <span
                      className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted-foreground/25"
                      style={{ left: trackInset, right: trackInset }}
                    />
                    {trackMotion ? (
                      <span
                        className={cn(
                          "absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full",
                          active ? "bg-primary/60" : "bg-primary/30",
                        )}
                        style={{
                          left: trackPosition(delay, lengthMs),
                          width: `calc((100% - ${trackInset * 2}px) * ${Math.min(1, trackMotion.durationMs / lengthMs)})`,
                        }}
                      />
                    ) : (
                      <span className="absolute inset-0 grid place-items-center">
                        <span className="bg-background px-2 text-xs text-muted-foreground">
                          No keyframes yet
                        </span>
                      </span>
                    )}
                    <span
                      className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-destructive"
                      style={{ left: trackPosition(timeMs, lengthMs) }}
                    />
                    {trackMotion?.keyframes.map((keyframe, index) => {
                      const at = Math.round(delay + keyframe.timeMs);
                      return (
                        <Button
                          key={index}
                          type="button"
                          variant="ghost"
                          className="absolute top-0 h-10 w-6 -translate-x-1/2 p-0 hover:bg-transparent"
                          style={{ left: trackPosition(at, lengthMs) }}
                          aria-label={`${node.label}: keyframe at ${formatSeconds(at)} seconds`}
                          onClick={() => {
                            onSelect([node.ref]);
                            playhead.seek(at);
                          }}
                        >
                          <span
                            className={cn(
                              "size-3 rotate-45 rounded-[2px] border-2 border-primary",
                              active && index === keyframeIndex ? "bg-primary" : "bg-background",
                            )}
                          />
                        </Button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {ref && shape ? (
        <div className="space-y-3 border-t border-border pt-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={presetId} className="text-xs">
                Ready-made motion
              </Label>
              <NativeSelect
                id={presetId}
                className="w-full [&_select]:h-10"
                value={motion ? "current" : "none"}
                disabled={!canEdit}
                onChange={(event) => {
                  const { value } = event.target;
                  if (value === "none") {
                    history.commit(clearFlatNodeMotion(scene, ref));
                  } else if (value !== "current") {
                    history.commit(
                      applyPreset(
                        scene,
                        ref,
                        value as FlatBuiltInFigureAnimationPreset,
                        motion?.durationMs ?? lengthMs,
                      ),
                    );
                    playhead.seek(0);
                    playhead.play();
                  }
                }}
              >
                <NativeSelectOption value="none">No motion</NativeSelectOption>
                {motion ? (
                  <NativeSelectOption value="current">Current keyframes</NativeSelectOption>
                ) : null}
                {presets.map(({ preset, label }) => (
                  <NativeSelectOption key={preset} value={preset}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {motion ? (
              <>
                <NumberField
                  label="Repeats every"
                  unit="s"
                  min={0.1}
                  max={60}
                  step={0.5}
                  disabled={!canEdit}
                  value={motion.durationMs / 1_000}
                  onValueChange={(seconds) =>
                    history.edit(`motion-length:${selectedKey}`, (base) =>
                      updateTimeline(base, ref, (current) =>
                        retimeMotion(current, Math.round(seconds * 1_000)),
                      ),
                    )
                  }
                />
                <div className="min-w-0 space-y-1">
                  <Label htmlFor={easingId} className="text-xs">
                    Speed between keyframes
                  </Label>
                  <NativeSelect
                    id={easingId}
                    className="w-full [&_select]:h-10"
                    disabled={!canEdit}
                    value={typeof motion.easing === "string" ? motion.easing : "custom"}
                    onChange={(event) =>
                      history.commit(
                        updateTimeline(scene, ref, (current) => ({
                          ...current,
                          easing: event.target.value as FlatMotionEasingPreset,
                        })),
                      )
                    }
                  >
                    {typeof motion.easing === "object" ? (
                      <NativeSelectOption value="custom" disabled>
                        Custom curve
                      </NativeSelectOption>
                    ) : null}
                    {easings.map(({ easing, label }) => (
                      <NativeSelectOption key={easing} value={easing}>
                        {label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold">
                At {formatSeconds(moment)} s
                <span className="font-normal text-muted-foreground">
                  {keyframeIndex >= 0
                    ? " · editing this keyframe"
                    : " · changing a value adds a keyframe"}
                </span>
              </h4>
              {keyframeIndex >= 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-10"
                  disabled={!canEdit || (motion?.keyframes.length ?? 0) <= 2}
                  onClick={() =>
                    history.commit(
                      updateTimeline(scene, ref, (current) => ({
                        ...current,
                        keyframes: current.keyframes.filter((_, index) => index !== keyframeIndex),
                      })),
                    )
                  }
                >
                  <Icon name="delete" />
                  Remove keyframe
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-10"
                  disabled={!canEdit}
                  onClick={() =>
                    history.commit(
                      updateFlatNode(scene, ref, (target) =>
                        writeKeyframe(target, moment, {}, lengthMs),
                      ),
                    )
                  }
                >
                  <Icon name="add" />
                  Add keyframe
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <NumberField
                label="Move right"
                unit="px"
                disabled={!canEdit}
                value={pose.x}
                onValueChange={(value) => setPose("x", value)}
              />
              <NumberField
                label="Move down"
                unit="px"
                disabled={!canEdit}
                value={pose.y}
                onValueChange={(value) => setPose("y", value)}
              />
              <NumberField
                label="Scale"
                unit="%"
                min={1}
                max={1_000}
                step={5}
                disabled={!canEdit}
                value={pose.scale * 100}
                onValueChange={(value) => setPose("scale", value / 100)}
              />
              <NumberField
                label="Turn"
                unit="°"
                step={5}
                disabled={!canEdit}
                value={pose.rotate}
                onValueChange={(value) => setPose("rotate", value)}
              />
              <NumberField
                label="Opacity"
                unit="%"
                min={0}
                max={100}
                step={5}
                disabled={!canEdit}
                value={pose.opacity * 100}
                onValueChange={(value) => setPose("opacity", value / 100)}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
