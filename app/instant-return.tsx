"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * "Back" returns a visitor to where they were on the page, at once.
 *
 * Links inside a page glide to their section, and Chrome applies the same glide
 * when it returns: it rolls the page down from its top. The glide is off for a
 * moment on back and forward.
 *
 * Firefox scrolls right after the router has drawn the page, by the height of
 * the page before it, and stops at the end of the shorter one. Measuring the
 * page as soon as it is drawn gives Firefox the right height.
 */
export function InstantReturn() {
  const pathname = usePathname();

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

    // On the way in, so that it comes before the router draws the page.
    window.addEventListener("popstate", onPopState, true);
    return () => {
      window.removeEventListener("popstate", onPopState, true);
      window.clearTimeout(timer);
      root.style.removeProperty("scroll-behavior");
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.getBoundingClientRect();
  }, [pathname]);

  return null;
}
