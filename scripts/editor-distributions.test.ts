import { expect, test } from "bun:test";
import { realpathSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const playground = path.join(root, "examples/playground");

for (const [entry, consumers] of [
  ["@moritzbrantner/ui", ["workflow-editor", "timeline-editor", "graph-editor"]],
  ["@moenarch/editor-core", ["workflow-editor", "timeline-editor", "graph-editor"]],
  ["@moritzbrantner/graph-editor", ["workflow-editor"]],
] as const) {
  test(`playground editors share the built ${entry} distribution`, async () => {
    const installed = Bun.resolveSync(entry, root);
    for (const consumer of consumers) {
      const location = realpathSync(
        path.join(
          consumer === "graph-editor" ? root : playground,
          "node_modules/@moritzbrantner",
          consumer,
        ),
      );
      expect(Bun.resolveSync(entry, location)).toBe(installed);
    }
    const manifest = await Bun.file(path.join(root, "node_modules", entry, "package.json")).json();
    expect(manifest.scripts?.prepare).toBeUndefined();
    await import(installed);
  });
}
