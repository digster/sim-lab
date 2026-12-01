import { isTauri } from "@tauri-apps/api/core";
import { createContext, useContext } from "react";
import type { CoreApi } from "./api";
import { createMockCore } from "./mock";
import { createTauriCore } from "./tauri";

/** The real core inside the desktop app, the mock in a plain browser. */
export function createCore(): CoreApi {
  return isTauri() ? createTauriCore() : createMockCore();
}

export const CoreContext = createContext<CoreApi | null>(null);

export function useCore(): CoreApi {
  const core = useContext(CoreContext);
  if (!core) throw new Error("useCore() outside <CoreContext.Provider>");
  return core;
}

export type * from "./api";
