"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@moritzbrantner/ui";

import { listFlatNodes } from "./core";
import {
  importFlatSceneFromSvg,
  renderFlatSceneAnimationToSvg,
  renderFlatSceneFrameToSvg,
  type FlatSvgImportIssue,
  type FlatSvgImportIssueCode,
} from "./svg-interchange";
import type { FlatDesignScene } from "./scene-types";
import type { FlatDesignWorkbenchProps } from "./workbench";
import { NumberField } from "./workbench-inspector";
import { sampleTime, sceneMotionLength } from "./workbench-motion";
import { usePlayhead, usePlayheadSnapshot, type Playhead } from "./workbench-state";
import { FlatWorkbenchView } from "./workbench-view";

export type FlatSvgSceneEditorProps = Omit<FlatDesignWorkbenchProps, "onSceneChange"> & {
  onSceneChange: (scene: FlatDesignScene) => void;
  exportFileName?: string;
  initialFrameTimeMs?: number;
  onSvgImportIssues?: (issues: FlatSvgImportIssue[]) => void;
};

type ImportReport =
  | { kind: "error"; fileName: string; detail: string }
  | { kind: "done"; fileName: string; shapeCount: number; issues: FlatSvgImportIssue[] };

const issueTitles: Record<FlatSvgImportIssueCode, string> = {
  "unsupported-element": "Left out, because the editor has no such object",
  "unsupported-presentation": "Styling that was ignored",
  "unsupported-resource": "Effects that were left out",
  "unsupported-animation": "Animation that was left out",
  "invalid-value": "Parts with values that could not be read",
};

/**
 * Direct-manipulation flat-design workbench with SVG import and export.
 *
 * Imported SVG is converted to FlatDesignScene data before editing; raw markup,
 * scripts, and unsupported foreign content are never inserted into the editor.
 */
export function FlatSvgSceneEditor({
  scene,
  onSceneChange,
  exportFileName,
  initialFrameTimeMs = 0,
  onSvgImportIssues,
  readOnly = false,
  ...editorProps
}: FlatSvgSceneEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const playhead = usePlayhead(initialFrameTimeMs);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [report, setReport] = useState<ImportReport>();

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    try {
      const result = importFlatSceneFromSvg(await file.text());
      const shapeCount = listFlatNodes(result.scene).filter((node) => node.kind !== "group").length;
      onSvgImportIssues?.(result.issues);
      if (shapeCount === 0) {
        setReport({
          kind: "error",
          fileName: file.name,
          detail: "It has no shapes that can be edited here. Your drawing was not changed.",
        });
        return;
      }
      setReport({ kind: "done", fileName: file.name, shapeCount, issues: result.issues });
      playhead.seek(0);
      onSceneChange(result.scene);
      setImportOpen(false);
    } catch (error) {
      onSvgImportIssues?.([]);
      setReport({
        kind: "error",
        fileName: file.name,
        detail: `It is not a readable SVG file. Your drawing was not changed.${
          error instanceof Error && error.message ? ` (${error.message})` : ""
        }`,
      });
    }
  }

  return (
    <div className="space-y-3">
      <span className="sr-only">Flat Scene Editor</span>
      <input
        ref={fileInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        aria-label="SVG file to import"
        disabled={readOnly}
        onChange={handleImportFile}
      />

      {report?.kind === "done" ? (
        <ImportSummary report={report} onDismiss={() => setReport(undefined)} />
      ) : null}

      <FlatWorkbenchView
        {...editorProps}
        scene={scene}
        readOnly={readOnly}
        onSceneChange={onSceneChange}
        playhead={playhead}
        fileActions={
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-10 px-3"
              disabled={readOnly}
              onClick={() => {
                setReport(undefined);
                setImportOpen(true);
              }}
            >
              Import SVG
            </Button>
            <Button
              type="button"
              size="sm"
              className="min-h-10 px-3"
              onClick={() => {
                playhead.pause();
                setExportOpen(true);
              }}
            >
              Export SVG
            </Button>
          </>
        }
      />

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import an SVG</DialogTitle>
            <DialogDescription>
              The file replaces the current drawing. Undo brings the old one back. The file stays on
              your device.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div>
              <h3 className="font-semibold">Kept</h3>
              <p className="text-muted-foreground">
                Rectangles, circles, ellipses, lines, polygons, paths and groups; plain colours and
                gradients; opacity, position, size and rotation; animated movement, scale, rotation
                and opacity.
              </p>
            </div>
            <div>
              <h3 className="font-semibold">Dropped</h3>
              <p className="text-muted-foreground">
                Text, pictures, reused symbols, masks, filters, patterns, dashed lines, style sheets
                and scripts. Convert text to paths in your drawing program first if you need it. You
                get a list of what was dropped.
              </p>
            </div>
            {report?.kind === "error" ? (
              <p role="alert" className="rounded-md border border-destructive/40 p-3">
                <strong className="font-semibold">“{report.fileName}” was not imported.</strong>{" "}
                {report.detail}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className="min-h-10">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              className="min-h-10"
              onClick={() => fileInputRef.current?.click()}
            >
              {report?.kind === "error" ? "Choose another file" : "Choose a file"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <ExportForm
            scene={scene}
            playhead={playhead}
            initialName={exportFileName ?? scene.title ?? ""}
            onDone={() => setExportOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ImportSummary({
  report,
  onDismiss,
}: {
  report: Extract<ImportReport, { kind: "done" }>;
  onDismiss: () => void;
}) {
  const groups = new Map<FlatSvgImportIssueCode, Map<string, number>>();
  for (const issue of report.issues) {
    const elements = groups.get(issue.code) ?? new Map<string, number>();
    const name = issue.element ?? "file";
    elements.set(name, (elements.get(name) ?? 0) + 1);
    groups.set(issue.code, elements);
  }
  return (
    <div
      role="status"
      className="flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm"
    >
      <div className="min-w-0 space-y-1">
        <p>
          <strong className="font-semibold">Imported “{report.fileName}”</strong> with{" "}
          {report.shapeCount} {report.shapeCount === 1 ? "shape" : "shapes"}.{" "}
          {report.issues.length === 0 ? "Nothing was dropped." : "Some parts were dropped:"}
        </p>
        {report.issues.length > 0 ? (
          <>
            <ul className="list-disc space-y-0.5 pl-5">
              {[...groups].map(([code, elements]) => (
                <li key={code}>
                  {issueTitles[code]}:{" "}
                  {[...elements]
                    .map(([name, count]) => `<${name}>${count > 1 ? ` ×${count}` : ""}`)
                    .join(", ")}
                </li>
              ))}
            </ul>
            <details>
              <summary className="cursor-pointer py-2 text-muted-foreground">Every message</summary>
              <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-muted-foreground">
                {report.issues.map((issue, index) => (
                  <li key={index}>
                    {issue.id ? `#${issue.id}: ` : ""}
                    {issue.message}
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : null}
      </div>
      <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={onDismiss}>
        Close
      </Button>
    </div>
  );
}

function ExportForm({
  scene,
  playhead,
  initialName,
  onDone,
}: {
  scene: FlatDesignScene;
  playhead: Playhead;
  initialName: string;
  onDone: () => void;
}) {
  const nameId = useId();
  const kindName = useId();
  const { timeMs } = usePlayheadSnapshot(playhead);
  const [name, setName] = useState(() => toFileName(initialName));
  const [kind, setKind] = useState<"animated" | "frame">("animated");
  const [frameTimeMs, setFrameTimeMs] = useState(Math.round(timeMs));
  const lengthMs = sceneMotionLength(scene);
  const hasMotion = listFlatNodes(scene).some((node) => node.hasMotion || node.hasAnimations);

  const markup = useMemo(() => {
    const size = { width: scene.width, height: scene.height };
    return kind === "animated"
      ? renderFlatSceneAnimationToSvg(scene, size)
      : renderFlatSceneFrameToSvg(scene, sampleTime(frameTimeMs, lengthMs), size);
  }, [frameTimeMs, kind, lengthMs, scene]);
  const previewUrl = usePreviewUrl(markup);
  const fileName = `${toFileName(name)}${
    kind === "frame" ? `-frame-${Math.round(frameTimeMs)}ms` : ""
  }.svg`;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        downloadSvg(fileName, markup);
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Export as SVG</DialogTitle>
        <DialogDescription>Saves a file to your device.</DialogDescription>
      </DialogHeader>
      <fieldset className="space-y-1">
        <legend className="sr-only">What to export</legend>
        {(
          [
            [
              "animated",
              "Animated SVG",
              hasMotion
                ? "Keeps the motion. It plays by itself in web browsers."
                : "Nothing moves in this drawing yet, so it looks like a still picture.",
            ],
            ["frame", "Still picture", "One moment of the drawing, without any motion."],
          ] as const
        ).map(([value, label, description]) => (
          <label
            key={value}
            className="flex min-h-10 cursor-pointer items-start gap-3 rounded-md p-2 hover:bg-muted/50"
          >
            <input
              type="radio"
              name={kindName}
              className="mt-1 size-4 accent-primary"
              checked={kind === value}
              onChange={() => setKind(value)}
            />
            <span className="text-sm">
              <span className="block font-medium">{label}</span>
              <span className="text-muted-foreground">{description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {kind === "frame" ? (
        <NumberField
          label="Moment to save"
          unit="s"
          min={0}
          max={lengthMs / 1_000}
          step={0.1}
          value={frameTimeMs / 1_000}
          onValueChange={(seconds) => setFrameTimeMs(Math.round(seconds * 1_000))}
        />
      ) : null}
      <div className="space-y-1">
        <Label htmlFor={nameId} className="text-xs">
          File name
        </Label>
        <Input
          id={nameId}
          className="min-h-10"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <p className="break-all text-xs text-muted-foreground">Saved as {fileName}</p>
      </div>
      {previewUrl ? (
        <img
          src={previewUrl}
          alt="Preview of the file"
          className="mx-auto max-h-56 max-w-full rounded-md border border-border object-contain"
        />
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" className="min-h-10">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" className="min-h-10">
          Download
        </Button>
      </DialogFooter>
    </form>
  );
}

function usePreviewUrl(markup: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") {
      return;
    }
    const next = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [markup]);
  return url;
}

function toFileName(source: string) {
  const normalized = source
    .replace(/\.svg$/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}._-]+/gu, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "flat-scene";
}

function downloadSvg(fileName: string, markup: string) {
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  // Some browsers read the file only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
