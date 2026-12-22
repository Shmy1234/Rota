import { useEffect, useState } from "react";
import { fetchOrg } from "./api";
import { MissingMapping, openBrowserReplica } from "./browserReplica";
import { Device } from "./device";
import type { Session } from "./types";

type Result = { session: Session; device?: Device; orphan?: boolean };

export function useDevice(session?: Session) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const { signal } = controller;
    let device: Device | undefined;
    const close = () => {
      controller.abort();
      device?.close();
    };
    const fail = (error?: unknown) => {
      if (!signal.aborted) setResult({ session, orphan: error instanceof MissingMapping });
      close();
    };
    const open = async () => {
      const org = await fetchOrg(signal).catch(() => undefined);
      const account = await openBrowserReplica(session, org, signal);
      device = await Device.open(account, session.token, signal, fail);
      if (signal.aborted) return device.close();
      setResult({ session, device });
      void device.sync();
    };
    void open().catch(fail);
    return close;
  }, [session, attempt]);
  const current = result?.session === session ? result : undefined;
  return { orphan: current?.orphan, device: current?.device, failed: !!current && !current.device, retry: () => {
    setResult(undefined);
    retry(attempt + 1);
  } };
}
