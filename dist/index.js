import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  StatCard,
  Textarea,
  UnstyledButton
} from "./chunk-ELKW6ILC.js";

// src/runtime.ts
function configuredServerBaseUrl(config) {
  const key = config.server?.baseUrlEnv ?? "VITE_SERVER_URL";
  const env = import.meta.env;
  return env?.[key] ?? env?.VITE_SERVER_URL ?? "http://127.0.0.1:3000";
}
async function initializeWasmSurface(config) {
  if (!config.wasm) {
    throw new Error("No WASM runtime is configured for this package.");
  }
  await config.wasm.init();
  return config.wasm.packageSurface();
}
async function fetchHealth(config, mode) {
  return fetchPackageJson(config, mode, "/health");
}
async function fetchServerSurface(config, mode) {
  const metadata = await fetchPackageJson(config, mode, "/api/package");
  return {
    library: metadata.library,
    version: metadata.version ?? "0.1.0",
    operations: normalizeOperations(metadata.operations ?? []),
    capabilities: metadata.capabilities ?? {}
  };
}
async function fetchModelCatalog(config, mode) {
  try {
    const models = await fetchPackageJson(config, mode, "/api/models");
    return normalizeModelCatalog(models);
  } catch {
    return [];
  }
}
async function runOperation(config, mode, operation, input) {
  if (mode === "client-wasm") {
    if (!config.wasm) {
      throw new Error("No WASM runtime is configured for this package.");
    }
    return config.wasm.runOperation({ operation, input });
  }
  const response = await fetchPackageRoute(config, mode, "/api/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ operation, input })
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Server returned ${response.status}`);
  }
  return response.json();
}
async function fetchPackageJson(config, mode, path) {
  const response = await fetchPackageRoute(config, mode, path);
  if (!response.ok) {
    throw new Error(`Server returned ${response.status}`);
  }
  return response.json();
}
async function fetchPackageRoute(config, mode, path, init) {
  const serverBaseUrl = configuredServerBaseUrl(config);
  if (mode === "standalone-server") {
    const standaloneRoute = config.server?.standaloneRoute ?? "";
    return fetch(`${serverBaseUrl}${standaloneRoute}${path}`, init);
  }
  const scopedRoute = config.server?.scopedRoute ?? `/api/rust/packages/${config.library}`;
  const scopedResponse = await fetch(`${serverBaseUrl}${scopedRoute}${path}`, init);
  if (scopedResponse.status !== 404) {
    return scopedResponse;
  }
  return fetch(`${serverBaseUrl}${path}`, init);
}
function normalizeOperations(input) {
  return input.filter(
    (value) => Boolean(value) && typeof value === "object"
  ).map((value) => ({
    id: String(value.id ?? ""),
    name: String(value.name ?? value.id ?? "Operation"),
    description: typeof value.description === "string" ? value.description : void 0,
    inputSchema: value.inputSchema ?? value.input_schema ?? {},
    outputSchema: value.outputSchema ?? value.output_schema ?? {},
    landscape: normalizeLandscape(
      value.landscape ?? schemaExtension(value.inputSchema ?? value.input_schema, "xLandscape")
    ),
    exampleRequest: value.exampleRequest ?? value.example_request ?? {},
    wasmSupported: Boolean(value.wasmSupported ?? value.wasm_supported ?? false),
    serverSupported: Boolean(value.serverSupported ?? value.server_supported ?? false)
  })).filter((operation) => operation.id.length > 0);
}
function landscapeContractForOperation(operation) {
  if (!operation) {
    return null;
  }
  return operation.landscape ?? normalizeLandscape(schemaExtension(operation.inputSchema, "xLandscape")) ?? null;
}
function schemaExtension(schema, key) {
  if (!schema || typeof schema !== "object") {
    return void 0;
  }
  return schema[key];
}
function normalizeLandscape(value) {
  if (!value || typeof value !== "object") {
    return void 0;
  }
  const landscape = value;
  const fn = landscape.function;
  if (!fn || typeof fn !== "object") {
    return void 0;
  }
  const functionValue = fn;
  const id = stringField(functionValue.id);
  const owner = stringField(functionValue.owner);
  if (!id || !owner) {
    return void 0;
  }
  return {
    function: {
      id,
      owner,
      inputs: normalizeLandscapePorts(functionValue.inputs),
      outputs: normalizeLandscapePorts(functionValue.outputs),
      stability: normalizeLandscapeStability(functionValue.stability)
    }
  };
}
function normalizeLandscapePorts(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((port) => Boolean(port) && typeof port === "object").map((port) => {
    const typeRef = port.typeRef ?? port.type_ref;
    const normalizedTypeRef = normalizeLandscapeTypeRef(typeRef);
    if (!normalizedTypeRef) {
      return null;
    }
    return {
      name: String(port.name ?? ""),
      typeRef: normalizedTypeRef,
      required: Boolean(port.required ?? true),
      cardinality: normalizeLandscapeCardinality(port.cardinality)
    };
  }).filter((port) => port !== null && port.name.length > 0);
}
function normalizeLandscapeTypeRef(value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const typeRef = value;
  const id = stringField(typeRef.id);
  const owner = stringField(typeRef.owner);
  if (!id || !owner) {
    return null;
  }
  return {
    id,
    owner,
    rustType: stringField(typeRef.rustType ?? typeRef.rust_type) ?? null,
    schemaRef: stringField(typeRef.schemaRef ?? typeRef.schema_ref) ?? null
  };
}
function normalizeLandscapeStability(value) {
  return value === "experimental" || value === "internal" ? value : "stable";
}
function normalizeLandscapeCardinality(value) {
  return value === "optional" || value === "many" ? value : "one";
}
function normalizeModelCatalog(input) {
  return input.filter(
    (value) => Boolean(value) && typeof value === "object"
  ).map((value) => ({
    id: String(value.id ?? value.modelId ?? value.model_id ?? ""),
    label: String(value.label ?? value.id ?? value.modelId ?? value.model_id ?? "Model"),
    task: String(value.task ?? "general"),
    runtime: normalizeRuntime(value.runtime),
    supported: Boolean(value.supported ?? false),
    loadable: Boolean(value.loadable ?? value.supported ?? false),
    fallback: stringField(value.fallback),
    requiredFeature: stringField(value.requiredFeature ?? value.required_feature),
    requiredSetup: stringField(value.requiredSetup ?? value.required_setup),
    smokeOperation: stringField(value.smokeOperation ?? value.smoke_operation),
    source: stringField(value.source ?? value.modelId ?? value.model_id),
    note: stringField(value.note)
  })).filter((model) => model.id.length > 0);
}
function normalizeRuntime(value) {
  const runtime = String(value ?? "heuristic").replace("-", "_");
  if (runtime === "deterministic" || runtime === "heuristic" || runtime === "candle" || runtime === "onnx" || runtime === "whisper_cpp" || runtime === "opencv" || runtime === "comfyui" || runtime === "external") {
    return runtime;
  }
  return "heuristic";
}
function stringField(value) {
  return typeof value === "string" && value.length > 0 ? value : void 0;
}

// src/samples.ts
function builtInVideoSamples() {
  return [
    {
      id: "test-pattern",
      label: "Test Pattern",
      url: publicAssetUrl("/samples/video/test-pattern.webm"),
      description: "Generated 2s test pattern clip."
    },
    {
      id: "color-bars",
      label: "Color Bars",
      url: publicAssetUrl("/samples/video/color-bars.webm"),
      description: "Generated 2s SMPTE color bars clip."
    },
    {
      id: "moving-box",
      label: "Moving Box",
      url: publicAssetUrl("/samples/video/moving-box.webm"),
      description: "Generated 2s moving rectangle clip."
    }
  ];
}
function builtInVideoFileInput(additionalSamples = []) {
  return {
    id: "video",
    label: "Video input",
    accept: "video/*",
    targetPath: ["videoDataUrl"],
    samples: [...builtInVideoSamples(), ...additionalSamples]
  };
}
function publicAssetUrl(path) {
  const meta = import.meta;
  const base = meta.env?.BASE_URL ?? "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, "")}`;
}

// src/FileInputs.tsx
import { useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
function FileInputs({
  definitions,
  onPatch
}) {
  if (definitions.length === 0) {
    return null;
  }
  return /* @__PURE__ */ jsxs("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
    /* @__PURE__ */ jsx("h2", { className: "text-sm font-semibold text-zinc-950", children: "Files" }),
    /* @__PURE__ */ jsx("div", { className: "mt-3 grid gap-3", children: definitions.map((definition) => /* @__PURE__ */ jsx(FileInputControl, { definition, onPatch }, definition.id)) })
  ] });
}
function FileInputControl({
  definition,
  onPatch
}) {
  const [error, setError] = useState(null);
  const encoding = definition.encoding ?? "data-url";
  async function patchBlob(blob) {
    setError(null);
    try {
      onPatch(definition.targetPath, await readBlob(blob, encoding));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to read file");
    }
  }
  async function loadSample(sample) {
    setError(null);
    for (const patch of sample.patches ?? []) {
      onPatch(patch.targetPath, patch.value);
    }
    try {
      const response = await fetch(sample.url);
      if (!response.ok) {
        throw new Error(`Unable to load ${sample.label}: ${response.status}`);
      }
      await patchBlob(await response.blob());
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : `Unable to load ${sample.label}`;
      setError(sample.missingHint ? `${message}. ${sample.missingHint}` : message);
    }
  }
  return /* @__PURE__ */ jsxs("div", { className: "grid gap-2", children: [
    /* @__PURE__ */ jsxs("label", { className: "grid gap-1 text-sm font-medium text-zinc-700", children: [
      definition.label,
      /* @__PURE__ */ jsx(
        "input",
        {
          className: "block w-full text-sm text-zinc-600 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-950 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white",
          type: "file",
          accept: definition.accept,
          onChange: (event) => {
            const file = event.target.files?.[0];
            if (file) {
              void patchBlob(file);
            }
          }
        }
      )
    ] }),
    definition.samples?.length ? /* @__PURE__ */ jsx("div", { className: "flex flex-wrap gap-2", children: definition.samples.map((sample) => /* @__PURE__ */ jsx(
      UnstyledButton,
      {
        className: "rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50",
        title: sample.description,
        type: "button",
        onClick: () => void loadSample(sample),
        children: sample.label
      },
      sample.id
    )) }) : null,
    error ? /* @__PURE__ */ jsx("p", { className: "rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800", children: error }) : null
  ] });
}
async function readBlob(blob, encoding) {
  if (encoding === "text") {
    return typeof blob.text === "function" ? blob.text() : readBlobWithFileReader(blob, "text");
  }
  if (typeof blob.arrayBuffer !== "function") {
    return readBlobWithFileReader(blob, "data-url");
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || "application/octet-stream"};base64,${base64Encode(bytes)}`;
}
function readBlobWithFileReader(blob, encoding) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener(
      "error",
      () => reject(reader.error ?? new Error("Unable to read file"))
    );
    reader.addEventListener("load", () => resolve(String(reader.result ?? "")));
    if (encoding === "text") {
      reader.readAsText(blob);
    } else {
      reader.readAsDataURL(blob);
    }
  });
}
function base64Encode(bytes) {
  let binary = "";
  const chunkSize = 32768;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

// src/ModelSelector.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function ModelSelector({
  models,
  selectedModel,
  onSelectModel
}) {
  if (models.length === 0) {
    return /* @__PURE__ */ jsxs2("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
      /* @__PURE__ */ jsx2("h2", { className: "text-sm font-semibold text-zinc-950", children: "Models" }),
      /* @__PURE__ */ jsx2("p", { className: "mt-2 text-sm text-zinc-500", children: "No model presets are registered for this package." })
    ] });
  }
  const current = models.find((model) => model.id === selectedModel) ?? models[0];
  return /* @__PURE__ */ jsxs2("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
    /* @__PURE__ */ jsxs2("div", { className: "flex items-start justify-between gap-3", children: [
      /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("h2", { className: "text-sm font-semibold text-zinc-950", children: "Models" }),
        /* @__PURE__ */ jsx2("p", { className: "mt-1 text-xs text-zinc-500", children: modelStatusMessage(current) })
      ] }),
      /* @__PURE__ */ jsx2(ModelStatusBadge, { model: current })
    ] }),
    /* @__PURE__ */ jsx2(
      "select",
      {
        className: "mt-3 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm",
        value: current.id,
        onChange: (event) => onSelectModel(event.target.value),
        children: models.map((model) => /* @__PURE__ */ jsxs2("option", { value: model.id, children: [
          model.label,
          " - ",
          model.task
        ] }, model.id))
      }
    ),
    /* @__PURE__ */ jsxs2("dl", { className: "mt-3 grid gap-2 text-sm", children: [
      /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Runtime" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.runtime })
      ] }),
      current.source ? /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Source" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.source })
      ] }) : null,
      current.fallback ? /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Fallback" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.fallback })
      ] }) : null,
      current.requiredFeature ? /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Feature" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.requiredFeature })
      ] }) : null,
      current.requiredSetup ? /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Setup" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.requiredSetup })
      ] }) : null,
      current.smokeOperation ? /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsx2("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Smoke" }),
        /* @__PURE__ */ jsx2("dd", { className: "font-mono text-zinc-900", children: current.smokeOperation })
      ] }) : null,
      current.note ? /* @__PURE__ */ jsx2("dd", { className: "text-xs leading-5 text-zinc-500", children: current.note }) : null
    ] })
  ] });
}
function modelStatusMessage(model) {
  if (model.loadable) {
    return "This runtime can be used by the selected server/runtime path.";
  }
  if (model.supported) {
    return "Registered and supported, but may require setup before execution.";
  }
  return "Catalog metadata only; this page will use the fallback or deterministic operation.";
}
function ModelStatusBadge({ model }) {
  if (model.loadable) {
    return /* @__PURE__ */ jsx2("span", { className: "rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800", children: "Loadable" });
  }
  if (model.supported) {
    return /* @__PURE__ */ jsx2("span", { className: "rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-800", children: "Supported" });
  }
  return /* @__PURE__ */ jsx2("span", { className: "rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800", children: "Reference" });
}

// src/OperationWorkbench.tsx
import { useState as useState2 } from "react";
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
function OperationWorkbench({
  canRun,
  error,
  input,
  operation,
  operationGroups,
  operations,
  presets = [],
  running,
  scenarioGroups,
  selectedScenario,
  runDisabledReason,
  selectedOperation,
  inputChrome = "full",
  showLandscapeContract = true,
  visibleInputFields,
  onInputChange,
  onPreset,
  onRun,
  onSelectScenario,
  onSelectOperation
}) {
  function submit(event) {
    event.preventDefault();
    onRun();
  }
  const activeGroup = operationGroups?.find(
    (group) => group.operations.some((candidate) => candidate.id === selectedOperation)
  );
  const visibleOperations = activeGroup?.operations ?? operations;
  const hasScenarios = presets.length > 0 && scenarioGroups && scenarioGroups.length > 0;
  const selectedScenarioOption = scenarioGroups?.flatMap((group) => group.options).find((scenario) => scenario.value === selectedScenario);
  return /* @__PURE__ */ jsxs3("form", { className: "rounded-md border border-zinc-200 bg-white p-4", onSubmit: submit, children: [
    !hasScenarios && operationGroups && operationGroups.length > 1 ? /* @__PURE__ */ jsxs3("div", { className: "mb-4", children: [
      /* @__PURE__ */ jsx3(
        "div",
        {
          className: "inline-flex flex-wrap gap-1 rounded-md bg-zinc-100 p-1",
          role: "tablist",
          "aria-label": "Operation category",
          children: operationGroups.map((group) => {
            const active = group.id === activeGroup?.id;
            return /* @__PURE__ */ jsx3(
              UnstyledButton,
              {
                "aria-selected": active,
                className: active ? "rounded-md bg-zinc-950 px-3 py-2 text-sm font-semibold text-white" : "rounded-md px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-white",
                role: "tab",
                type: "button",
                onClick: () => {
                  const nextOperation = group.operations[0];
                  if (nextOperation && !group.operations.some((candidate) => candidate.id === selectedOperation)) {
                    onSelectOperation(nextOperation.id);
                  }
                },
                children: group.label
              },
              group.id
            );
          })
        }
      ),
      activeGroup?.description ? /* @__PURE__ */ jsx3("p", { className: "mt-2 text-sm leading-6 text-zinc-600", children: activeGroup.description }) : null
    ] }) : null,
    /* @__PURE__ */ jsxs3("div", { className: "grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end", children: [
      hasScenarios ? /* @__PURE__ */ jsxs3("label", { className: "grid gap-1 text-sm", children: [
        /* @__PURE__ */ jsx3("span", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Scenario" }),
        /* @__PURE__ */ jsx3(
          "select",
          {
            className: "min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200",
            value: selectedScenario,
            onChange: (event) => onSelectScenario?.(event.target.value),
            children: scenarioGroups.map((group) => /* @__PURE__ */ jsx3("optgroup", { label: group.label, children: group.options.map((scenario) => /* @__PURE__ */ jsx3("option", { value: scenario.value, children: scenario.label }, scenario.value)) }, group.id))
          }
        )
      ] }) : /* @__PURE__ */ jsxs3("label", { className: "grid gap-1 text-sm", children: [
        /* @__PURE__ */ jsx3("span", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Operation" }),
        /* @__PURE__ */ jsx3(
          "select",
          {
            className: "min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200",
            value: selectedOperation,
            onChange: (event) => onSelectOperation(event.target.value),
            children: visibleOperations.map((candidate) => /* @__PURE__ */ jsx3("option", { value: candidate.id, children: candidate.name }, candidate.id))
          }
        )
      ] }),
      /* @__PURE__ */ jsx3(
        Button,
        {
          className: "min-h-10 rounded-md bg-zinc-950 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50",
          disabled: !canRun || running || !selectedOperation,
          type: "submit",
          children: running ? "Running" : "Run"
        }
      )
    ] }),
    hasScenarios ? /* @__PURE__ */ jsxs3("div", { className: "mt-3 text-sm leading-6 text-zinc-600", children: [
      /* @__PURE__ */ jsx3("p", { children: selectedScenarioOption?.description ?? operation?.description ?? "Run a package operation." }),
      operation ? /* @__PURE__ */ jsxs3("p", { className: "mt-1 text-xs font-medium uppercase text-zinc-500", children: [
        "Operation:",
        " ",
        /* @__PURE__ */ jsx3("span", { className: "normal-case text-zinc-700", children: selectedScenarioOption?.operationName ?? operation.name })
      ] }) : null
    ] }) : /* @__PURE__ */ jsx3("p", { className: "mt-3 text-sm leading-6 text-zinc-600", children: operation?.description ?? "Run a package operation." }),
    showLandscapeContract ? /* @__PURE__ */ jsx3(LandscapeContractBadges, { operation }) : null,
    !hasScenarios && presets.length > 0 ? /* @__PURE__ */ jsx3("div", { className: "mt-3 flex flex-wrap gap-2", children: presets.map((preset) => /* @__PURE__ */ jsx3(
      Button,
      {
        className: "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50",
        type: "button",
        title: preset.description,
        onClick: () => onPreset(preset),
        children: preset.label
      },
      preset.id
    )) }) : null,
    /* @__PURE__ */ jsx3(
      OperationInputForm,
      {
        input,
        inputChrome,
        operation,
        visibleInputFields,
        onInputChange
      }
    ),
    runDisabledReason ? /* @__PURE__ */ jsx3("p", { className: "mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900", children: runDisabledReason }) : null,
    error ? /* @__PURE__ */ jsx3("p", { className: "mt-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800", children: error }) : null
  ] });
}
function LandscapeContractBadges({ operation }) {
  const landscape = landscapeContractForOperation(operation);
  if (!landscape) {
    return null;
  }
  const inputs = landscape.function.inputs;
  const outputs = landscape.function.outputs;
  if (inputs.length === 0 && outputs.length === 0) {
    return null;
  }
  return /* @__PURE__ */ jsxs3("div", { className: "mt-3 rounded-md border border-teal-200 bg-teal-50 p-3", children: [
    /* @__PURE__ */ jsxs3("div", { className: "flex flex-wrap items-center gap-2", children: [
      /* @__PURE__ */ jsx3("span", { className: "text-xs font-semibold uppercase text-teal-800", children: "Curated I/O" }),
      /* @__PURE__ */ jsx3("span", { className: "rounded-sm bg-white px-2 py-1 text-xs font-medium text-teal-900", children: landscape.function.id }),
      /* @__PURE__ */ jsx3("span", { className: "rounded-sm bg-teal-100 px-2 py-1 text-xs font-medium text-teal-900", children: landscape.function.stability })
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "mt-2 flex flex-wrap gap-2", children: [
      inputs.map((port) => /* @__PURE__ */ jsxs3(
        "span",
        {
          className: "rounded-sm border border-teal-200 bg-white px-2 py-1 text-xs text-teal-900",
          children: [
            port.name,
            ": ",
            port.typeRef.id
          ]
        },
        `input-${port.name}-${port.typeRef.id}`
      )),
      outputs.map((port) => /* @__PURE__ */ jsxs3(
        "span",
        {
          className: "rounded-sm border border-teal-200 bg-white px-2 py-1 text-xs text-teal-900",
          children: [
            port.name,
            ": ",
            port.typeRef.id
          ]
        },
        `output-${port.name}-${port.typeRef.id}`
      ))
    ] })
  ] });
}
function OperationInputForm({
  input,
  inputChrome,
  operation,
  visibleInputFields,
  onInputChange
}) {
  const parsed = parseObjectInput(input);
  if (!parsed.ok) {
    return /* @__PURE__ */ jsx3(FieldGroup, { className: "mt-4 gap-3", children: /* @__PURE__ */ jsxs3(Field, { children: [
      /* @__PURE__ */ jsxs3(FieldContent, { children: [
        /* @__PURE__ */ jsx3(FieldLabel, { htmlFor: "operation-input-request-json", children: "Request JSON" }),
        /* @__PURE__ */ jsx3(FieldDescription, { children: "The saved request could not be parsed. Fix the JSON to return to the form view." })
      ] }),
      /* @__PURE__ */ jsx3(
        Textarea,
        {
          id: "operation-input-request-json",
          className: "min-h-80 w-full resize-y rounded-md border border-zinc-300 bg-zinc-950 p-4 font-mono text-sm leading-6 text-zinc-50 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200",
          spellCheck: false,
          value: input,
          onChange: (event) => onInputChange(event.target.value)
        }
      )
    ] }) });
  }
  const visibleFieldSet = visibleInputFields ? new Set(visibleInputFields) : null;
  const entries = Object.entries(parsed.value).filter(
    ([key]) => !visibleFieldSet || visibleFieldSet.has(key)
  );
  const updateField = (key, value) => {
    onInputChange(JSON.stringify({ ...parsed.value, [key]: value }, null, 2));
  };
  if (entries.length === 0) {
    if (visibleFieldSet) {
      return null;
    }
    return /* @__PURE__ */ jsx3("div", { className: "mt-4 rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-4 py-5 text-sm text-zinc-600", children: "This operation does not require request input." });
  }
  const compact = inputChrome === "compact";
  return /* @__PURE__ */ jsxs3(
    FieldGroup,
    {
      className: compact ? "mt-4 gap-3" : "mt-4 gap-4 rounded-md border border-zinc-200 bg-zinc-50 p-4",
      children: [
        /* @__PURE__ */ jsxs3("div", { children: [
          /* @__PURE__ */ jsx3("h3", { className: "text-sm font-semibold text-zinc-950", children: compact ? "Inputs" : "Request input" }),
          !compact ? /* @__PURE__ */ jsx3("p", { className: "mt-1 text-sm leading-6 text-zinc-600", children: operation ? `Edit inputs for ${operation.name}.` : "Edit operation inputs." }) : null
        ] }),
        entries.map(([key, value]) => /* @__PURE__ */ jsx3(
          InputField,
          {
            compact,
            name: key,
            value,
            onChange: (nextValue) => updateField(key, nextValue)
          },
          key
        ))
      ]
    }
  );
}
function InputField({
  compact,
  name,
  value,
  onChange
}) {
  const label = humanizeKey(name);
  const fieldId = inputFieldId(name);
  if (typeof value === "boolean") {
    return /* @__PURE__ */ jsxs3("div", { className: "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-zinc-200 bg-white p-3", children: [
      /* @__PURE__ */ jsxs3("div", { className: "min-w-0", children: [
        /* @__PURE__ */ jsx3("label", { className: "text-sm font-medium leading-snug text-zinc-950", htmlFor: fieldId, children: label }),
        !compact ? /* @__PURE__ */ jsx3("p", { className: "mt-1 break-words text-sm leading-normal text-zinc-500", children: name }) : null
      ] }),
      /* @__PURE__ */ jsx3(
        UnstyledButton,
        {
          id: fieldId,
          "aria-checked": value,
          "aria-label": label,
          className: value ? "relative inline-flex h-6 w-11 shrink-0 items-center rounded-md border border-zinc-950 bg-zinc-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400" : "relative inline-flex h-6 w-11 shrink-0 items-center rounded-md border border-zinc-300 bg-zinc-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400",
          role: "switch",
          type: "button",
          onClick: () => onChange(!value),
          children: /* @__PURE__ */ jsx3(
            "span",
            {
              className: value ? "block h-5 w-5 translate-x-5 rounded-sm bg-white transition-transform" : "block h-5 w-5 translate-x-0 rounded-sm bg-white shadow-sm transition-transform"
            }
          )
        }
      )
    ] });
  }
  if (typeof value === "number") {
    return /* @__PURE__ */ jsxs3(Field, { children: [
      /* @__PURE__ */ jsxs3(FieldContent, { children: [
        /* @__PURE__ */ jsx3(FieldLabel, { htmlFor: fieldId, children: label }),
        !compact ? /* @__PURE__ */ jsx3(FieldDescription, { children: name }) : null
      ] }),
      /* @__PURE__ */ jsx3(
        Input,
        {
          id: fieldId,
          type: "number",
          value: Number.isFinite(value) ? String(value) : "",
          onChange: (event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))
        }
      )
    ] });
  }
  if (typeof value === "string") {
    const multiline = isLongTextField(name, value);
    return /* @__PURE__ */ jsxs3(Field, { children: [
      /* @__PURE__ */ jsxs3(FieldContent, { children: [
        /* @__PURE__ */ jsx3(FieldLabel, { htmlFor: fieldId, children: label }),
        !compact ? /* @__PURE__ */ jsx3(FieldDescription, { children: name }) : null
      ] }),
      multiline ? /* @__PURE__ */ jsx3(
        Textarea,
        {
          id: fieldId,
          className: "min-h-32 resize-y",
          spellCheck: false,
          value,
          onChange: (event) => onChange(event.target.value)
        }
      ) : /* @__PURE__ */ jsx3(Input, { id: fieldId, value, onChange: (event) => onChange(event.target.value) })
    ] });
  }
  if (Array.isArray(value) && value.every((item) => ["string", "number", "boolean"].includes(typeof item))) {
    return /* @__PURE__ */ jsx3(ListValueField, { compact, name, value, onChange });
  }
  return /* @__PURE__ */ jsx3(StructuredValueField, { compact, name, value, onChange });
}
function ListValueField({
  compact,
  name,
  value,
  onChange
}) {
  const fieldId = inputFieldId(name);
  const external = value.map(String).join("\n");
  const [draft, editDraft] = useDraft(external);
  const [wasNumeric, setWasNumeric] = useState2(false);
  const numeric = value.length > 0 ? value.every((item) => typeof item === "number") : wasNumeric;
  return /* @__PURE__ */ jsxs3(Field, { children: [
    /* @__PURE__ */ jsxs3(FieldContent, { children: [
      /* @__PURE__ */ jsx3(FieldLabel, { htmlFor: fieldId, children: humanizeKey(name) }),
      !compact ? /* @__PURE__ */ jsxs3(FieldDescription, { children: [
        "One ",
        name,
        " value per line"
      ] }) : null
    ] }),
    /* @__PURE__ */ jsx3(
      Textarea,
      {
        id: fieldId,
        className: "min-h-28 resize-y",
        spellCheck: false,
        value: draft,
        onChange: (event) => {
          const lines = event.target.value.split("\n").filter((line) => line.length > 0);
          const next = numeric ? lines.map(Number) : lines;
          if (next.some(Number.isNaN)) {
            editDraft(event.target.value, external);
            return;
          }
          setWasNumeric(numeric);
          editDraft(event.target.value, next.map(String).join("\n"));
          onChange(next);
        }
      }
    )
  ] });
}
function StructuredValueField({
  compact,
  name,
  value,
  onChange
}) {
  const fieldId = inputFieldId(name);
  const externalJson = formatJson(value);
  const [draft, editDraft] = useDraft(externalJson);
  const error = jsonError(draft);
  return /* @__PURE__ */ jsxs3(Field, { children: [
    /* @__PURE__ */ jsxs3(FieldContent, { children: [
      /* @__PURE__ */ jsx3(FieldLabel, { htmlFor: fieldId, children: humanizeKey(name) }),
      !compact ? /* @__PURE__ */ jsx3(FieldDescription, { children: name }) : null
    ] }),
    /* @__PURE__ */ jsx3(
      Textarea,
      {
        id: fieldId,
        className: "min-h-36 resize-y font-mono text-sm",
        spellCheck: false,
        value: draft,
        onChange: (event) => {
          const nextDraft = event.target.value;
          if (jsonError(nextDraft)) {
            editDraft(nextDraft, externalJson);
            return;
          }
          const next = JSON.parse(nextDraft);
          editDraft(nextDraft, formatJson(next));
          onChange(next);
        }
      }
    ),
    error ? /* @__PURE__ */ jsx3("p", { className: "text-sm text-rose-700", children: error }) : null
  ] });
}
function useDraft(external) {
  const [state, setState] = useState2({ draft: external, expected: external });
  if (state.expected !== external) {
    setState({ draft: external, expected: external });
  }
  return [state.draft, (draft, expected) => setState({ draft, expected })];
}
function formatJson(value) {
  return JSON.stringify(value, null, 2);
}
function jsonError(text) {
  try {
    JSON.parse(text);
    return null;
  } catch (caught) {
    return caught instanceof Error ? caught.message : "Invalid value";
  }
}
function parseObjectInput(input) {
  try {
    const parsed = JSON.parse(input || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, value: parsed };
    }
    return { ok: true, value: {} };
  } catch {
    return { ok: false };
  }
}
function isLongTextField(name, value) {
  return name.toLowerCase().includes("text") || value.length > 72 || value.includes("\n");
}
function humanizeKey(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_.]/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}
function inputFieldId(name) {
  return `operation-input-${name.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

// src/ResultViewer.tsx
import { useMemo, useState as useState3 } from "react";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function ResultViewer({
  response,
  resultTabs = []
}) {
  const tabs = useMemo(
    () => mergeTabs(
      [
        {
          id: "summary",
          label: "Summary",
          description: "Compact response summary",
          render: (value) => /* @__PURE__ */ jsx4(ResponseSummary, { response: value })
        },
        {
          id: "json",
          label: "JSON",
          description: "Full raw response JSON",
          select: (value) => value
        },
        {
          id: "diagnostics",
          label: "Diagnostics",
          description: "Warnings, notes, and non-fatal operation messages",
          select: (value) => value.diagnostics
        },
        {
          id: "artifacts",
          label: "Artifacts",
          description: "Generated outputs and file-like references",
          select: (value) => value.artifacts
        }
      ],
      resultTabs
    ),
    [resultTabs]
  );
  const [activeTab, setActiveTab] = useState3(tabs[0]?.id ?? "summary");
  const tab = tabs.find((candidate) => candidate.id === activeTab) ?? tabs[0];
  const customRendered = tab?.render ? tab.render(response) : null;
  const selected = response && tab?.select ? tab.select(response) : response ?? {};
  const rendered = JSON.stringify(selected, null, 2);
  return /* @__PURE__ */ jsxs4("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
    /* @__PURE__ */ jsxs4("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3", children: [
      /* @__PURE__ */ jsx4("div", { className: "flex flex-wrap gap-2", children: tabs.map((candidate) => /* @__PURE__ */ jsx4(
        Button,
        {
          className: activeTab === candidate.id ? "rounded-md bg-zinc-950 px-3 py-2 text-sm font-semibold text-white" : "rounded-md bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-200",
          "aria-label": candidate.description ? `${candidate.label}: ${candidate.description}` : candidate.label,
          title: candidate.description,
          type: "button",
          onClick: () => setActiveTab(candidate.id),
          children: candidate.label
        },
        candidate.id
      )) }),
      tab?.render ? null : /* @__PURE__ */ jsxs4("div", { className: "flex gap-2", children: [
        /* @__PURE__ */ jsx4(
          CopyButton,
          {
            className: "rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold",
            value: rendered,
            variant: "outline"
          }
        ),
        /* @__PURE__ */ jsx4(
          Button,
          {
            className: "rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold",
            type: "button",
            variant: "outline",
            onClick: () => downloadJson(rendered),
            children: "Download"
          }
        )
      ] })
    ] }),
    customRendered ?? /* @__PURE__ */ jsx4("pre", { className: "mt-4 max-h-[42rem] overflow-auto rounded-md bg-zinc-950 p-4 text-sm leading-6 text-zinc-50", children: rendered })
  ] });
}
function mergeTabs(defaultTabs, customTabs) {
  const customById = new Map(customTabs.map((tab) => [tab.id, tab]));
  const merged = defaultTabs.map((tab) => ({ ...tab, ...customById.get(tab.id) }));
  const defaultIds = new Set(defaultTabs.map((tab) => tab.id));
  return [...merged, ...customTabs.filter((tab) => !defaultIds.has(tab.id))];
}
function ResponseSummary({ response }) {
  if (!response) {
    return /* @__PURE__ */ jsx4("div", { className: "mt-4", children: /* @__PURE__ */ jsx4(EmptyState, { children: "Run an operation to see the response summary." }) });
  }
  const value = asObject(response.value);
  const title = stringValue(value.title) ?? response.operation;
  const message = stringValue(value.message);
  const summary = asObject(value.summary);
  const summaryEntries = Object.entries(summary).filter(
    ([, entryValue]) => isDisplayableScalar(entryValue)
  );
  const resultEntries = Object.entries(value).filter(([key]) => !["title", "message", "summary", "operation", "result"].includes(key)).slice(0, 8);
  return /* @__PURE__ */ jsxs4("div", { className: "mt-4 space-y-5", children: [
    /* @__PURE__ */ jsx4("div", { className: "rounded-md border border-zinc-200 bg-zinc-50 p-4", children: /* @__PURE__ */ jsxs4("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [
      /* @__PURE__ */ jsxs4("div", { children: [
        /* @__PURE__ */ jsx4("p", { className: "text-xs font-semibold uppercase text-zinc-500", children: "Operation result" }),
        /* @__PURE__ */ jsx4("h2", { className: "mt-1 text-lg font-semibold text-zinc-950", children: title }),
        message ? /* @__PURE__ */ jsx4("p", { className: "mt-2 max-w-3xl text-sm leading-6 text-zinc-600", children: message }) : null
      ] }),
      /* @__PURE__ */ jsx4(Badge, { tone: response.diagnostics.length > 0 ? "amber" : "emerald", children: response.diagnostics.length > 0 ? `${response.diagnostics.length} diagnostics` : "No diagnostics" })
    ] }) }),
    summaryEntries.length > 0 ? /* @__PURE__ */ jsx4("div", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3", children: summaryEntries.map(([key, entryValue]) => /* @__PURE__ */ jsx4(
      StatCard,
      {
        label: humanizeKey2(key),
        value: formatScalar(entryValue),
        detail: key
      },
      key
    )) }) : null,
    resultEntries.length > 0 ? /* @__PURE__ */ jsxs4("div", { className: "rounded-md border border-zinc-200 bg-white", children: [
      /* @__PURE__ */ jsx4("div", { className: "border-b border-zinc-200 px-4 py-3", children: /* @__PURE__ */ jsx4("h3", { className: "text-sm font-semibold text-zinc-950", children: "Response contents" }) }),
      /* @__PURE__ */ jsx4("dl", { className: "divide-y divide-zinc-100", children: resultEntries.map(([key, entryValue]) => /* @__PURE__ */ jsxs4("div", { className: "grid gap-1 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)]", children: [
        /* @__PURE__ */ jsx4("dt", { className: "text-sm font-medium text-zinc-600", children: humanizeKey2(key) }),
        /* @__PURE__ */ jsx4("dd", { className: "min-w-0 break-words text-sm text-zinc-950", children: summarizeValue(entryValue) })
      ] }, key)) })
    ] }) : null,
    response.artifacts.length > 0 ? /* @__PURE__ */ jsxs4("div", { className: "rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700", children: [
      response.artifacts.length,
      " artifact",
      response.artifacts.length === 1 ? "" : "s",
      " attached."
    ] }) : null
  ] });
}
function downloadJson(text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "surface-response.json";
  anchor.click();
  URL.revokeObjectURL(url);
}
function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function stringValue(value) {
  return typeof value === "string" ? value : void 0;
}
function isDisplayableScalar(value) {
  return value == null || ["string", "number", "boolean"].includes(typeof value);
}
function formatScalar(value) {
  if (value == null) {
    return "n/a";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
  return String(value);
}
function summarizeValue(value) {
  if (Array.isArray(value)) {
    return `${value.length} ${value.length === 1 ? "item" : "items"}`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    return `${keys.length} ${keys.length === 1 ? "field" : "fields"}${keys.length > 0 ? `: ${keys.slice(0, 6).join(", ")}` : ""}`;
  }
  return formatScalar(value);
}
function humanizeKey2(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_.]/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

// src/BenchmarkPanel.tsx
import { useMemo as useMemo2, useState as useState4 } from "react";
import { Fragment, jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
function BenchmarkPanel({
  config,
  runtimeMode
}) {
  const scenarios = config.benchmarkScenarios ?? [];
  const runnableScenarios = useMemo2(
    () => scenarios.filter((scenario) => {
      if (!scenario.runtimeModes?.length) {
        return true;
      }
      return scenario.runtimeModes.includes(runtimeMode);
    }),
    [runtimeMode, scenarios]
  );
  const [selectedScenarioId, setSelectedScenarioId] = useState4(scenarios[0]?.id ?? "");
  const [result, setResult] = useState4(null);
  const [error, setError] = useState4(null);
  const [running, setRunning] = useState4(false);
  const selectedScenario = runnableScenarios.find((scenario) => scenario.id === selectedScenarioId) ?? runnableScenarios[0] ?? scenarios.find((scenario) => scenario.id === selectedScenarioId) ?? scenarios[0];
  const selectedScenarioRunnable = Boolean(
    selectedScenario && (!selectedScenario.runtimeModes?.length || selectedScenario.runtimeModes.includes(runtimeMode))
  );
  const resultJson = JSON.stringify(result ?? {}, null, 2);
  async function runBenchmark() {
    if (!selectedScenario) {
      return;
    }
    if (!selectedScenarioRunnable) {
      setError(`Scenario ${selectedScenario.label} is not configured for ${runtimeMode}.`);
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const warmupIterations = selectedScenario.warmupIterations ?? 3;
      for (let index = 0; index < warmupIterations; index += 1) {
        await runOperation(config, runtimeMode, selectedScenario.operation, selectedScenario.input);
      }
      let lastValue = null;
      const start = performance.now();
      for (let index = 0; index < selectedScenario.iterations; index += 1) {
        const response = await runOperation(
          config,
          runtimeMode,
          selectedScenario.operation,
          selectedScenario.input
        );
        lastValue = response.value;
      }
      const totalMs = performance.now() - start;
      setResult({
        packageName: config.library,
        scenarioId: selectedScenario.id,
        scenarioLabel: selectedScenario.label,
        operation: selectedScenario.operation,
        runtimeMode,
        iterations: selectedScenario.iterations,
        warmupIterations,
        totalMs,
        averageMs: totalMs / selectedScenario.iterations,
        opsPerSecond: selectedScenario.iterations / totalMs * 1e3,
        outputCount: outputCountAtPath(lastValue, selectedScenario.outputCountPath),
        userAgent: typeof navigator === "undefined" ? "unknown" : navigator.userAgent,
        measuredAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Benchmark failed");
    } finally {
      setRunning(false);
    }
  }
  if (scenarios.length === 0) {
    return /* @__PURE__ */ jsx5("div", { className: "mt-4", children: /* @__PURE__ */ jsx5(EmptyState, { children: "No benchmark scenarios are configured for this package." }) });
  }
  return /* @__PURE__ */ jsxs5("div", { className: "mt-4 space-y-5", children: [
    /* @__PURE__ */ jsxs5("div", { className: "rounded-md border border-zinc-200 bg-zinc-50 p-4", children: [
      /* @__PURE__ */ jsxs5("div", { className: "grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end", children: [
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx5(
            "label",
            {
              className: "text-xs font-semibold uppercase text-zinc-500",
              htmlFor: "benchmark-scenario",
              children: "Scenario"
            }
          ),
          /* @__PURE__ */ jsx5(
            "select",
            {
              className: "mt-2 min-h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm",
              id: "benchmark-scenario",
              value: selectedScenario?.id ?? "",
              onChange: (event) => setSelectedScenarioId(event.target.value),
              children: scenarios.map((scenario) => /* @__PURE__ */ jsx5("option", { value: scenario.id, children: scenario.label }, scenario.id))
            }
          ),
          selectedScenario?.description ? /* @__PURE__ */ jsx5("p", { className: "mt-2 text-sm leading-6 text-zinc-600", children: selectedScenario.description }) : null,
          /* @__PURE__ */ jsxs5("p", { className: "mt-1 font-mono text-xs text-zinc-500", children: [
            selectedScenario?.operation ?? "operation",
            " \xB7 ",
            runtimeMode
          ] })
        ] }),
        /* @__PURE__ */ jsxs5("div", { className: "flex flex-wrap gap-2", children: [
          /* @__PURE__ */ jsx5(
            Button,
            {
              className: "rounded-md bg-zinc-950 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50",
              disabled: running || !selectedScenarioRunnable,
              type: "button",
              onClick: () => void runBenchmark(),
              children: running ? "Running" : "Run Benchmark"
            }
          ),
          /* @__PURE__ */ jsx5(
            CopyButton,
            {
              className: "rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold",
              value: resultJson,
              variant: "outline"
            }
          ),
          /* @__PURE__ */ jsx5(
            Button,
            {
              className: "rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold",
              disabled: !result,
              type: "button",
              variant: "outline",
              onClick: () => downloadJson2(resultJson),
              children: "Export"
            }
          )
        ] })
      ] }),
      !selectedScenarioRunnable ? /* @__PURE__ */ jsx5("p", { className: "mt-3 text-sm text-amber-700", children: "This scenario is not configured for the current runtime mode." }) : null,
      error ? /* @__PURE__ */ jsx5("p", { className: "mt-3 text-sm text-rose-700", children: error }) : null
    ] }),
    result ? /* @__PURE__ */ jsxs5(Fragment, { children: [
      /* @__PURE__ */ jsxs5("div", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3", children: [
        /* @__PURE__ */ jsx5(
          StatCard,
          {
            label: "Total",
            value: `${result.totalMs.toFixed(2)} ms`,
            detail: "elapsed wall-clock time"
          }
        ),
        /* @__PURE__ */ jsx5(
          StatCard,
          {
            label: "Average",
            value: `${result.averageMs.toFixed(2)} ms`,
            detail: "per operation"
          }
        ),
        /* @__PURE__ */ jsx5(StatCard, { label: "Throughput", value: result.opsPerSecond.toFixed(2), detail: "ops/sec" }),
        /* @__PURE__ */ jsx5(
          StatCard,
          {
            label: "Iterations",
            value: String(result.iterations),
            detail: `${result.warmupIterations} warmup`
          }
        ),
        /* @__PURE__ */ jsx5(
          StatCard,
          {
            label: "Output Count",
            value: result.outputCount == null ? "n/a" : String(result.outputCount),
            detail: "selected path"
          }
        ),
        /* @__PURE__ */ jsx5(StatCard, { label: "Runtime", value: result.runtimeMode, detail: result.packageName })
      ] }),
      /* @__PURE__ */ jsx5("pre", { className: "max-h-[28rem] overflow-auto rounded-md bg-zinc-950 p-4 text-sm leading-6 text-zinc-50", children: resultJson })
    ] }) : /* @__PURE__ */ jsx5(EmptyState, { children: "Benchmarks run only when started from this tab." })
  ] });
}
function outputCountAtPath(value, path) {
  if (!path?.length) {
    return countValue(value);
  }
  let cursor = value;
  for (const segment of path) {
    if (!cursor || typeof cursor !== "object") {
      return null;
    }
    cursor = cursor[segment];
  }
  return countValue(cursor);
}
function countValue(value) {
  if (Array.isArray(value)) {
    return value.length;
  }
  if (value && typeof value === "object") {
    return Object.keys(value).length;
  }
  if (typeof value === "string") {
    return value.length;
  }
  return null;
}
function downloadJson2(text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "package-benchmark.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

// src/TextResultPanels.tsx
import { jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function createTextResultTabs(config) {
  return [
    {
      id: "summary",
      label: "Summary",
      render: (response) => /* @__PURE__ */ jsx6(TextResultPanel, { config, response })
    }
  ];
}
function TextResultPanel({
  config,
  response
}) {
  if (!response) {
    return /* @__PURE__ */ jsx6("div", { className: "mt-4", children: /* @__PURE__ */ jsx6(EmptyState, { children: "Run a text operation to see the formatted result." }) });
  }
  const value = asRecord(response.value);
  const presentation = config.primaryOperations[response.operation];
  const title = stringValue2(value.title) ?? presentation?.title ?? response.operation;
  const message = stringValue2(value.message);
  const explanation = presentation?.explanation?.(response.value);
  const summary = asRecord(value.summary);
  const summaryEntries = summaryEntriesFor(summary, presentation?.summaryFields);
  const lists = (presentation?.listFields ?? defaultListFields(value)).map((field) => ({ field, value: resolveField(value, field) })).filter((entry) => Array.isArray(entry.value) && entry.value.length > 0);
  const objects = (presentation?.objectFields ?? defaultObjectFields(value)).map((field) => ({ field, value: resolveField(value, field) })).filter((entry) => isRenderableObjectSection(entry.value));
  return /* @__PURE__ */ jsxs6("div", { className: "mt-4 space-y-5", children: [
    /* @__PURE__ */ jsx6("div", { className: "rounded-md border border-zinc-200 bg-zinc-50 p-4", children: /* @__PURE__ */ jsxs6("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [
      /* @__PURE__ */ jsxs6("div", { children: [
        /* @__PURE__ */ jsxs6("p", { className: "text-xs font-semibold uppercase text-zinc-500", children: [
          config.library,
          " result"
        ] }),
        /* @__PURE__ */ jsx6("h2", { className: "mt-1 text-lg font-semibold text-zinc-950", children: title }),
        message ? /* @__PURE__ */ jsx6("p", { className: "mt-2 max-w-3xl text-sm leading-6 text-zinc-600", children: message }) : null
      ] }),
      /* @__PURE__ */ jsx6(Badge, { tone: response.diagnostics.length > 0 ? "amber" : "emerald", children: response.diagnostics.length > 0 ? `${response.diagnostics.length} diagnostics` : "No diagnostics" })
    ] }) }),
    summaryEntries.length > 0 ? /* @__PURE__ */ jsx6("div", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-3", children: summaryEntries.map(([key, entryValue]) => /* @__PURE__ */ jsx6(
      StatCard,
      {
        label: humanizeKey3(key),
        value: formatScalar2(entryValue),
        detail: key
      },
      key
    )) }) : null,
    explanation ? /* @__PURE__ */ jsxs6("section", { className: "rounded-md border border-sky-200 bg-sky-50 p-4", children: [
      /* @__PURE__ */ jsx6("h3", { className: "text-sm font-semibold text-sky-950", children: "What happened" }),
      /* @__PURE__ */ jsx6("p", { className: "mt-2 text-sm leading-6 text-sky-900", children: explanation })
    ] }) : null,
    lists.map(({ field, value: value2 }) => /* @__PURE__ */ jsx6(ListSection, { field, values: value2 }, field)),
    objects.map(({ field, value: value2 }) => /* @__PURE__ */ jsx6(ObjectSection, { field, value: value2 }, field)),
    summaryEntries.length === 0 && lists.length === 0 && objects.length === 0 ? /* @__PURE__ */ jsx6(
      ObjectSection,
      {
        field: "result",
        value: asRecord(value.result).result ?? value.result ?? value
      }
    ) : null
  ] });
}
function ListSection({ field, values }) {
  return /* @__PURE__ */ jsxs6("section", { className: "overflow-hidden rounded-md border border-zinc-200 bg-white", children: [
    /* @__PURE__ */ jsxs6("div", { className: "flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3", children: [
      /* @__PURE__ */ jsx6("h3", { className: "text-sm font-semibold text-zinc-950", children: humanizeKey3(lastPathPart(field)) }),
      /* @__PURE__ */ jsxs6(Badge, { children: [
        values.length,
        " ",
        values.length === 1 ? "item" : "items"
      ] })
    ] }),
    /* @__PURE__ */ jsx6("ol", { className: "divide-y divide-zinc-100", children: values.slice(0, 12).map((entry, index) => /* @__PURE__ */ jsx6("li", { className: "px-4 py-3 text-sm text-zinc-800", children: renderCompactValue(entry) }, index)) }),
    values.length > 12 ? /* @__PURE__ */ jsxs6("p", { className: "border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500", children: [
      "Showing 12 of ",
      values.length,
      ". Open JSON for the full response."
    ] }) : null
  ] });
}
function ObjectSection({ field, value }) {
  const object = asRecord(value);
  const entries = Object.entries(object).filter(([, entryValue]) => entryValue !== void 0);
  if (entries.length === 0) {
    return null;
  }
  return /* @__PURE__ */ jsxs6("section", { className: "overflow-hidden rounded-md border border-zinc-200 bg-white", children: [
    /* @__PURE__ */ jsx6("div", { className: "border-b border-zinc-200 px-4 py-3", children: /* @__PURE__ */ jsx6("h3", { className: "text-sm font-semibold text-zinc-950", children: humanizeKey3(lastPathPart(field)) }) }),
    /* @__PURE__ */ jsx6("dl", { className: "divide-y divide-zinc-100", children: entries.slice(0, 16).map(([key, entryValue]) => /* @__PURE__ */ jsxs6("div", { className: "grid gap-1 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)]", children: [
      /* @__PURE__ */ jsx6("dt", { className: "text-sm font-medium text-zinc-600", children: humanizeKey3(key) }),
      /* @__PURE__ */ jsx6("dd", { className: "min-w-0 break-words text-sm text-zinc-950", children: renderCompactValue(entryValue) })
    ] }, key)) }),
    entries.length > 16 ? /* @__PURE__ */ jsxs6("p", { className: "border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500", children: [
      "Showing 16 of ",
      entries.length,
      " fields. Open JSON for the full response."
    ] }) : null
  ] });
}
function renderCompactValue(value) {
  if (isDisplayableScalar2(value)) {
    return formatScalar2(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "No items";
    }
    if (value.every(isDisplayableScalar2)) {
      return value.map(formatScalar2).join(", ");
    }
    return /* @__PURE__ */ jsxs6("div", { className: "space-y-2", children: [
      value.slice(0, 4).map((entry, index) => /* @__PURE__ */ jsx6("div", { className: "rounded-md bg-zinc-50 px-3 py-2", children: renderCompactValue(entry) }, index)),
      value.length > 4 ? /* @__PURE__ */ jsxs6("p", { className: "text-xs text-zinc-500", children: [
        "+",
        value.length - 4,
        " more"
      ] }) : null
    ] });
  }
  const object = asRecord(value);
  const title = stringValue2(object.text) ?? stringValue2(object.label) ?? stringValue2(object.id) ?? stringValue2(object.term);
  const score = numberValue(object.score) ?? numberValue(object.similarity) ?? numberValue(object.probability) ?? numberValue(object.weight);
  const detailEntries = Object.entries(object).filter(
    ([key]) => !["text", "label", "id", "term", "score", "similarity", "probability", "weight"].includes(
      key
    )
  ).slice(0, 5);
  return /* @__PURE__ */ jsxs6("div", { className: "min-w-0", children: [
    title ? /* @__PURE__ */ jsx6("p", { className: "break-words font-medium text-zinc-950", children: title }) : null,
    score != null ? /* @__PURE__ */ jsxs6("p", { className: "mt-1 text-xs tabular-nums text-zinc-500", children: [
      "score ",
      formatScalar2(score)
    ] }) : null,
    detailEntries.length > 0 ? /* @__PURE__ */ jsx6("dl", { className: "mt-2 grid gap-1", children: detailEntries.map(([key, entryValue]) => /* @__PURE__ */ jsxs6("div", { className: "grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)]", children: [
      /* @__PURE__ */ jsx6("dt", { className: "text-xs font-medium text-zinc-500", children: humanizeKey3(key) }),
      /* @__PURE__ */ jsx6("dd", { className: "min-w-0 break-words text-xs text-zinc-700", children: summarizeValue2(entryValue) })
    ] }, key)) }) : null,
    !title && score == null && detailEntries.length === 0 ? /* @__PURE__ */ jsx6("pre", { className: "max-h-48 overflow-auto rounded-md bg-zinc-950 p-3 text-xs leading-5 text-zinc-50", children: JSON.stringify(value, null, 2) }) : null
  ] });
}
function summaryEntriesFor(summary, fields) {
  if (fields?.length) {
    return fields.map((field) => [field, resolveField(summary, field)]).filter(([, value]) => isDisplayableScalar2(value));
  }
  return Object.entries(summary).filter(([, value]) => isDisplayableScalar2(value));
}
function defaultListFields(value) {
  return [
    "predictions",
    "answers",
    "keywords",
    "results",
    "segments",
    "tokens",
    "chunks",
    "terms",
    "entities",
    "relations",
    "events"
  ].filter((field) => Array.isArray(resolveField(value, field)));
}
function defaultObjectFields(value) {
  return [
    "model",
    "metadata",
    "diagnostics",
    "embedding",
    "statistics",
    "language",
    "summary",
    "result"
  ].filter((field) => isRenderableObjectSection(resolveField(value, field)));
}
function resolveField(value, field) {
  const candidates = [
    value,
    asRecord(value.result),
    asRecord(asRecord(value.result).result),
    asRecord(value.summary)
  ];
  for (const candidate of candidates) {
    const resolved = getPath(candidate, field);
    if (resolved !== void 0) {
      return resolved;
    }
  }
  return void 0;
}
function getPath(value, path) {
  return path.split(".").reduce((current, segment) => {
    const object = asRecord(current);
    return Object.prototype.hasOwnProperty.call(object, segment) ? object[segment] : void 0;
  }, value);
}
function isRenderableObjectSection(value) {
  return Boolean(
    value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0
  );
}
function summarizeValue2(value) {
  if (isDisplayableScalar2(value)) {
    return formatScalar2(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "No items";
    }
    if (value.every(isDisplayableScalar2)) {
      return value.map(formatScalar2).join(", ");
    }
    return `${value.length} ${value.length === 1 ? "item" : "items"}`;
  }
  const keys = Object.keys(asRecord(value));
  return `${keys.length} ${keys.length === 1 ? "field" : "fields"}${keys.length > 0 ? `: ${keys.slice(0, 5).join(", ")}` : ""}`;
}
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function stringValue2(value) {
  return typeof value === "string" ? value : void 0;
}
function numberValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function isDisplayableScalar2(value) {
  return value == null || ["string", "number", "boolean"].includes(typeof value);
}
function formatScalar2(value) {
  if (value == null) {
    return "n/a";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
  return String(value);
}
function humanizeKey3(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_.]/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}
function lastPathPart(value) {
  const parts = value.split(".");
  return parts[parts.length - 1] ?? value;
}

// src/PackageSurfaceWorkbench.tsx
import { useEffect, useMemo as useMemo3, useState as useState5 } from "react";
import { jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
function readQuery(key) {
  if (typeof window === "undefined") {
    return null;
  }
  return new URLSearchParams(window.location.search).get(key);
}
function initialPresetId(config) {
  const presetFromQuery = readQuery("preset");
  if (config.presets?.some((preset) => preset.id === presetFromQuery)) {
    return presetFromQuery;
  }
  return null;
}
function initialOperationId(config) {
  const presetFromQuery = config.presets?.find((preset) => preset.id === readQuery("preset"));
  const defaultPreset = config.presets?.find((preset) => preset.id === config.defaultPresetId);
  return presetFromQuery?.operation ?? readQuery("operation") ?? defaultPreset?.operation ?? config.defaultOperation ?? "describe";
}
function PackageSurfaceWorkbench({ config }) {
  const runtimeFromUrl = readRuntimeMode(config);
  const [runtimeMode, setRuntimeMode] = useState5(runtimeFromUrl);
  const [wasmState, setWasmState] = useState5(config.wasm ? "loading" : "disabled");
  const [serverState, setServerState] = useState5("loading");
  const [health, setHealth] = useState5(null);
  const [surface, setSurface] = useState5(null);
  const [models, setModels] = useState5([]);
  const [selectedModel, setSelectedModel] = useState5("");
  const [selectedPresetId, setSelectedPresetId] = useState5(
    () => initialPresetId(config)
  );
  const [selectedOperation, setSelectedOperation] = useState5(() => initialOperationId(config));
  const [input, setInput] = useState5("{}");
  const [response, setResponse] = useState5(null);
  const [error, setError] = useState5(null);
  const [running, setRunning] = useState5(false);
  useEffect(() => {
    let cancelled = false;
    let selectionInitialized = false;
    const initializeSurfaceSelection = (nextSurface) => {
      if (selectionInitialized) return;
      selectionInitialized = true;
      initializeSelection(
        nextSurface,
        selectedOperation,
        selectedPresetId,
        setSelectedOperation,
        setSelectedPresetId,
        setInput,
        config
      );
    };
    if (config.wasm) {
      initializeWasmSurface(config).then((nextSurface) => {
        if (cancelled) return;
        setSurface((current) => current ?? nextSurface);
        initializeSurfaceSelection(nextSurface);
        setWasmState("ready");
      }).catch(() => {
        if (!cancelled) setWasmState("error");
      });
    }
    Promise.all([
      fetchHealth(config, "overview-server"),
      fetchServerSurface(config, "overview-server"),
      fetchModelCatalog(config, "overview-server")
    ]).then(([nextHealth, nextSurface, nextModels]) => {
      if (cancelled) return;
      setHealth(nextHealth);
      setSurface((current) => current ?? nextSurface);
      initializeSurfaceSelection(nextSurface);
      setModels(nextModels);
      setSelectedModel(nextModels[0]?.id ?? "");
      setServerState(nextHealth.ok === false ? "error" : "ready");
    }).catch(() => {
      if (!cancelled) setServerState("error");
    });
    return () => {
      cancelled = true;
    };
  }, [config]);
  const operations = useMemo3(
    () => orderedOperations(surface?.operations ?? [], config.featuredOperations),
    [surface, config.featuredOperations]
  );
  const operationGroups = useMemo3(
    () => groupedOperations(operations, config.operationGroups),
    [operations, config.operationGroups]
  );
  const scenarioGroups = useMemo3(
    () => groupedScenarioOptions(operations, operationGroups, config.presets),
    [operations, operationGroups, config.presets]
  );
  const operation = useMemo3(
    () => operations.find((candidate) => candidate.id === selectedOperation) ?? operations[0] ?? null,
    [operations, selectedOperation]
  );
  const selectedScenario = selectedPresetId ? presetScenarioValue(selectedPresetId) : operationScenarioValue(selectedOperation);
  const parsedInput = useMemo3(() => parseInputOrNull(input), [input]);
  const wasmAvailable = Boolean(config.wasm) && wasmState === "ready";
  const overviewServerAvailable = serverState === "ready";
  const selectedOperationRuntimeSupported = operationSupportsRuntime(operation, runtimeMode);
  const selectedRuntimeAvailable = runtimeMode === "client-wasm" ? wasmAvailable : runtimeMode === "overview-server" ? overviewServerAvailable : true;
  const runDisabledReason = runtimeDisabledReason(
    runtimeMode,
    wasmAvailable,
    overviewServerAvailable,
    operations.length,
    operation
  );
  const canRun = selectedRuntimeAvailable && selectedOperationRuntimeSupported && operations.length > 0;
  useEffect(() => {
    if (operation && !selectedOperation) {
      chooseOperation(operation.id);
    }
  }, [operation, selectedOperation]);
  useEffect(() => {
    if (runtimeMode === "client-wasm" && wasmState === "error" && overviewServerAvailable) {
      chooseRuntime("overview-server");
      return;
    }
    if (runtimeMode === "client-wasm" && operation && !operation.wasmSupported && overviewServerAvailable) {
      chooseRuntime("overview-server");
      return;
    }
    if (runtimeMode === "overview-server" && serverState === "error" && wasmAvailable) {
      chooseRuntime("client-wasm");
    }
  }, [operation, overviewServerAvailable, runtimeMode, serverState, wasmAvailable, wasmState]);
  function chooseRuntime(nextMode) {
    setRuntimeMode(nextMode);
    writeQuery({ runtime: nextMode });
  }
  function chooseOperation(nextOperation) {
    setSelectedOperation(nextOperation);
    setSelectedPresetId(null);
    writeQuery({ operation: nextOperation, preset: null });
    const next = operations.find((candidate) => candidate.id === nextOperation);
    setInput(
      storedInput(config.library, nextOperation) ?? JSON.stringify(next?.exampleRequest ?? {}, null, 2)
    );
    setResponse(null);
    setError(null);
  }
  function applyPreset(preset) {
    setSelectedOperation(preset.operation);
    setSelectedPresetId(preset.id);
    setInput(JSON.stringify(preset.input, null, 2));
    writeQuery({ operation: preset.operation, preset: preset.id });
    setResponse(null);
    setError(null);
  }
  function chooseScenario(nextScenario) {
    if (nextScenario.startsWith("preset:")) {
      const presetId = nextScenario.slice("preset:".length);
      const preset = config.presets?.find((candidate) => candidate.id === presetId);
      if (preset) {
        applyPreset(preset);
      }
      return;
    }
    if (nextScenario.startsWith("operation:")) {
      chooseOperation(nextScenario.slice("operation:".length));
    }
  }
  function patchInput(path, value) {
    setInput((currentInput) => {
      try {
        const parsed = JSON.parse(currentInput || "{}");
        const patched = patchValue(parsed, path, value);
        const nextInput = JSON.stringify(patched, null, 2);
        persistDraftInput(nextInput);
        return nextInput;
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
        return currentInput;
      }
    });
  }
  function setInputValue(value) {
    const nextInput = JSON.stringify(value, null, 2);
    setInput(nextInput);
    persistDraftInput(nextInput);
  }
  function persistDraftInput(nextInput) {
    if (!selectedPresetId) {
      persistInput(config.library, selectedOperation, nextInput);
    }
  }
  async function run() {
    if (!canRun) {
      setError(runDisabledReason ?? "No runnable runtime is available for this package.");
      return;
    }
    setRunning(true);
    setResponse(null);
    setError(null);
    try {
      const payload = JSON.parse(input || "{}");
      persistDraftInput(input);
      const result = await runOperation(config, runtimeMode, selectedOperation, payload);
      setResponse(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Operation failed");
    } finally {
      setRunning(false);
    }
  }
  const childContext = {
    input: parsedInput ?? {},
    inputJson: input,
    response,
    selectedOperation,
    runtimeMode,
    patchInput,
    setInput: setInputValue,
    setInputJson: (nextInput) => {
      setInput(nextInput);
      persistDraftInput(nextInput);
    }
  };
  const children = typeof config.children === "function" ? config.children(childContext) : config.children;
  const resultTabs = useMemo3(() => benchmarkResultTabs(config, runtimeMode), [config, runtimeMode]);
  const sidePanels = {
    runtime: config.workbench?.sidePanels?.runtime ?? true,
    models: config.workbench?.sidePanels?.models ?? true,
    files: config.workbench?.sidePanels?.files ?? true,
    support: config.workbench?.sidePanels?.support ?? true
  };
  const hasSidePanel = sidePanels.runtime || sidePanels.models || sidePanels.files || sidePanels.support;
  const layoutClass = config.workbench?.layout === "focused" || !hasSidePanel ? "mx-auto grid max-w-screen-2xl gap-5 px-5 py-5 xl:grid-cols-[minmax(420px,0.85fr)_minmax(0,1.15fr)]" : "mx-auto grid max-w-screen-2xl gap-5 px-5 py-5 xl:grid-cols-[minmax(380px,0.8fr)_minmax(0,1.2fr)_360px]";
  return /* @__PURE__ */ jsxs7("main", { className: "min-h-screen bg-zinc-50 text-zinc-950", children: [
    /* @__PURE__ */ jsx7("section", { className: "border-b border-zinc-200 bg-white", children: /* @__PURE__ */ jsxs7("div", { className: "mx-auto flex max-w-screen-2xl flex-col gap-4 px-5 py-5 lg:flex-row lg:items-center lg:justify-between", children: [
      /* @__PURE__ */ jsxs7("div", { className: "min-w-0", children: [
        /* @__PURE__ */ jsx7("p", { className: "text-xs font-semibold uppercase tracking-wide text-teal-700", children: "Package workbench" }),
        /* @__PURE__ */ jsx7("h1", { className: "mt-1 break-words text-2xl font-semibold", children: config.title }),
        /* @__PURE__ */ jsx7("p", { className: "mt-2 max-w-4xl text-sm leading-6 text-zinc-600", children: config.description })
      ] }),
      /* @__PURE__ */ jsx7(
        RuntimeButtons,
        {
          config,
          operation,
          runtimeMode,
          serverState,
          wasmState,
          onRuntimeMode: chooseRuntime
        }
      )
    ] }) }),
    /* @__PURE__ */ jsxs7("section", { className: layoutClass, children: [
      /* @__PURE__ */ jsxs7("div", { className: "space-y-5", children: [
        /* @__PURE__ */ jsx7(
          OperationWorkbench,
          {
            canRun,
            error,
            input,
            operation,
            operationGroups,
            operations,
            presets: config.presets,
            running,
            runDisabledReason,
            selectedOperation,
            inputChrome: config.workbench?.inputChrome,
            showLandscapeContract: config.workbench?.showLandscapeContract,
            visibleInputFields: config.workbench?.inputFields?.[selectedOperation],
            onInputChange: (nextInput) => {
              setInput(nextInput);
              persistDraftInput(nextInput);
            },
            onPreset: applyPreset,
            onRun: () => void run(),
            onSelectScenario: chooseScenario,
            onSelectOperation: chooseOperation,
            scenarioGroups,
            selectedScenario
          }
        ),
        children
      ] }),
      /* @__PURE__ */ jsx7(ResultViewer, { response, resultTabs }),
      hasSidePanel ? /* @__PURE__ */ jsxs7("aside", { className: "space-y-5", children: [
        sidePanels.runtime ? /* @__PURE__ */ jsx7(
          RuntimePanel,
          {
            config,
            health,
            serverState,
            surface,
            wasmState
          }
        ) : null,
        sidePanels.models ? /* @__PURE__ */ jsx7(
          ModelSelector,
          {
            models,
            selectedModel,
            onSelectModel: setSelectedModel
          }
        ) : null,
        sidePanels.files ? /* @__PURE__ */ jsx7(
          FileInputs,
          {
            definitions: config.fileInputs ?? defaultFileInputs(config),
            onPatch: patchInput
          }
        ) : null,
        sidePanels.support ? /* @__PURE__ */ jsx7(SupportPanel, { operations }) : null
      ] }) : null
    ] })
  ] });
}
function benchmarkResultTabs(config, runtimeMode) {
  if (!config.benchmarkScenarios?.length) {
    return config.resultTabs;
  }
  return [
    ...config.resultTabs ?? [],
    {
      id: "benchmarks",
      label: "Benchmarks",
      render: () => /* @__PURE__ */ jsx7(BenchmarkPanel, { config, runtimeMode })
    }
  ];
}
function RuntimeButtons({
  config,
  operation,
  runtimeMode,
  serverState,
  wasmState,
  onRuntimeMode
}) {
  return /* @__PURE__ */ jsxs7(
    "div",
    {
      className: "inline-grid overflow-hidden rounded-md border border-zinc-300 bg-white sm:grid-cols-3",
      role: "group",
      "aria-label": "Runtime mode",
      "aria-busy": wasmState === "loading" || serverState === "loading",
      children: [
        /* @__PURE__ */ jsx7(
          ModeButton,
          {
            active: runtimeMode === "client-wasm",
            disabled: !config.wasm || wasmState === "error" || operation?.wasmSupported === false,
            onClick: () => onRuntimeMode("client-wasm"),
            children: "Client WASM"
          }
        ),
        /* @__PURE__ */ jsx7(
          ModeButton,
          {
            active: runtimeMode === "overview-server",
            disabled: serverState === "error" || operation?.serverSupported === false,
            onClick: () => onRuntimeMode("overview-server"),
            children: "Overview Server"
          }
        ),
        /* @__PURE__ */ jsx7(
          ModeButton,
          {
            active: runtimeMode === "standalone-server",
            disabled: operation?.serverSupported === false,
            onClick: () => onRuntimeMode("standalone-server"),
            children: "Standalone Server"
          }
        )
      ]
    }
  );
}
function ModeButton(props) {
  return /* @__PURE__ */ jsx7(
    UnstyledButton,
    {
      className: props.active ? "px-3 py-2 text-sm font-medium bg-zinc-950 text-white" : "px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50",
      disabled: props.disabled,
      type: "button",
      onClick: props.onClick,
      children: props.children
    }
  );
}
function RuntimePanel({
  config,
  health,
  serverState,
  surface,
  wasmState
}) {
  return /* @__PURE__ */ jsxs7("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
    /* @__PURE__ */ jsx7("h2", { className: "text-sm font-semibold text-zinc-950", children: "Runtime" }),
    /* @__PURE__ */ jsxs7("dl", { className: "mt-3 grid gap-3 text-sm", children: [
      /* @__PURE__ */ jsx7(
        StatusRow,
        {
          label: "Client WASM",
          state: wasmState,
          detail: "Runs the generated browser WASM package."
        }
      ),
      /* @__PURE__ */ jsx7(
        StatusRow,
        {
          label: "Overview Server",
          state: serverState,
          detail: `Calls ${config.server?.scopedRoute ?? "/api/rust/packages/<library>"}/api/run.`
        }
      ),
      /* @__PURE__ */ jsx7(
        DetailRow,
        {
          label: "Standalone Server",
          value: "Uses package server routes through the configured base URL."
        }
      ),
      /* @__PURE__ */ jsx7(DetailRow, { label: "Server URL", value: configuredServerBaseUrl(config) }),
      /* @__PURE__ */ jsx7(DetailRow, { label: "Health", value: health?.package ?? "Not loaded" }),
      /* @__PURE__ */ jsx7(DetailRow, { label: "Library", value: surface?.library ?? config.library }),
      /* @__PURE__ */ jsx7(DetailRow, { label: "Operations", value: String(surface?.operations.length ?? 0) }),
      health?.requiredFeature ? /* @__PURE__ */ jsx7(DetailRow, { label: "Feature", value: health.requiredFeature }) : null
    ] })
  ] });
}
function SupportPanel({ operations }) {
  return /* @__PURE__ */ jsxs7("section", { className: "rounded-md border border-zinc-200 bg-white p-4", children: [
    /* @__PURE__ */ jsx7("h2", { className: "text-sm font-semibold text-zinc-950", children: "Support" }),
    /* @__PURE__ */ jsx7("ul", { className: "mt-3 space-y-2 font-mono text-xs text-zinc-800", children: operations.map((candidate) => /* @__PURE__ */ jsxs7("li", { className: "rounded-md bg-zinc-50 p-2", children: [
      candidate.id,
      " \xB7 WASM ",
      candidate.wasmSupported ? "yes" : "no",
      " \xB7 server",
      " ",
      candidate.serverSupported ? "yes" : "no"
    ] }, candidate.id)) })
  ] });
}
function StatusRow({ label, state, detail }) {
  return /* @__PURE__ */ jsxs7("div", { children: [
    /* @__PURE__ */ jsx7(
      DetailRow,
      {
        label,
        value: state === "ready" ? "Ready" : state === "error" ? "Unavailable" : state === "disabled" ? "Disabled" : "Loading"
      }
    ),
    detail ? /* @__PURE__ */ jsx7("p", { className: "mt-1 text-xs leading-5 text-zinc-500", children: detail }) : null
  ] });
}
function DetailRow({ label, value }) {
  return /* @__PURE__ */ jsxs7("div", { children: [
    /* @__PURE__ */ jsx7("dt", { className: "text-xs font-semibold uppercase text-zinc-500", children: label }),
    /* @__PURE__ */ jsx7("dd", { className: "mt-1 break-words font-mono text-zinc-900", children: value })
  ] });
}
function runtimeDisabledReason(runtimeMode, wasmAvailable, overviewServerAvailable, operationCount, operation) {
  if (!wasmAvailable && !overviewServerAvailable && runtimeMode !== "standalone-server") {
    return "No runnable runtime is available for this package.";
  }
  if (operationCount === 0) {
    return "No operations are available for this package.";
  }
  if (runtimeMode === "client-wasm" && !wasmAvailable) {
    return "Client WASM is unavailable. Use Overview Server or build the generated WASM package.";
  }
  if (runtimeMode === "client-wasm" && operation?.wasmSupported === false) {
    return "This operation is server-only. Use Overview Server or Standalone Server.";
  }
  if (runtimeMode === "overview-server" && !overviewServerAvailable) {
    return "Overview Server is unavailable. Start the dev server with bun run dev.";
  }
  if ((runtimeMode === "overview-server" || runtimeMode === "standalone-server") && operation?.serverSupported === false) {
    return "This operation is not supported by the selected server runtime.";
  }
  return void 0;
}
function operationSupportsRuntime(operation, runtimeMode) {
  if (!operation) {
    return true;
  }
  if (runtimeMode === "client-wasm") {
    return operation.wasmSupported;
  }
  return operation.serverSupported;
}
function orderedOperations(operations, featured) {
  const originalRank = new Map(operations.map((operation, index) => [operation.id, index]));
  if (featured?.length) {
    const rank = new Map(featured.map((operation, index) => [operation, index]));
    return [...operations].sort(
      (left, right) => (rank.get(left.id) ?? 999) - (rank.get(right.id) ?? 999) || (originalRank.get(left.id) ?? 999) - (originalRank.get(right.id) ?? 999)
    );
  }
  return [...operations].sort(
    (left, right) => roleRank(operationRole(left)) - roleRank(operationRole(right)) || operationSortOrder(left) - operationSortOrder(right) || (originalRank.get(left.id) ?? 999) - (originalRank.get(right.id) ?? 999)
  );
}
function groupedOperations(operations, groups) {
  if (operations.length === 0) {
    return void 0;
  }
  if (!groups?.length) {
    return groupedOperationsByCuration(operations);
  }
  const byId = new Map(operations.map((operation) => [operation.id, operation]));
  const claimed = /* @__PURE__ */ new Set();
  const workbenchGroups = groups.map((group) => {
    const groupOperations = group.operations.map((operationId) => byId.get(operationId)).filter((operation) => Boolean(operation));
    for (const operation of groupOperations) {
      claimed.add(operation.id);
    }
    return {
      id: group.id,
      label: group.label,
      description: group.description,
      operations: groupOperations
    };
  }).filter((group) => group.operations.length > 0);
  const remaining = operations.filter((operation) => !claimed.has(operation.id));
  if (remaining.length > 0) {
    workbenchGroups.push({
      id: "other",
      label: "Other",
      description: void 0,
      operations: remaining
    });
  }
  return workbenchGroups.length > 1 ? workbenchGroups : void 0;
}
function groupedOperationsByCuration(operations) {
  const labels = {
    workflow: "Workflow",
    support: "Support",
    debug: "Debug"
  };
  const groups = ["workflow", "support", "debug"].map((role) => ({
    id: role,
    label: labels[role],
    description: void 0,
    operations: operations.filter((operation) => operationRole(operation) === role)
  })).filter((group) => group.operations.length > 0);
  return groups.length > 1 ? groups : void 0;
}
function operationRole(operation) {
  const role = operation.curation?.role;
  if (role === "workflow" || role === "support" || role === "debug") {
    return role;
  }
  if (operation.id === "describe") {
    return "debug";
  }
  return "workflow";
}
function operationSortOrder(operation) {
  return typeof operation.curation?.sortOrder === "number" ? operation.curation.sortOrder : operationRole(operation) === "debug" ? 900 : 100;
}
function roleRank(role) {
  return role === "workflow" ? 0 : role === "support" ? 1 : 2;
}
function groupedScenarioOptions(operations, operationGroups, presets = []) {
  if (presets.length === 0 || operations.length === 0) {
    return void 0;
  }
  const groups = operationGroups && operationGroups.length > 0 ? operationGroups : [
    {
      id: "scenarios",
      label: "Scenarios",
      description: void 0,
      operations
    }
  ];
  const operationsWithPresets = new Set(presets.map((preset) => preset.operation));
  return groups.map((group) => {
    const groupOperationIds = new Set(group.operations.map((operation) => operation.id));
    const presetOptions = presets.filter((preset) => groupOperationIds.has(preset.operation)).map((preset) => {
      const operation = group.operations.find((candidate) => candidate.id === preset.operation);
      return {
        value: presetScenarioValue(preset.id),
        kind: "preset",
        label: preset.label,
        description: preset.description,
        operationId: preset.operation,
        operationName: operation?.name ?? preset.operation
      };
    });
    const rawOperationOptions = group.operations.filter(
      (operation) => isRawScenarioOperation(group.id, operation.id, operationsWithPresets)
    ).map((operation) => ({
      value: operationScenarioValue(operation.id),
      kind: "operation",
      label: operation.name,
      description: operation.description,
      operationId: operation.id,
      operationName: operation.name
    }));
    return {
      id: group.id,
      label: group.label,
      description: group.description,
      options: [...presetOptions, ...rawOperationOptions]
    };
  }).filter((group) => group.options.length > 0);
}
function isRawScenarioOperation(groupId, operationId, operationsWithPresets) {
  return groupId === "debug" || groupId === "support" || !operationsWithPresets.has(operationId);
}
function presetScenarioValue(presetId) {
  return `preset:${presetId}`;
}
function operationScenarioValue(operationId) {
  return `operation:${operationId}`;
}
function initializeSelection(surface, current, currentPresetId, setSelectedOperation, setSelectedPresetId, setInput, config) {
  const presetFromQuery = findValidPreset(readQuery("preset"), config.presets, surface.operations);
  if (presetFromQuery) {
    setSelectedOperation(presetFromQuery.operation);
    setSelectedPresetId(presetFromQuery.id);
    setInput(JSON.stringify(presetFromQuery.input, null, 2));
    return;
  }
  const operationFromQuery = findOperation(surface.operations, readQuery("operation"));
  if (operationFromQuery) {
    setSelectedOperation(operationFromQuery.id);
    setSelectedPresetId(null);
    setInput(
      storedInput(surface.library, operationFromQuery.id) ?? JSON.stringify(operationFromQuery.exampleRequest ?? {}, null, 2)
    );
    return;
  }
  const currentPreset = findValidPreset(currentPresetId, config.presets, surface.operations);
  if (currentPreset) {
    setSelectedOperation(currentPreset.operation);
    setSelectedPresetId(currentPreset.id);
    setInput(JSON.stringify(currentPreset.input, null, 2));
    return;
  }
  const defaultPreset = findValidPreset(config.defaultPresetId, config.presets, surface.operations);
  if (defaultPreset) {
    setSelectedOperation(defaultPreset.operation);
    setSelectedPresetId(defaultPreset.id);
    setInput(JSON.stringify(defaultPreset.input, null, 2));
    return;
  }
  const operation = findOperation(surface.operations, config.defaultOperation) ?? preferredOperation(surface.operations) ?? findOperation(surface.operations, current) ?? surface.operations[0];
  if (!operation) {
    return;
  }
  setSelectedOperation(operation.id);
  setSelectedPresetId(null);
  setInput(
    storedInput(surface.library, operation.id) ?? JSON.stringify(operation.exampleRequest ?? {}, null, 2)
  );
}
function findValidPreset(presetId, presets, operations) {
  if (!presetId) {
    return void 0;
  }
  const preset = presets?.find((candidate) => candidate.id === presetId);
  if (!preset || !operations.some((operation) => operation.id === preset.operation)) {
    return void 0;
  }
  return preset;
}
function findOperation(operations, operationId) {
  if (!operationId) {
    return void 0;
  }
  return operations.find((operation) => operation.id === operationId);
}
function preferredOperation(operations) {
  return operations.find((operation) => operation.curation?.primary) ?? operations.find((operation) => operationRole(operation) === "workflow") ?? operations[0];
}
function readRuntimeMode(config) {
  const runtime = readQuery("runtime");
  if (runtime === "client-wasm" || runtime === "overview-server" || runtime === "standalone-server") {
    if (runtime === "client-wasm" && !config.wasm) {
      return "overview-server";
    }
    return runtime;
  }
  if (config.defaultRuntime) {
    if (config.defaultRuntime === "client-wasm" && !config.wasm) {
      return "overview-server";
    }
    return config.defaultRuntime;
  }
  return config.wasm ? "client-wasm" : "overview-server";
}
function parseInputOrNull(input) {
  try {
    return JSON.parse(input || "{}");
  } catch {
    return null;
  }
}
function writeQuery(values) {
  if (typeof window === "undefined") {
    return;
  }
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value == null) {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, value);
    }
  }
  window.history.replaceState({}, "", url);
}
function storageKey(library, operation) {
  return `package-workbench:${library}:${operation}`;
}
function storedInput(library, operation) {
  try {
    return localStorage.getItem(storageKey(library, operation));
  } catch {
    return null;
  }
}
function persistInput(library, operation, input) {
  try {
    localStorage.setItem(storageKey(library, operation), input);
  } catch {
    return;
  }
}
function patchValue(input, path, value) {
  const root = input && typeof input === "object" && !Array.isArray(input) ? { ...input } : {};
  let cursor = root;
  for (const segment of path.slice(0, -1)) {
    const next = cursor[segment];
    const object = next && typeof next === "object" && !Array.isArray(next) ? { ...next } : {};
    cursor[segment] = object;
    cursor = object;
  }
  const last = path[path.length - 1];
  if (last) {
    cursor[last] = value;
  }
  return root;
}
function defaultFileInputs({ domain, videoSamples }) {
  if (domain === "image") {
    return [{ id: "image", label: "Image input", accept: "image/*", targetPath: ["imageDataUrl"] }];
  }
  if (domain === "audio") {
    return [{ id: "audio", label: "Audio input", accept: "audio/*", targetPath: ["audioDataUrl"] }];
  }
  if (domain === "video") {
    return [builtInVideoFileInput(videoSamples)];
  }
  if (domain === "comfyui") {
    return [
      {
        id: "workflow",
        label: "Workflow JSON",
        accept: "application/json,.json",
        targetPath: ["workflow"],
        encoding: "text"
      }
    ];
  }
  return [];
}
export {
  BenchmarkPanel,
  FileInputs,
  ModelSelector,
  OperationWorkbench,
  PackageSurfaceWorkbench,
  ResultViewer,
  builtInVideoFileInput,
  builtInVideoSamples,
  configuredServerBaseUrl,
  createTextResultTabs,
  fetchHealth,
  fetchModelCatalog,
  fetchServerSurface,
  initializeWasmSurface,
  landscapeContractForOperation,
  normalizeModelCatalog,
  publicAssetUrl,
  runOperation
};
