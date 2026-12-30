import { IdCard, type LucideIcon, Settings, Shapes, SmartphoneNfc } from "lucide-react";
import type { ReactNode } from "react";
import { fromRows } from "~/core/bitmap";
import { useText } from "~/i18n";
import { useLedColor } from "./parts/led-display";
import { Pixels } from "./parts/pixels";
import { pathOf, type Route } from "./route";
import "./shell.css";

const HEART = fromRows([
  ".##.##.",
  "#######",
  "#######",
  "#######",
  ".#####.",
  "..###..",
  "...#...",
]);

function NavLink({
  page,
  icon: Icon,
  label,
  active,
}: {
  page: Extract<Route["page"], "designs" | "cliparts" | "device" | "settings">;
  icon: LucideIcon;
  label: string;
  active: boolean;
}) {
  return (
    <a href={pathOf({ page })} aria-current={active ? "page" : undefined}>
      <span>
        <Icon />
      </span>
      {label}
    </a>
  );
}

/** The frame with the navigation. Editors fill the whole window instead. */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const t = useText();
  const color = useLedColor();
  const { page } = route;
  return (
    <div className="shell" data-page={page}>
      <nav className="nav" aria-label={t.nav.label}>
        <span className="nav__logo" style={{ color }}>
          <Pixels picture={HEART} />
        </span>
        <NavLink page="designs" icon={IdCard} label={t.nav.designs} active={page === "designs"} />
        <NavLink
          page="cliparts"
          icon={Shapes}
          label={t.nav.cliparts}
          active={page === "cliparts"}
        />
        <NavLink
          page="device"
          icon={SmartphoneNfc}
          label={t.nav.device}
          active={page === "device"}
        />
        <NavLink
          page="settings"
          icon={Settings}
          label={t.nav.settings}
          active={page === "settings"}
        />
      </nav>
      <main className="shell__main">{children}</main>
    </div>
  );
}

interface PageProps {
  title: string;
  actions?: ReactNode;
  /** More content on the colored band. */
  band?: ReactNode;
  children: ReactNode;
}

export function Page({ title, actions, band, children }: PageProps) {
  return (
    <div className="page">
      <header className="page__band on-band">
        <div className="page__head">
          <h1>{title}</h1>
          {actions}
        </div>
        {band}
      </header>
      <div className="page__sheet">
        <div className="page__inner">{children}</div>
      </div>
    </div>
  );
}
