"use client";

import { useCallback, useEffect, useState } from "react";

export interface UndoableAction {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

const MAX_HISTORY = 30;

export function useUndoStack() {
  const [past, setPast] = useState<UndoableAction[]>([]);
  const [future, setFuture] = useState<UndoableAction[]>([]);
  const [busy, setBusy] = useState(false);

  const pushAction = useCallback((action: UndoableAction) => {
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), action]);
    setFuture([]);
  }, []);

  const undo = useCallback(async () => {
    if (busy || past.length === 0) return;
    const action = past[past.length - 1];
    setBusy(true);
    try {
      await action.undo();
      setPast((prev) => prev.slice(0, -1));
      setFuture((prev) => [action, ...prev.slice(0, MAX_HISTORY - 1)]);
    } finally {
      setBusy(false);
    }
  }, [busy, past]);

  const redo = useCallback(async () => {
    if (busy || future.length === 0) return;
    const action = future[0];
    setBusy(true);
    try {
      await action.redo();
      setFuture((prev) => prev.slice(1));
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), action]);
    } finally {
      setBusy(false);
    }
  }, [busy, future]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (past.length > 0) {
          e.preventDefault();
          void undo();
        }
      } else if (
        e.key.toLowerCase() === "y" ||
        (e.key.toLowerCase() === "z" && e.shiftKey)
      ) {
        if (future.length > 0) {
          e.preventDefault();
          void redo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, past.length, future.length]);

  return {
    pushAction,
    undo,
    redo,
    canUndo: past.length > 0 && !busy,
    canRedo: future.length > 0 && !busy,
    lastUndoLabel: past[past.length - 1]?.label ?? null,
    lastRedoLabel: future[0]?.label ?? null,
    busy,
  };
}
