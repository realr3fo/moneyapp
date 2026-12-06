"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  ["/", "Day", "◒"],
  ["/month", "Month", "▦"],
  ["/export", "Export", "↑"],
  ["/import", "Import", "↓"],
] as const;

export function Navigation() {
  const pathname = usePathname();
  if (pathname === "/unlock") return null;
  return (
    <nav className="bottom-nav safe-bottom" aria-label="Primary navigation">
      {items.map(([href, label, icon]) => {
        const current = href === "/" ? pathname === href : pathname.startsWith(href);
        return (
          <Link className="nav-item" href={href} key={href} aria-current={current ? "page" : undefined}>
            <span className="nav-icon" aria-hidden="true">{icon}</span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
