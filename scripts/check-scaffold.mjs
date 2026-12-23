import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FORBIDDEN, findMatches, textFiles } from "./public-hygiene.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const MCP_URL = "https://mcp.pay.kaialatam.com/mcp";
const API_URL = "https://api.pay.kaialatam.com";
const SANDBOX_URL = "https://sandbox.pay.kaialatam.com";

const plugin = JSON.parse(read(".claude-plugin/plugin.json"));
const mcp = JSON.parse(read(".mcp.json"));
const pkg = JSON.parse(read("package.json"));
const errors = [];

function requirePhrases(path, phrases) {
  const text = read(path);
  for (const phrase of phrases) {
    if (!text.includes(phrase)) errors.push(`${path} missing ${phrase}`);
  }
  return text;
}

// Plugin manifest and MCP pointer
if (plugin.name !== "kaia-pay") errors.push("plugin name");
if (!plugin.description || !plugin.version || !plugin.author?.name || !plugin.license) {
  errors.push("plugin.json missing directory fields");
}
if (plugin.version !== pkg.version) errors.push("plugin.json and package.json versions differ");
if (plugin.termsOfServiceUrl !== "https://pay.kaialatam.com/terminos.html") errors.push("plugin terms URL");
if (plugin.privacyPolicyUrl !== "https://pay.kaialatam.com/privacidad.html") errors.push("plugin privacy URL");
const server = mcp.mcpServers?.["kaia-pay"];
if (server?.type !== "http" || server.url !== MCP_URL) {
  errors.push(".mcp.json must point at the production MCP URL");
}

// Skills
const skills = ["cobrar", "reenviar-qr", "ventas-hoy", "qr-vencidos"];
for (const name of skills) {
  const text = read(`skills/${name}/SKILL.md`);
  if (!text.startsWith("---\n") || !text.includes(`name: ${name}`) || !text.includes("description:")) {
    errors.push(`skill frontmatter: ${name}`);
  }
}
const cobrar = requirePhrases("skills/cobrar/SKILL.md", [
  "create_qr_charge",
  "get_qr_image",
  "get_payment_status",
  "BOB",
]);
if (/\bcart_id\s*:/.test(cobrar)) errors.push("cobrar skill must not pass cart fields");

// MCP App view
const html = requirePhrases("ui/qr-charge.html", [
  "ui/initialize",
  "ui/notifications/initialized",
  "ui/notifications/tool-result",
  "Mostrar QR al cliente",
  "qr_image_url",
  "get_payment_status",
]);
if (/<script[^>]+src=/.test(html) || /unpkg\.com|esm\.sh|cdn\./.test(html)) {
  errors.push("ui must stay self-contained");
}

// Docs and legal
const readme = requirePhrases("README.md", [
  "Security model",
  MCP_URL,
  "https://mcp.pay.kaialatam.com/.well-known/oauth-protected-resource",
  API_URL,
  `${SANDBOX_URL}/sandbox/signup`,
  "kp:read",
  "kp:charge",
  "docs/SANDBOX.md",
  "openapi/openapi-v1.yaml",
  "sdk/",
  "examples/",
]);
const words = readme.replace(/```[\s\S]*?```/g, " ").split(/\s+/).filter(Boolean).length;
if (words < 40) errors.push(`README prose too short (${words})`);
requirePhrases("docs/SANDBOX.md", [`${SANDBOX_URL}/sandbox/signup`, `${SANDBOX_URL}/mcp`, "X-PayBo-Signature"]);
requirePhrases("ui/README.md", [MCP_URL]);
for (const path of ["TERMS.md", "PRIVACY.md"]) {
  requirePhrases(path, [
    "Carlos Alberto Olivera Terrazas",
    "carlos.olivera@kaialatam.com",
    "prod-2026-12-v1.0",
    "ValidMe LLC",
    MCP_URL,
  ]);
}

// OpenAPI: canonical servers only, real wire headers
const openapi = requirePhrases("openapi/openapi-v1.yaml", [
  `- url: ${API_URL}`,
  `- url: ${SANDBOX_URL}`,
  "X-PayBo-Signature",
  "X-PayBo-Event-Id",
  "X-PayBo-Event-Type",
]);
for (const [, url] of openapi.matchAll(/^\s*- url: (\S+)/gm)) {
  if (url !== API_URL && url !== SANDBOX_URL) errors.push(`openapi: unexpected server ${url}`);
}

// Nothing internal, no secrets
for (const { name, pattern } of FORBIDDEN) {
  for (const where of findMatches(root, pattern)) errors.push(`forbidden text (${name}) in ${where}`);
}
const secret = new RegExp(
  [
    ...["sk_", "rk_"].flatMap((p) => [p + "live", p + "test"]),
    "BEGIN [A-Z ]*PRIVATE" + " KEY",
    "client_" + "secret",
    // Real Kaia-Pay credentials; placeholders such as pbk_test_TU_KEY or whsec_… do not match.
    "pbk_(live|test|admin)_(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{20,}",
    "whsec_(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{20,}",
  ].join("|"),
  "i",
);
for (const { path, text } of textFiles(root)) {
  if (secret.test(text)) errors.push(`secret-like pattern in ${path}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("scaffold ok");
