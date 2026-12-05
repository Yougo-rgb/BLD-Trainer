import { useCallback, useEffect, useRef, useState } from "react";

export function useTimer() {
  const startedAt = useRef(0);
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!isRunning) return;
    let frame = 0;
    const tick = () => {
      setElapsedMs(performance.now() - startedAt.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isRunning]);

  const start = useCallback((timestamp: number) => {
    startedAt.current = timestamp;
    setElapsedMs(0);
    setIsRunning(true);
  }, []);

  const stop = useCallback((timestamp: number) => {
    const duration = Math.max(0, timestamp - startedAt.current);
    setIsRunning(false);
    setElapsedMs(duration);
    return duration;
  }, []);

  const reset = useCallback(() => {
    setIsRunning(false);
    setElapsedMs(0);
  }, []);

  return { elapsedMs, start, stop, reset };
}
