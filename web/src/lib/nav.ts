import { useEffect, useState } from "react";

export function go(path: string) {
  window.location.hash = "#/" + path;
}

function readTab(): string | null {
  return new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("tab");
}

/** Tab state kept in the URL (#/page?tab=x), so links like "Settings → AI" open the right tab. */
export function useTab<T extends string>(tabs: readonly T[], fallback: T): [T, (t: T) => void] {
  const pick = (): T => {
    const t = readTab();
    return t && (tabs as readonly string[]).includes(t) ? (t as T) : fallback;
  };
  const [tab, setTab] = useState<T>(pick);
  useEffect(() => {
    const on = () => setTab(pick());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (t: T) => {
    const base = window.location.hash.split("?")[0] || "#/";
    history.replaceState(null, "", `${base}?tab=${t}`);
    setTab(t);
  };
  return [tab, set];
}
