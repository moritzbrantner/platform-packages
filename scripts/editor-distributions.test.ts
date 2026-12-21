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
      // Source editors have no dist entry when install scripts are disabled.
      // Resolve their manifests from the importer under either Bun linker.
      const importer = consumer === "graph-editor" ? root : playground;
      const manifestPath = Bun.resolveSync(`@moritzbrantner/${consumer}/package.json`, importer);
      const location = path.dirname(realpathSync(manifestPath));
      expect(Bun.resolveSync(entry, location)).toBe(installed);
    }
    const manifest = await Bun.file(path.join(root, "node_modules", entry, "package.json")).json();
    expect(manifest.scripts?.prepare).toBeUndefined();
    await import(installed);
  });
}
