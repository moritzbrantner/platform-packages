"use client";

import { usePlayhead } from "./workbench-state";
import { FlatWorkbenchView, type FlatDesignWorkbenchProps } from "./workbench-view";

export {
  getEffectiveFlatViewBox,
  remapFlatLayerIndexSetForDelete,
  remapFlatLayerIndexSetForMove,
  type FlatDesignWorkbenchProps,
} from "./workbench-view";

/** Direct-manipulation editor for a flat-design scene, with layers, properties and a timeline. */
export function FlatDesignWorkbench(props: FlatDesignWorkbenchProps) {
  const playhead = usePlayhead();
  return <FlatWorkbenchView {...props} playhead={playhead} />;
}
