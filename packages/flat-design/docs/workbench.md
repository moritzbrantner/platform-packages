# Flat-design workbench

`FlatDesignWorkbench` is the direct-manipulation editor for `FlatDesignScene`. `FlatSceneEditor` remains available for compatibility and form-oriented editing. `FlatSvgSceneEditor` is the workbench plus SVG import and export dialogs.

The canvas, tools, properties, layers and timeline all edit the same controlled scene. The shortcut list behind the Shortcuts button is the reference for keys.

## Interaction model

- Pick a tool and drag to draw. A click, or Enter while the canvas has focus, places a shape of a standard size. The editor then returns to Select with the new shape selected.
- A click selects a whole top-level figure. A double click selects a part inside the selected group.
- Corner handles resize in the shape's own directions, so a turned shape keeps its angles. Lines have one handle per end.
- Snapping lines up edges and middles with other shapes and the page, and falls back to the grid when nothing is near. Matching lines are shown.
- One continuous drag, one run of typing in a field and one pass through a colour picker are each one undo step. Escape during a drag puts everything back.
- A scene the host replaces from outside, such as an import or a reset, is one undo step too.
- With the Select tool a finger on empty canvas scrolls the page; on a shape it moves the shape. Drawing tools take the whole gesture.

Hide and lock are editor-session state for layers and top-level shapes. They do not change SVG output or the persisted document.

## Geometry the workbench writes

New shapes have their origin in the middle of their box and a short `translate(…) rotate(…) scale(…)` transform. Motion scales and turns around that origin. A shape that is resized, or gets its first motion, is moved to this form without changing how it looks at rest. Shapes with raw `animations` or an explicit `rotateCenter` keep their origin.

Resizing a rectangle, circle, ellipse, line or polygon changes its geometry, so its stroke width stays the same. Paths and groups get a scale transform.

## Animation

The canvas shows the scene sampled at the playhead with `sampleFlatSceneAtTime()`, the same function that exports a still frame. It does not run SVG animation elements. The preview is as long as the longest motion in the scene and then starts over.

Ready-made motions are stored as timeline motion, so their keyframes can be edited. Changing a value at the playhead adds or updates the keyframe there. With "Record moves" on, dragging or nudging a shape does the same instead of changing its resting position.
