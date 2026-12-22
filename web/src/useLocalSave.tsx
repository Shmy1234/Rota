import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Device } from "./device";
import type { Operation } from "./types";

function createSaves() {
  const pending = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    busy: (key: string) => pending.has(key),
    start(key: string) {
      pending.add(key);
      notify();
    },
    finish(key: string) {
      pending.delete(key);
      notify();
    },
  };
}

const sessions = new WeakMap<Device, ReturnType<typeof createSaves>>();

function savesFor(device: Device) {
  let saves = sessions.get(device);
  if (!saves) {
    saves = createSaves();
    sessions.set(device, saves);
  }
  return saves;
}

export function useLocalSave(device: Device, key: string) {
  const saves = savesFor(device);
  const saving = () => saves.busy(key);
  const busy = useSyncExternalStore(saves.subscribe, saving);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  useLayoutEffect(() => () => { generation.current++; }, [device, key]);

  async function save(operation: Operation, onSaved?: () => void) {
    if (saving()) return;
    const current = generation.current;
    saves.start(key);
    setFailed(false);
    try {
      await device.submit(operation);
    } catch {
      if (generation.current === current) setFailed(true);
      return;
    } finally {
      saves.finish(key);
    }
    if (generation.current === current) onSaved?.();
  }

  return { busy, saving, save, failed, clearFailure: () => setFailed(false) };
}

export function SaveFailure() {
  return <span className="banner bad" role="alert">Could not save on this device. Check site storage and try again.</span>;
}