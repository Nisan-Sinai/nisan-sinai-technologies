"use client";

import { useEffect } from "react";

/**
 * Links inside a page glide to their section. The browser applies the same
 * glide when "back" returns a visitor to where they were: Chrome rolls the page
 * down from its top, and Firefox stops on the way. This turns the glide off
 * for a moment on back and forward, so the visitor is back in place at once.
 */
export function InstantReturn() {
  useEffect(() => {
    const root = document.documentElement;
    let timer: number | undefined;

    const onPopState = (event: PopStateEvent) => {
      // A link to a section fires this event too, without a state.
      if (!event.state) return;
      root.style.scrollBehavior = "auto";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => root.style.removeProperty("scroll-behavior"), 1000);
    };

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.clearTimeout(timer);
      root.style.removeProperty("scroll-behavior");
    };
  }, []);

  return null;
}
