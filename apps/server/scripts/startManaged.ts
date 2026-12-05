import { resolve } from "node:path";
import { updateRoot } from "../src/utils/appUpdates/shared";
import { mkdir, realpath } from "@toonflow/file";

const directory = resolve(import.meta.dirname, "../../..");
const selectedData = resolve(process.env.TOONFLOW_DATA_DIR || resolve(directory, "data"));
await mkdir(selectedData, { recursive: true });
const dataDirectory = await realpath(selectedData);
const worker = resolve(directory, "build/server/updateProcess.js");
const child = Bun.spawn([process.execPath, worker, "serve", updateRoot(dataDirectory), directory], { cwd: directory, env: { ...process.env, TOONFLOW_DATA_DIR: dataDirectory }, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
process.once("SIGTERM", () => child.kill("SIGTERM"));
process.once("SIGINT", () => child.kill("SIGINT"));
process.exit(await child.exited);
