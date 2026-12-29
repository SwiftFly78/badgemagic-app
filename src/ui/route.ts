import { useMemo, useSyncExternalStore } from "react";

export type Route =
  | { page: "designs" }
  | { page: "design"; id: string }
  | { page: "draw"; id: string; messageId: string }
  | { page: "cliparts" }
  | { page: "clipart"; id: string }
  | { page: "device" }
  | { page: "settings" }
  | { page: "import"; code: string }
  /** Starts an empty design. */
  | { page: "new" }
  /** Something came from another app. */
  | { page: "shared" }
  | { page: "unknown" };

export function parseRoute(hash: string): Route {
  const [page = "", id = "", action = "", messageId = ""] = hash
    .replace(/^#\/?/, "")
    .split("/")
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  if (page === "") return { page: "designs" };
  if (page === "design" && id && action === "draw" && messageId)
    return { page: "draw", id, messageId };
  if (page === "design" && id) return { page: "design", id };
  if (page === "cliparts") return id ? { page: "clipart", id } : { page: "cliparts" };
  if (page === "device" || page === "settings" || page === "new" || page === "shared")
    return { page };
  if (page === "import" && id) return { page: "import", code: id };
  return { page: "unknown" };
}

export function pathOf(route: Route): string {
  switch (route.page) {
    case "design":
      return `#/design/${route.id}`;
    case "draw":
      return `#/design/${route.id}/draw/${route.messageId}`;
    case "clipart":
      return `#/cliparts/${route.id}`;
    case "cliparts":
    case "device":
    case "settings":
    case "new":
    case "shared":
      return `#/${route.page}`;
    case "import":
      return `#/import/${route.code}`;
    default:
      return "#/";
  }
}

interface Entry {
  /** How many pages of this app are behind the current one. */
  depth: number;
}

const CHANGED = "badgemagic:route";

export function go(route: Route, options: { replace?: boolean } = {}): void {
  const depth = (history.state as Entry | null)?.depth ?? 0;
  if (options.replace) history.replaceState({ depth } satisfies Entry, "", pathOf(route));
  else history.pushState({ depth: depth + 1 } satisfies Entry, "", pathOf(route));
  dispatchEvent(new Event(CHANGED));
}

/** Goes back, or to the given page when this was the first one. */
export function goBack(fallback: Route): void {
  if ((history.state as Entry | null)?.depth) history.back();
  else go(fallback, { replace: true });
}

const EVENTS = ["popstate", "hashchange", CHANGED];

function subscribe(notify: () => void): () => void {
  for (const name of EVENTS) addEventListener(name, notify);
  return () => {
    for (const name of EVENTS) removeEventListener(name, notify);
  };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => parseRoute(hash), [hash]);
}
