// Gallery search: experiments and the algorithms inside them.
//
// A query matches text case-insensitively: titles, descriptions, tags and,
// for algorithms, the language (by id and by name, so "c++" finds cpp). An
// experiment is shown when it matches itself or through one of its
// algorithms; matching algorithms are listed separately so they can be
// opened directly. A tag filter applies at both levels.

import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { languageName } from "./format";

const hit = (fields: string[], query: string) => fields.some((f) => f.toLowerCase().includes(query));

export function algorithmMatches(a: AlgorithmSummary, query: string, tag: string | null): boolean {
  if (tag && !a.tags.includes(tag)) return false;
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
  const tagged = !tag || e.tags.includes(tag) || own.some((a) => a.tags.includes(tag));
  if (!tagged) return false;
  if (!q || hit([e.title, e.description, ...e.tags], q)) return true;
  return own.some((a) => algorithmMatches(a, q, null));
}

export interface SearchResults {
  experiments: ExperimentSummary[];
  /** Only while searching or filtering; empty otherwise. */
  algorithms: AlgorithmSummary[];
}

export function search(
  experiments: ExperimentSummary[],
  algorithms: AlgorithmSummary[],
  query: string,
  tag: string | null,
): SearchResults {
  const active = query.trim() !== "" || tag !== null;
  return {
    experiments: experiments.filter((e) => experimentMatches(e, algorithms, query, tag)),
    algorithms: active ? algorithms.filter((a) => algorithmMatches(a, query, tag)) : [],
  };
}

/** Every tag used by an experiment or an algorithm, sorted. */
export function allTags(experiments: ExperimentSummary[], algorithms: AlgorithmSummary[]): string[] {
  return [...new Set([...experiments.flatMap((e) => e.tags), ...algorithms.flatMap((a) => a.tags)])].sort();
}
