import { writeWorker } from "./shell.mjs";

await writeWorker(new URL("./dist/", import.meta.url));
