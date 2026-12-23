# @moritzbrantner/analysis-workbench

React workbench for one analysis package: it lists the package's operations, edits their input, runs them in WASM or on the package's server and shows the result.

## Boundary

- This package owns the workbench, the operation and model contracts it reads, and the small Tailwind primitives it is built from.
- Domain result panels, presets and samples belong to the repository of the analysis package and are passed in through `PackageAppConfig` (`resultTabs`, `presets`, `fileInputs`, `videoSamples`, `children`).
- `audio-analysis`, `nlp-stack`, `visual-analysis` and `rust-packages` use it for their `*-app` packages.

## Use

```tsx
import { PackageSurfaceWorkbench, type PackageAppConfig } from "@moritzbrantner/analysis-workbench";
import * as wasm from "./wasm";

const config: PackageAppConfig = {
  library: "audio-analysis-core",
  title: "Audio Analysis Core",
  description: "Shared audio frame conversion.",
  domain: "audio",
  wasm,
  server: { scopedRoute: "/api/rust/packages/audio-analysis-core" },
};

export const App = () => <PackageSurfaceWorkbench config={config} />;
```

`@moritzbrantner/analysis-workbench/primitives` exports the panels, tables and form fields for domain panels that should look the same.

The styles are Tailwind classes, so the application's Tailwind configuration has to scan the package: `./node_modules/@moritzbrantner/analysis-workbench/dist/**/*.js`.

The server address comes from the Vite variable `VITE_SERVER_URL`, or from the one named in `server.baseUrlEnv`. The default is `http://127.0.0.1:3000`.

## Install

Pin a commit of the `dist/analysis-workbench` branch, as described in [publishing](../../docs/publishing.md).
