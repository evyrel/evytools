import { useSyncExternalStore } from "react";

const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");

function subscribe(update: () => void) {
  preference?.addEventListener("change", update);
  return () => preference?.removeEventListener("change", update);
}

function reduced() {
  return preference?.matches ?? false;
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, reduced);
}
