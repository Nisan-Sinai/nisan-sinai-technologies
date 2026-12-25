"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** The browser's Navigation API. TypeScript knows its entries, but not the API itself. */
type BrowserNavigation = EventTarget & { currentEntry: NavigationHistoryEntry | null };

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
 *
 * The router keeps a note about the page in every entry of the history, and
 * ignores an entry without one. A link to a section adds such an entry, so
 * "back" to it changed the address and left the other page on the screen. The
 * entry gets the note of the page it was added on.
 *
 * When the address holds a section, Chrome returns to the start of the section
 * and not to the line the visitor left. The line is kept for each entry, and
 * the page moves to it before it is painted.
 */
export function InstantReturn() {
  const pathname = usePathname();
  const shown = useRef<{ path: string; note: unknown }>(null);

  useEffect(() => {
    shown.current = { path: window.location.pathname, note: window.history.state };
  }, [pathname]);

  useEffect(() => {
    const root = document.documentElement;
    const navigation = (window as { navigation?: BrowserNavigation }).navigation;
    const lines = new Map<string | undefined, number>();
    let timer: number | undefined;

    const onLeave = () => {
      lines.set(navigation?.currentEntry?.key, window.scrollY);
    };

    const onPopState = (event: PopStateEvent) => {
      // A link to a section fires this event too.
      if (!event.state) {
        if (shown.current?.path === window.location.pathname) {
          window.history.replaceState(shown.current.note, "");
        } else {
          // The entry is of another page, from before this code was running.
          window.location.reload();
        }
        return;
      }
      root.style.scrollBehavior = "auto";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => root.style.removeProperty("scroll-behavior"), 1000);

      const line = lines.get(navigation?.currentEntry?.key);
      if (window.location.hash && line !== undefined) {
        window.requestAnimationFrame(() => window.scrollTo(0, line));
      }
    };

    navigation?.addEventListener("navigate", onLeave);
    // On the way in, so that it comes before the router draws the page.
    window.addEventListener("popstate", onPopState, true);
    return () => {
      navigation?.removeEventListener("navigate", onLeave);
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
