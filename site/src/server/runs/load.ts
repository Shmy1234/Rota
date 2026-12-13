import { notFound } from "next/navigation";
import { markOpened } from "../library/actions";
import { getSchedule, getSync } from "./store";

export async function loadSchedule(id: string) {
  const run = await getSchedule(id);
  if (!run) notFound();
  await markOpened(id);
  return run;
}

export async function loadSync(id: string) {
  const run = await getSync(id);
  if (!run) notFound();
  await markOpened(id);
  return run;
}
