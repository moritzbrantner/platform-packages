import {
  createFlatCloudFigure,
  createFlatSunFigure,
  type FlatBuiltInFigureAnimationPreset,
  type FlatDesignScene,
  type FlatPresetMotionSpec,
} from "@moritzbrantner/flat-design";

// Every motion is 4 or 8 seconds long, so the 8-second preview loops without a jump.
function motion(
  preset: FlatBuiltInFigureAnimationPreset,
  seconds: 4 | 8,
  options: FlatPresetMotionSpec["options"] = {},
): FlatPresetMotionSpec {
  return { kind: "preset", preset, options: { ...options, dur: `${seconds}s` } };
}

export const demoScene: FlatDesignScene = {
  width: 720,
  height: 420,
  title: "Balloon over the hills",
  description: "A small landscape with a hot-air balloon, clouds and a sun.",
  background: "#dbeafe",
  layers: [
    {
      id: "Sky",
      shapes: [
        {
          ...createFlatSunFigure({
            id: "sun",
            x: 598,
            y: 92,
            radius: 36,
            color: "#ffc95c",
            haloColor: "#ffd782",
          }),
          motion: motion("pulse", 4),
        },
        {
          ...createFlatCloudFigure({ id: "big-cloud", x: 128, y: 86, scale: 1.15 }),
          motion: motion("drift", 8, { distance: 36 }),
        },
        {
          ...createFlatCloudFigure({ id: "small-cloud", x: 430, y: 128, scale: 0.7 }),
          motion: motion("drift", 8, { distance: -28 }),
        },
        {
          kind: "group",
          id: "balloon",
          transform: "translate(330 150)",
          motion: motion("bobbing", 4, { distance: 14 }),
          children: [
            {
              kind: "path",
              id: "balloon-ropes",
              d: "M -30 34 L -10 74 M 30 34 L 10 74",
              fill: "none",
              stroke: "#7c4a2d",
              strokeWidth: 3,
            },
            { kind: "circle", id: "balloon-top", cx: 0, cy: 0, r: 46, fill: "#ef6a5b" },
            {
              kind: "ellipse",
              id: "balloon-stripe",
              cx: 0,
              cy: 0,
              rx: 18,
              ry: 46,
              fill: "#ffd8a8",
            },
            {
              kind: "rect",
              id: "balloon-basket",
              x: -14,
              y: 72,
              width: 28,
              height: 20,
              rx: 4,
              fill: "#a5673f",
            },
          ],
        },
      ],
    },
    {
      id: "Land",
      shapes: [
        {
          kind: "ellipse",
          id: "far-hill",
          transform: "translate(190 432)",
          cx: 0,
          cy: 0,
          rx: 340,
          ry: 138,
          fill: "#8fd3ae",
        },
        {
          kind: "ellipse",
          id: "near-hill",
          transform: "translate(560 456)",
          cx: 0,
          cy: 0,
          rx: 350,
          ry: 150,
          fill: "#4fae7b",
        },
        {
          kind: "group",
          id: "house",
          transform: "translate(548 292)",
          children: [
            {
              kind: "rect",
              id: "house-wall",
              x: -44,
              y: -20,
              width: 88,
              height: 62,
              fill: "#fff7ed",
            },
            {
              kind: "polygon",
              id: "house-roof",
              points: [
                { x: -56, y: -18 },
                { x: 0, y: -62 },
                { x: 56, y: -18 },
              ],
              fill: "#c2553f",
            },
            {
              kind: "rect",
              id: "house-door",
              x: -10,
              y: 8,
              width: 20,
              height: 34,
              rx: 3,
              fill: "#7c4a2d",
            },
            {
              kind: "rect",
              id: "house-window",
              x: 20,
              y: -4,
              width: 16,
              height: 16,
              rx: 2,
              fill: "#7cc4f5",
            },
          ],
        },
        {
          kind: "group",
          id: "tree",
          transform: "translate(150 330)",
          motion: motion("sway", 4, { angle: 2 }),
          children: [
            {
              kind: "rect",
              id: "tree-trunk",
              x: -6,
              y: -46,
              width: 12,
              height: 50,
              fill: "#7c4a2d",
            },
            { kind: "circle", id: "tree-crown", cx: 0, cy: -70, r: 36, fill: "#2f8f63" },
          ],
        },
      ],
    },
  ],
};
