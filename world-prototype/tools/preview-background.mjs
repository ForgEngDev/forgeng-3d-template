import { fork } from "node:child_process";
import { openSync, closeSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const log = new URL("../preview-server.log", import.meta.url);
const port = 3010;
const previewUrl = "http://127.0.0.1:" + port + "/";

async function servesNeighborhood(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error" });
  return response.ok && /<title>ForgeNG[^<]*proceduralni kvart<\/title>/i.test(await response.text());
}

if (process.argv[2] === "--serve") {
  let server;
  try {
    const { createServer } = await import("vite");
    server = await createServer({ root, server: { host: "127.0.0.1", port, strictPort: true, open: false } });
    await server.listen();
    const url = server.resolvedUrls.local[0];
    if (!(await servesNeighborhood(url))) throw Error("Server nije vratio stranicu kvarta.");
    console.log("PID", process.pid, url);
    process.send({ url });
  } catch (error) {
    console.error("Provera pokretanja:", error.cause?.code ?? error.message);
    await server?.close();
    process.send({ error: String(error) });
    process.exitCode = 1;
  }
} else {
  let existing = false;
  try {
    existing = await servesNeighborhood(previewUrl);
  } catch { /* A stopped server is expected on the first launch. */ }
  if (existing) {
    console.log(previewUrl);
  } else {
    const fd = openSync(log, "a");
    const child = fork(fileURLToPath(import.meta.url), ["--serve"], {
      cwd: root, detached: true, windowsHide: true, stdio: ["ignore", fd, fd, "ipc"],
    });
    closeSync(fd);
    let ready = false;
    child.once("exit", () => {
      if (!ready) {
        console.error("Pokretanje nije uspelo. Pogledaj preview-server.log.");
        process.exitCode = 1;
      }
    });
    child.once("message", message => {
      ready = Boolean(message.url);
      if (ready) console.log(message.url, "(PID " + child.pid + ")");
      else { console.error(message.error); process.exitCode = 1; }
      child.disconnect();
      child.unref();
    });
  }
}
