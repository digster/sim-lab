// The header shared by every screen: logo, breadcrumbs, optional search.

import type { ReactNode } from "react";
import type { FolderRef } from "../core/bindings/FolderRef";
import { type Navigation, useNavigation } from "../state/navigation";
import { ChevronIcon, FlaskIcon, SearchIcon } from "./icons";

export interface Crumb {
  label: string;
  onClick?: () => void;
}

/** The crumb for the gallery folder an experiment is in, if it is in one. */
export function folderCrumb(folder: FolderRef | undefined, nav: Navigation): Crumb[] {
  return folder
    ? [{ label: folder.title, onClick: () => nav.go({ screen: "folder", folderId: folder.id }) }]
    : [];
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a path is never reordered, and a folder and an experiment may share a title.
          <span key={`${i}:${item.label}`} className="flex min-w-0 items-center gap-2">
            {i > 0 && <ChevronIcon size={14} className="shrink-0 text-muted" />}
            {last || !item.onClick ? (
              <span aria-current={last ? "page" : undefined} className="truncate font-medium text-ink">
                {item.label}
              </span>
            ) : (
              <button
                type="button"
                onClick={item.onClick}
                className="flex min-h-9 items-center truncate rounded text-accent hover:text-accent-strong"
              >
                {item.label}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-lg border border-line bg-ground px-3 focus-within:border-accent">
      <SearchIcon className="text-muted" />
      <span className="sr-only">Search</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search experiments, algorithms and tags"
        className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted focus-visible:outline-none"
      />
    </label>
  );
}

export function AppHeader({
  crumbs,
  center,
  end,
}: {
  crumbs?: Crumb[];
  center?: ReactNode;
  end?: ReactNode;
}) {
  const nav = useNavigation();
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-6 border-b border-line bg-surface px-5">
      <button
        type="button"
        onClick={() => nav.go({ screen: "gallery" })}
        className="flex items-center gap-2.5 rounded font-display text-lg font-semibold text-ink"
      >
        <FlaskIcon size={22} className="text-accent" />
        Sim Lab
      </button>
      {crumbs && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-1 justify-center">{center}</div>
      {end}
    </header>
  );
}
