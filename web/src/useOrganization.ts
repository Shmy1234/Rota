import { useEffect, useState } from "react";
import { fetchOrg } from "./api";
import type { Org } from "./types";

function savedOrg(personId: string): Org | undefined {
  const clientId = localStorage.getItem(`rota:client:${personId}`);
  if (!clientId) return undefined;
  const replica = JSON.parse(localStorage.getItem(`rota:replica:${clientId}`) ?? "null");
  if (replica?.clientId !== clientId || replica.actorId !== personId) return undefined;
  return replica.org?.people?.some((person: { id: string }) => person.id === personId) ? replica.org : undefined;
}

export function useOrganization(personId?: string) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ owner: string; org?: Org }>();
  useEffect(() => {
    if (!personId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        return await fetchOrg(signal);
      } catch {
        return savedOrg(personId);
      }
    };
    void load().catch(() => undefined).then((org) => {
      if (!signal.aborted) setResult({ owner: personId, org });
    });
    return () => controller.abort();
  }, [personId, attempt]);
  const current = result?.owner === personId ? result : undefined;
  return { org: current?.org, failed: !!current && !current.org, retry: () => {
    setResult(undefined);
    retry(attempt + 1);
  } };
}
