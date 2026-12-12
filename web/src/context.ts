import { createContext, useContext, useSyncExternalStore } from "react";
import type { Device, DeviceSnapshot } from "./device";
import type { Org, Person } from "./types";

export type AppContext = { token: string; org: Org; device: Device; me: Person };

export const Ctx = createContext<AppContext | undefined>(undefined);

export function useApp(): AppContext {
  const value = useContext(Ctx);
  if (!value) throw new Error("no app context");
  return value;
}

export function useSnapshot(device: Device): DeviceSnapshot {
  return useSyncExternalStore(device.subscribe, device.getSnapshot);
}
