import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(import.meta.url));
const services = [
  { name: "server", cwd: join(rootDir, "server"), args: ["start"] },
  { name: "stack", cwd: join(rootDir, "stack"), args: ["run", "dev"] },
];

const children = [];
let shuttingDown = false;

/** Pipe a stream line-by-line with a service prefix. */
function pipeWithPrefix(stream, prefix, target) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      target.write(`[${prefix}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buffer) target.write(`[${prefix}] ${buffer}\n`);
  });
}

/** Terminate all spawned service process trees. */
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.pid || child.killed) continue;
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
        stdio: "ignore",
      });
    } else {
      child.kill("SIGTERM");
    }
  }
  setTimeout(() => process.exit(exitCode), 300);
}

for (const svc of services) {
  const child = spawn("npm", svc.args, {
    cwd: svc.cwd,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);

  pipeWithPrefix(child.stdout, svc.name, process.stdout);
  pipeWithPrefix(child.stderr, svc.name, process.stderr);

  child.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[${svc.name}] exited with code ${code ?? "null"}`);
    }
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
