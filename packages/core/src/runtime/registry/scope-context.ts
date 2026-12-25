import { createContext } from "solid-js";
import type { StoresMap } from "../store/store";

/** Store overrides that `<Scope>` provides to the components below it. */
export const ScopeContext = createContext<StoresMap>({});
