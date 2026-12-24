import { readFileSync } from "node:fs";
import path from "node:path";

export function loadLocalEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      const text = readFileSync(path.join(process.cwd(), file), "utf8");
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const index = trimmed.indexOf("=");
        if (index < 0) continue;
        const key = trimmed.slice(0, index);
        const value = trimmed.slice(index + 1);
        if (!process.env[key]) process.env[key] = value;
      }
    } catch {
      // File env opsional.
    }
  }
}
