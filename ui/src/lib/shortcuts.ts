import { useEffect, useRef } from 'react';

/** Runs the callback when the key is pressed together with the command key */
export function useShortcut(key: string, callback: () => void) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!e.metaKey || e.shiftKey || e.altKey || e.key !== key) return;
      // Shortcuts do not apply to what is behind a dialog
      if (document.querySelector('[role=dialog]')) return;

      e.preventDefault();
      callbackRef.current();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [key]);
}
