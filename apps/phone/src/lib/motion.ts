import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// Asked for when the app starts, so that the answer is there before the first drawing appears.
let isReduced = false;
AccessibilityInfo.isReduceMotionEnabled().then((value) => (isReduced = value), () => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => (isReduced = value));

/** Whether the agent asked the phone for less movement. Drawings are then finished from the start. */
export const prefersReducedMotion = () => isReduced;

/** Runs from 0 to 1 once, fast at first, when the component appears. Without `runs` it is 1 from the start. */
export function useProgress(runs: boolean, duration: number): number {
  const [progress, setProgress] = useState(() => (runs && !prefersReducedMotion() ? 0 : 1));

  useEffect(() => {
    if (progress === 1) return;
    const start = Date.now();
    let frame = requestAnimationFrame(function next() {
      const time = Math.min(1, (Date.now() - start) / duration);
      setProgress(1 - (1 - time) ** 3);
      if (time < 1) frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
    // Only the first render decides whether it runs.
  }, []);

  return progress;
}
