import { ReactNode } from 'react';
import * as react_jsx_runtime from 'react/jsx-runtime';

type RuntimeMode = "client-wasm" | "overview-server" | "standalone-server";
type PackageDomain = "text" | "audio" | "image" | "video" | "vector" | "three-d" | "comfyui" | "data" | "math" | "runtime" | "jobs" | "support" | "animation";
interface SurfaceOperation {
    id: string;
    name: string;
    description?: string;
    curation?: SurfaceOperationCuration;
    inputSchema: unknown;
    outputSchema: unknown;
    landscape?: LandscapeOperationContract;
    exampleRequest: unknown;
    wasmSupported: boolean;
    serverSupported: boolean;
}
type SurfaceOperationRole = "workflow" | "debug" | "support";
interface SurfaceOperationCuration {
    role: SurfaceOperationRole;
    primary: boolean;
    sortOrder: number;
}
interface LandscapeOperationContract {
    function: LandscapeFunction;
}
interface LandscapeFunction {
    id: string;
    owner: string;
    inputs: LandscapePort[];
    outputs: LandscapePort[];
    stability: "stable" | "experimental" | "internal";
}
interface LandscapePort {
    name: string;
    typeRef: LandscapeTypeRef;
    required: boolean;
    cardinality: "one" | "optional" | "many";
}
interface LandscapeTypeRef {
    id: string;
    owner: string;
    rustType?: string | null;
    schemaRef?: string | null;
}
interface PackageSurface {
    library: string;
    version: string;
    operations: SurfaceOperation[];
    capabilities: unknown;
}
interface SurfaceRequest {
    operation: string;
    input: unknown;
}
interface SurfaceResponse {
    operation: string;
    value: unknown;
    diagnostics: unknown[];
    artifacts: unknown[];
}
interface HealthPayload {
    ok: boolean;
    package: string;
    library: string;
    domain?: string;
    linked?: boolean;
    requiredFeature?: string | null;
}
type ModelRuntime = "deterministic" | "heuristic" | "candle" | "onnx" | "whisper_cpp" | "opencv" | "comfyui" | "external";
interface ModelCatalogEntry {
    id: string;
    label: string;
    task: string;
    runtime: ModelRuntime;
    supported: boolean;
    loadable: boolean;
    fallback?: string;
    requiredFeature?: string;
    requiredSetup?: string;
    smokeOperation?: string;
    source?: string;
    note?: string;
}
interface BenchmarkScenario {
    id: string;
    label: string;
    description?: string;
    operation: string;
    input: unknown;
    iterations: number;
    warmupIterations?: number;
    runtimeModes?: RuntimeMode[];
    outputCountPath?: string[];
}
interface PackageAppPreset {
    id: string;
    label: string;
    operation: string;
    input: unknown;
    description?: string;
}
interface OperationGroupDefinition {
    id: string;
    label: string;
    description?: string;
    operations: string[];
}
interface ResultTabDefinition {
    id: string;
    label: string;
    select?: (response: SurfaceResponse) => unknown;
    render?: (response: SurfaceResponse | null) => ReactNode;
}
interface FileInputSample {
    id: string;
    label: string;
    url: string;
    description?: string;
    missingHint?: string;
    patches?: FileInputPatch[];
}
interface FileInputPatch {
    targetPath: string[];
    value: unknown;
}
interface FileInputDefinition {
    id: string;
    label: string;
    accept?: string;
    targetPath: string[];
    encoding?: "data-url" | "text";
    samples?: FileInputSample[];
}
interface PackageWorkbenchPresentation {
    layout?: "standard" | "focused";
    sidePanels?: {
        runtime?: boolean;
        models?: boolean;
        files?: boolean;
        support?: boolean;
    };
    inputFields?: Record<string, string[]>;
    inputChrome?: "full" | "compact";
    showLandscapeContract?: boolean;
}
interface PackageAppConfig {
    library: string;
    title: string;
    description: string;
    domain: PackageDomain;
    wasm?: {
        init: () => Promise<unknown>;
        packageSurface: () => Promise<PackageSurface> | PackageSurface;
        runOperation: (request: SurfaceRequest) => Promise<SurfaceResponse> | SurfaceResponse;
    };
    server?: {
        baseUrlEnv?: string;
        scopedRoute: `/api/rust/packages/${string}`;
        standaloneRoute?: "";
    };
    featuredOperations?: string[];
    operationGroups?: OperationGroupDefinition[];
    defaultOperation?: string;
    defaultPresetId?: string;
    defaultRuntime?: RuntimeMode;
    presets?: PackageAppPreset[];
    benchmarkScenarios?: BenchmarkScenario[];
    resultTabs?: ResultTabDefinition[];
    fileInputs?: FileInputDefinition[];
    /** Offered after the built-in clips in the default input of the `video` domain. */
    videoSamples?: FileInputSample[];
    workbench?: PackageWorkbenchPresentation;
    children?: ReactNode | ((context: PackageSurfaceWorkbenchContext) => ReactNode);
}
interface PackageSurfaceWorkbenchContext {
    input: unknown;
    inputJson: string;
    response: SurfaceResponse | null;
    selectedOperation: string;
    runtimeMode: RuntimeMode;
    patchInput: (path: string[], value: unknown) => void;
    setInput: (value: unknown) => void;
    setInputJson: (value: string) => void;
}

declare function configuredServerBaseUrl(config: PackageAppConfig): string;
declare function initializeWasmSurface(config: PackageAppConfig): Promise<PackageSurface>;
declare function fetchHealth(config: PackageAppConfig, mode: RuntimeMode): Promise<HealthPayload>;
declare function fetchServerSurface(config: PackageAppConfig, mode: RuntimeMode): Promise<PackageSurface>;
declare function fetchModelCatalog(config: PackageAppConfig, mode: RuntimeMode): Promise<ModelCatalogEntry[]>;
declare function runOperation(config: PackageAppConfig, mode: RuntimeMode, operation: string, input: unknown): Promise<SurfaceResponse>;
declare function landscapeContractForOperation(operation: SurfaceOperation | null): LandscapeOperationContract | null;
declare function normalizeModelCatalog(input: unknown[]): ModelCatalogEntry[];

declare function builtInVideoSamples(): FileInputSample[];
declare function builtInVideoFileInput(additionalSamples?: FileInputSample[]): FileInputDefinition;
declare function publicAssetUrl(path: string): string;

declare function FileInputs({ definitions, onPatch, }: {
    definitions: FileInputDefinition[];
    onPatch: (path: string[], value: unknown) => void;
}): react_jsx_runtime.JSX.Element | null;

declare function ModelSelector({ models, selectedModel, onSelectModel, }: {
    models: ModelCatalogEntry[];
    selectedModel: string;
    onSelectModel: (model: string) => void;
}): react_jsx_runtime.JSX.Element;

interface OperationWorkbenchGroup {
    id: string;
    label: string;
    description?: string;
    operations: SurfaceOperation[];
}
interface OperationWorkbenchScenarioGroup {
    id: string;
    label: string;
    description?: string;
    options: OperationWorkbenchScenarioOption[];
}
interface OperationWorkbenchScenarioOption {
    value: string;
    kind: "preset" | "operation";
    label: string;
    description?: string;
    operationId: string;
    operationName: string;
}
declare function OperationWorkbench({ canRun, error, input, operation, operationGroups, operations, presets, running, scenarioGroups, selectedScenario, runDisabledReason, selectedOperation, inputChrome, showLandscapeContract, visibleInputFields, onInputChange, onPreset, onRun, onSelectScenario, onSelectOperation, }: {
    canRun: boolean;
    error: string | null;
    input: string;
    operation: SurfaceOperation | null;
    operationGroups?: OperationWorkbenchGroup[];
    operations: SurfaceOperation[];
    presets?: PackageAppPreset[];
    running: boolean;
    scenarioGroups?: OperationWorkbenchScenarioGroup[];
    selectedScenario?: string;
    runDisabledReason?: string;
    selectedOperation: string;
    inputChrome?: "full" | "compact";
    showLandscapeContract?: boolean;
    visibleInputFields?: string[];
    onInputChange: (input: string) => void;
    onPreset: (preset: PackageAppPreset) => void;
    onRun: () => void;
    onSelectScenario?: (scenario: string) => void;
    onSelectOperation: (operation: string) => void;
}): react_jsx_runtime.JSX.Element;

declare function ResultViewer({ response, resultTabs, }: {
    response: SurfaceResponse | null;
    resultTabs?: ResultTabDefinition[];
}): react_jsx_runtime.JSX.Element;

declare function BenchmarkPanel({ config, runtimeMode, }: {
    config: PackageAppConfig;
    runtimeMode: RuntimeMode;
}): react_jsx_runtime.JSX.Element;

interface TextResultTabsConfig {
    library: string;
    primaryOperations: Record<string, TextOperationPresentation>;
}
interface TextOperationPresentation {
    title: string;
    summaryFields?: string[];
    listFields?: string[];
    objectFields?: string[];
    explanation?: (value: unknown) => string | undefined;
}
declare function createTextResultTabs(config: TextResultTabsConfig): ResultTabDefinition[];

declare function PackageSurfaceWorkbench({ config }: {
    config: PackageAppConfig;
}): react_jsx_runtime.JSX.Element;

export { BenchmarkPanel, type BenchmarkScenario, type FileInputDefinition, type FileInputPatch, type FileInputSample, FileInputs, type HealthPayload, type LandscapeFunction, type LandscapeOperationContract, type LandscapePort, type LandscapeTypeRef, type ModelCatalogEntry, type ModelRuntime, ModelSelector, type OperationGroupDefinition, OperationWorkbench, type PackageAppConfig, type PackageAppPreset, type PackageDomain, type PackageSurface, PackageSurfaceWorkbench, type PackageSurfaceWorkbenchContext, type PackageWorkbenchPresentation, type ResultTabDefinition, ResultViewer, type RuntimeMode, type SurfaceOperation, type SurfaceOperationCuration, type SurfaceOperationRole, type SurfaceRequest, type SurfaceResponse, type TextOperationPresentation, type TextResultTabsConfig, builtInVideoFileInput, builtInVideoSamples, configuredServerBaseUrl, createTextResultTabs, fetchHealth, fetchModelCatalog, fetchServerSurface, initializeWasmSurface, landscapeContractForOperation, normalizeModelCatalog, publicAssetUrl, runOperation };
