"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Reusable Full-Screen Focus Mode state hook.
 * Handles Escape-to-exit keyboard shortcut and locks background document scrolling
 * while active, restoring prior overflow state cleanly on exit or unmount.
 */
export function useFullscreenFocus(initialOpen = false, closeOnEscape = true) {
  const [isFullScreen, setIsFullScreen] = useState(initialOpen);

  const enterFullScreen = useCallback(() => setIsFullScreen(true), []);
  const exitFullScreen = useCallback(() => setIsFullScreen(false), []);
  const toggleFullScreen = useCallback(
    () => setIsFullScreen((prev) => !prev),
    [],
  );

  useEffect(() => {
    if (!isFullScreen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (closeOnEscape && event.key === "Escape") {
        event.preventDefault();
        setIsFullScreen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullScreen, closeOnEscape]);

  return {
    isFullScreen,
    enterFullScreen,
    exitFullScreen,
    toggleFullScreen,
  };
}
