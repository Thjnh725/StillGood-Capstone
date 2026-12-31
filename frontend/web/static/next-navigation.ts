import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function pathname() {
  return window.location.pathname;
}

export function usePathname() {
  return useSyncExternalStore(subscribe, pathname, () => "/");
}

export function useRouter() {
  return {
    push(href: string) {
      window.history.pushState({}, "", href);
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
    replace(href: string) {
      window.history.replaceState({}, "", href);
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
    back() {
      window.history.back();
    },
  };
}
