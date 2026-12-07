// Gallery search: experiments and the algorithms inside them.
//
// Browsing (no query, no tag), the gallery's first page shows every folder
// and the experiments in none. Searching or filtering looks through every
// experiment wherever it is filed, so results come back flat (each card
// names its folder), plus the folders whose own title or description match
// the query. Folders have no tags, so a tag alone shows no folders.
//
// A query matches text case-insensitively: titles, descriptions, tags and,
// for algorithms, the language (by id and by name, so "c++" finds cpp). An
// experiment is shown when it matches itself or through one of its
// algorithms; matching algorithms are listed separately so they can be
// opened directly. A tag filter applies at both levels.
//
// Tags compare without regard to case: manifests are written by hand and the
// New experiment dialog lowercases what it is given, so "FFT" and "fft" can
// both turn up, and they are one tag (one chip, one filter).

import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import type { FolderSummary } from "../core/bindings/FolderSummary";
import { languageName } from "./format";

const hit = (fields: string[], query: string) => fields.some((f) => f.toLowerCase().includes(query));

const tagKey = (tag: string) => tag.toLowerCase();
const hasTag = (tags: string[], tag: string) => {
  const key = tagKey(tag);
  return tags.some((t) => tagKey(t) === key);
};

// Alphabetical for people: case ignored, and numbers by value ("2D" before "10D").
const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true }).compare;

export function algorithmMatches(a: AlgorithmSummary, query: string, tag: string | null): boolean {
  if (tag && !hasTag(a.tags, tag)) return false;
  const q = query.trim().toLowerCase();
  return !q || hit([a.title, a.description, a.language, languageName(a.language), ...a.tags], q);
}

export function experimentMatches(
  e: ExperimentSummary,
  algorithms: AlgorithmSummary[],
  query: string,
  tag: string | null,
): boolean {
  const own = algorithms.filter((a) => a.experimentId === e.id);
  const q = query.trim().toLowerCase();
  const tagged = !tag || hasTag(e.tags, tag) || own.some((a) => hasTag(a.tags, tag));
  if (!tagged) return false;
  if (!q || hit([e.title, e.description, ...e.tags], q)) return true;
  return own.some((a) => algorithmMatches(a, q, null));
}

/** A folder matches a query by its own title or description (not its contents). */
export function folderMatches(f: FolderSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q !== "" && hit([f.title, f.description], q);
}

export interface SearchResults {
  /** True while searching or filtering: results are flat, not by folder. */
  active: boolean;
  /** Browsing: every folder. Searching: the folders that match the query. */
  folders: FolderSummary[];
  /** Browsing: the experiments in no folder. Searching: every match. */
  experiments: ExperimentSummary[];
  /** Only while searching or filtering; empty otherwise. */
  algorithms: AlgorithmSummary[];
}

export function search(
  experiments: ExperimentSummary[],
  algorithms: AlgorithmSummary[],
  query: string,
  tag: string | null,
  folders: FolderSummary[] = [],
): SearchResults {
  const active = query.trim() !== "" || tag !== null;
  if (!active) {
    // An experiment whose folder is not listed (it vanished from
    // folders.toml between two reads) shows on its own rather than nowhere.
    const filed = new Set(folders.map((f) => f.id));
    return {
      active,
      folders,
      experiments: experiments.filter((e) => !e.folder || !filed.has(e.folder.id)),
      algorithms: [],
    };
  }
  return {
    active,
    folders: tag === null ? folders.filter((f) => folderMatches(f, query)) : [],
    experiments: experiments.filter((e) => experimentMatches(e, algorithms, query, tag)),
    algorithms: algorithms.filter((a) => algorithmMatches(a, query, tag)),
  };
}

/**
 * Every tag used by an experiment or an algorithm, once each whatever its
 * case, sorted alphabetically. A tag spelled several ways is listed the way
 * most of its uses spell it (the first seen, on a tie).
 */
export function allTags(experiments: ExperimentSummary[], algorithms: AlgorithmSummary[]): string[] {
  // key -> spelling -> uses; Maps keep insertion order, so ties go to the first seen.
  const spellings = new Map<string, Map<string, number>>();
  for (const tag of [...experiments.flatMap((e) => e.tags), ...algorithms.flatMap((a) => a.tags)]) {
    const key = tagKey(tag);
    const uses = spellings.get(key) ?? new Map<string, number>();
    uses.set(tag, (uses.get(tag) ?? 0) + 1);
    spellings.set(key, uses);
  }
  const preferred = (uses: Map<string, number>) =>
    [...uses].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
  return Array.from(spellings.values(), preferred).sort(byName);
}
