"use client";
import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/** Each page starts at the top; explicit anchor links keep their target. */
export function RouteScrollReset() {
  const path = usePathname();

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [path]);

  return null;
}
