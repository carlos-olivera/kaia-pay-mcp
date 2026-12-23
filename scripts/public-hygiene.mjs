import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SKIP_DIRS = new Set([".git", "node_modules", "dist"]);

// Written in pieces so that this file passes its own check.
const term = (...parts) => new RegExp(parts.join(""), "i");

/** Text that must not appear anywhere in the public repository. */
export const FORBIDDEN = [
  { name: "payment processor name", pattern: term("tesa", "biz") },
  { name: "legacy brand or domain", pattern: term("pay", "-bo") },
  { name: "pre-launch label", pattern: term("\\bbe", "ta\\b") },
  { name: "closed demo label", pattern: term("demo (cerrada|", "(solo )?por invitaci[oó]n)") },
  { name: "unrelated company", pattern: term("KAIA", "-Bolivia") },
  { name: "processor internals: encryption call", pattern: term("encript", "64") },
  { name: "processor internals: product fields", pattern: term("(cod|cat)", "Producto") },
  { name: "processor internals: spec version", pattern: term("spec v5", "\\.7") },
];

/** Yields `{ path, text }` for every text file; `path` is relative to `root` with `/`. */
export function* textFiles(root, dir = root) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* textFiles(root, full);
    } else if (entry.isFile()) {
      const bytes = readFileSync(full);
      if (bytes.includes(0)) continue; // binary
      yield { path: relative(root, full).split(sep).join("/"), text: bytes.toString("utf8") };
    }
  }
}

/** Lines (`path:line`) whose content matches `pattern`; a matching path is reported as line 0. */
export function findMatches(root, pattern) {
  const found = [];
  for (const { path, text } of textFiles(root)) {
    if (pattern.test(path)) found.push(`${path}:0`);
    text.split("\n").forEach((line, i) => {
      if (pattern.test(line)) found.push(`${path}:${i + 1}`);
    });
  }
  return found;
}
