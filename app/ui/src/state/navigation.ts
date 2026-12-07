// Screen navigation. The desktop app has no URLs, so this is a small state
// machine with a history stack: breadcrumbs and cards push, Back pops, and
// the algorithm rail replaces (so Back still returns to the experiment).

import { createContext, useContext } from "react";

export type Route =
  | { screen: "gallery" }
  /** A gallery folder (`folders.toml`): the experiments it groups. */
  | { screen: "folder"; folderId: string }
  | { screen: "experiment"; experimentId: string }
  /**
   * `compare`: a second algorithm of the experiment, shown side by side.
   * `file`: a source file to show first (a README link to it).
   */
  | { screen: "algorithm"; experimentId: string; algorithmId: string; compare?: string; file?: string };

export interface NavState {
  route: Route;
  history: Route[];
}

export type NavAction = { type: "go"; route: Route } | { type: "replace"; route: Route } | { type: "back" };

export const initialNav: NavState = { route: { screen: "gallery" }, history: [] };

export function sameRoute(a: Route, b: Route): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case "go":
      if (sameRoute(state.route, action.route)) return state;
      return { route: action.route, history: [...state.history, state.route] };
    case "replace":
      return { ...state, route: action.route };
    case "back": {
      const previous = state.history.at(-1);
      if (!previous) return state;
      return { route: previous, history: state.history.slice(0, -1) };
    }
  }
}

export interface Navigation {
  route: Route;
  canGoBack: boolean;
  go(route: Route): void;
  replace(route: Route): void;
  back(): void;
}

export const NavigationContext = createContext<Navigation | null>(null);

export function useNavigation(): Navigation {
  const nav = useContext(NavigationContext);
  if (!nav) throw new Error("useNavigation() outside <NavigationContext.Provider>");
  return nav;
}
