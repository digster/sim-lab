import { useEffect, useMemo, useReducer } from "react";
import { CoreContext } from "./core";
import type { CoreApi } from "./core/api";
import { AlgorithmScreen } from "./screens/AlgorithmScreen";
import { ExperimentScreen } from "./screens/ExperimentScreen";
import { FolderScreen } from "./screens/FolderScreen";
import { GalleryScreen } from "./screens/GalleryScreen";
import { initialNav, type Navigation, NavigationContext, navReducer } from "./state/navigation";

export function App({ core }: { core: CoreApi }) {
  const [state, dispatch] = useReducer(navReducer, initialNav);
  const nav = useMemo<Navigation>(
    () => ({
      route: state.route,
      canGoBack: state.history.length > 0,
      go: (route) => dispatch({ type: "go", route }),
      replace: (route) => dispatch({ type: "replace", route }),
      back: () => dispatch({ type: "back" }),
    }),
    [state],
  );

  // In the desktop app the page must stay transparent behind the output pane.
  useEffect(() => {
    document.documentElement.classList.toggle("native", core.native);
  }, [core]);

  const route = state.route;
  return (
    <CoreContext.Provider value={core}>
      <NavigationContext.Provider value={nav}>
        {route.screen === "gallery" && <GalleryScreen />}
        {route.screen === "folder" && <FolderScreen key={route.folderId} folderId={route.folderId} />}
        {route.screen === "experiment" && <ExperimentScreen experimentId={route.experimentId} />}
        {route.screen === "algorithm" && (
          <AlgorithmScreen
            key={route.experimentId}
            experimentId={route.experimentId}
            algorithmId={route.algorithmId}
            compare={route.compare}
            file={route.file}
          />
        )}
      </NavigationContext.Provider>
    </CoreContext.Provider>
  );
}
