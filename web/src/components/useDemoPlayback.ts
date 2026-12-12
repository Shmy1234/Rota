import { useEffect, useState } from "react";
import type { RefObject } from "react";

const FRAME_MS = 1150;

export function useDemoPlayback(target: RefObject<HTMLElement | null>, playing: boolean, step: () => Promise<void>) {
  const [intersecting, setIntersecting] = useState(false);
  const [foreground, setForeground] = useState(() => !document.hidden);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const visible = intersecting && foreground;

  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setIntersecting(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const visibility = () => setForeground(!document.hidden);
    const motion = () => setReduced(preference.matches);
    document.addEventListener("visibilitychange", visibility);
    preference.addEventListener("change", motion);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      preference.removeEventListener("change", motion);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible || reduced) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void step();
    }, FRAME_MS);
    return () => window.clearTimeout(timer);
  }, [playing, visible, reduced, step]);

  return { visible, reduced };
}
