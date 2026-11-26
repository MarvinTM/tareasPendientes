// Ends a live view nobody is watching (docs/plans/tapo-camera.md, 3.7):
// - the page hidden for HIDDEN_STOP_MS stops it;
// - IDLE_MS without interaction shows a "¿Sigues ahí?" prompt, and
//   PROMPT_MS more without an answer stops it.
import { useCallback, useEffect, useRef, useState } from 'react';

export const HIDDEN_STOP_MS = 30000;
export const IDLE_MS = 5 * 60 * 1000;
export const PROMPT_MS = 30000;

export function useViewTimeouts({ active, onStop }) {
  const [promptLeft, setPromptLeft] = useState(null); // seconds, while prompting
  const idleTimer = useRef(null);
  const promptTimer = useRef(null);
  const hiddenTimer = useRef(null);
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  const clearPrompt = () => {
    clearInterval(promptTimer.current);
    promptTimer.current = null;
    setPromptLeft(null);
  };

  const armIdle = useCallback(() => {
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      let left = Math.round(PROMPT_MS / 1000);
      setPromptLeft(left);
      promptTimer.current = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearPrompt();
          onStopRef.current('idle');
        } else {
          setPromptLeft(left);
        }
      }, 1000);
    }, IDLE_MS);
  }, []);

  const keepWatching = useCallback(() => {
    clearPrompt();
    armIdle();
  }, [armIdle]);

  useEffect(() => {
    if (!active) {
      clearTimeout(idleTimer.current);
      clearPrompt();
      return undefined;
    }
    armIdle();
    // While the prompt is up only its button counts as an answer.
    const onInteract = () => { if (!promptTimer.current) armIdle(); };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach(e => window.addEventListener(e, onInteract, { passive: true }));
    return () => {
      events.forEach(e => window.removeEventListener(e, onInteract));
      clearTimeout(idleTimer.current);
      clearPrompt();
    };
  }, [active, armIdle]);

  useEffect(() => {
    if (!active) return undefined;
    const onVisibility = () => {
      clearTimeout(hiddenTimer.current);
      if (document.hidden) hiddenTimer.current = setTimeout(() => onStopRef.current('hidden'), HIDDEN_STOP_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(hiddenTimer.current);
    };
  }, [active]);

  return { promptLeft, keepWatching };
}
