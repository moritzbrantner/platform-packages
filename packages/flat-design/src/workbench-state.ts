import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";

import type { FlatDesignScene } from "./scene-types";

export type PlayheadSnapshot = { timeMs: number; playing: boolean };

/**
 * Preview clock. It lives outside React state so that only the canvas and the timeline redraw on
 * every animation frame.
 */
export function createPlayhead(initialTimeMs = 0) {
  let snapshot: PlayheadSnapshot = { timeMs: initialTimeMs, playing: false };
  let lengthMs = Math.max(initialTimeMs, 1);
  let frame = 0;
  let previousTick: number | undefined;
  const listeners = new Set<() => void>();

  function set(next: Partial<PlayheadSnapshot>) {
    snapshot = { ...snapshot, ...next };
    listeners.forEach((listener) => listener());
  }

  function tick(now: number) {
    const elapsed = previousTick === undefined ? 0 : now - previousTick;
    previousTick = now;
    set({ timeMs: (snapshot.timeMs + elapsed) % lengthMs });
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    cancelAnimationFrame(frame);
    if (snapshot.playing) {
      set({ playing: false, timeMs: Math.round(snapshot.timeMs) });
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setLength(nextLengthMs: number) {
      lengthMs = nextLengthMs;
      if (snapshot.timeMs > lengthMs) {
        set({ timeMs: lengthMs });
      }
    },
    seek(timeMs: number) {
      pause();
      set({ timeMs: Math.min(Math.max(0, timeMs), lengthMs) });
    },
    play() {
      if (!snapshot.playing) {
        previousTick = undefined;
        set({ playing: true, timeMs: snapshot.timeMs >= lengthMs ? 0 : snapshot.timeMs });
        frame = requestAnimationFrame(tick);
      }
    },
    pause,
  };
}

export type Playhead = ReturnType<typeof createPlayhead>;

export function usePlayhead(initialTimeMs = 0) {
  const [playhead] = useState(() => createPlayhead(initialTimeMs));
  useEffect(() => playhead.pause, [playhead]);
  return playhead;
}

export function usePlayheadSnapshot(playhead: Playhead) {
  return useSyncExternalStore(playhead.subscribe, playhead.getSnapshot, playhead.getSnapshot);
}

const historyLimit = 100;
const mergeWindowMs = 1_200;

/**
 * Undo history around a controlled scene. A scene the host swaps in by itself, such as an import
 * or a reset, becomes one undo step like any other edit.
 */
export function useSceneHistory(
  scene: FlatDesignScene,
  onSceneChange: ((scene: FlatDesignScene) => void) | undefined,
  readOnly: boolean,
) {
  const [, redraw] = useReducer((version: number) => version + 1, 0);
  const past = useRef<FlatDesignScene[]>([]);
  const future = useRef<FlatDesignScene[]>([]);
  const current = useRef(scene);
  const awaitingHost = useRef(false);
  const lastEdit = useRef<{ key: string; at: number; base: FlatDesignScene }>(undefined);
  const gesture = useRef<{ base: FlatDesignScene; recorded: boolean }>(undefined);

  function remember(snapshot: FlatDesignScene) {
    past.current.push(snapshot);
    if (past.current.length > historyLimit) {
      past.current.shift();
    }
    future.current = [];
    redraw();
  }

  useEffect(() => {
    if (scene === current.current) {
      awaitingHost.current = false;
      return;
    }
    if (!awaitingHost.current) {
      remember(current.current);
      lastEdit.current = undefined;
    }
    awaitingHost.current = false;
    current.current = scene;
  }, [scene]);

  function emit(next: FlatDesignScene) {
    current.current = next;
    awaitingHost.current = true;
    onSceneChange?.(next);
  }

  function commit(next: FlatDesignScene) {
    if (readOnly || next === current.current) {
      return;
    }
    remember(current.current);
    lastEdit.current = undefined;
    emit(next);
  }

  return {
    current,
    canUndo: !readOnly && past.current.length > 0,
    canRedo: !readOnly && future.current.length > 0,
    commit,
    /**
     * Edits with the same key in quick succession, such as typing a number or dragging through a
     * colour picker, share one undo step. `base` is the scene before the first of them, `latest` the current one.
     */
    edit(key: string, update: (base: FlatDesignScene, latest: FlatDesignScene) => FlatDesignScene) {
      if (readOnly) {
        return;
      }
      const now = Date.now();
      const last = lastEdit.current;
      if (last && last.key === key && now - last.at < mergeWindowMs) {
        last.at = now;
        emit(update(last.base, current.current));
        return;
      }
      const base = current.current;
      const next = update(base, base);
      if (next !== base) {
        remember(base);
        lastEdit.current = { key, at: now, base };
        emit(next);
      }
    },
    beginGesture() {
      gesture.current = { base: current.current, recorded: false };
      return current.current;
    },
    updateGesture(next: FlatDesignScene) {
      const active = gesture.current;
      if (!active || readOnly) {
        return;
      }
      if (!active.recorded) {
        remember(active.base);
        active.recorded = true;
        lastEdit.current = undefined;
      }
      emit(next);
    },
    endGesture() {
      gesture.current = undefined;
    },
    cancelGesture() {
      const active = gesture.current;
      gesture.current = undefined;
      if (active?.recorded) {
        past.current.pop();
        redraw();
        emit(active.base);
      }
    },
    undo() {
      const previous = readOnly ? undefined : past.current.pop();
      if (previous) {
        future.current.push(current.current);
        lastEdit.current = undefined;
        emit(previous);
        redraw();
      }
    },
    redo() {
      const next = readOnly ? undefined : future.current.pop();
      if (next) {
        past.current.push(current.current);
        lastEdit.current = undefined;
        emit(next);
        redraw();
      }
    },
  };
}

export type SceneHistory = ReturnType<typeof useSceneHistory>;
