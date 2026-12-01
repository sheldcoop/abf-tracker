/**
 * Mounts one of the original app's DOM components (legacy/ui.ts) inside React.
 * `make` builds the node; it runs again whenever `deps` change.
 */
import { useEffect, useRef } from "react";
import { ui } from "../legacy/ui";

type Built = Node | { node: Node } | null | undefined;

export function Legacy({ make, deps, as = "span", className }: { make: (u: typeof ui) => Built; deps: unknown[]; as?: "span" | "div"; className?: string }) {
  const host = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const built = make(ui);
    const node = built && "nodeType" in (built as object) ? (built as Node) : (built as { node: Node } | null)?.node;
    el.replaceChildren(...(node ? [node] : []));
    return () => { el.replaceChildren(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const Tag = as;
  return <Tag ref={host as never} className={className} style={{ display: "contents" }} />;
}

/** An icon from the original icon set (static path data from legacy/ui/core.js, never user text). */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const inner = (ui.icon(name, size) as SVGElement).innerHTML;
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner }} />;
}

/** A status light; Critical and Expired pulse. */
export function Led({ status, label }: { status: string; label?: string }) {
  const live = status === "critical" || status === "expired";
  return <span className={`led ${status}${live ? " live" : ""}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
