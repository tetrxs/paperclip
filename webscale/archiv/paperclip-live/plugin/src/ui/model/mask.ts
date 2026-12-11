// Second masking stage of ADR 0001 ("Maskierung von Secrets"). The server
// already redacts secrets it injected into a run; this stage also catches
// secrets the agent produced or read itself. Every text passes here before it
// leaves the parser.

export const MASK = "••••";

const SECRET_NAME = String.raw`[A-Za-z0-9_.-]*(?:secret|token|password|passwd|pwd|api_?key|private_?key|access_?key|auth(?!or)|credential|cookie|session)[A-Za-z0-9_.-]*`;

type Rule = [RegExp, string | ((...groups: string[]) => string)];

const keepIfMasked = (prefix: string, value: string, suffix = "") =>
  value.startsWith(MASK) || /^(Bearer|Basic|Token)$/i.test(value) ? prefix + value + suffix : prefix + MASK + suffix;

// Order matters: PEM, URL, header, prefix token, JWT, key-value.
const RULES: Rule[] = [
  [/(-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z0-9 ]*PRIVATE KEY-----)/g, `$1${MASK}$2`],
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+):[^\s@/'"]+@/gi, `$1:${MASK}@`],
  [/\b(Authorization:\s*(?:Bearer|Basic|Token)\s+)[^\s'"]+/gi, `$1${MASK}`],
  [/\b(Authorization:\s*)(?!Bearer\b|Basic\b|Token\b)[^\s'"]+/gi, `$1${MASK}`],
  [/\b((?:Set-)?Cookie:\s*)[^'"\n]+/gi, `$1${MASK}`],
  [/\b(github_pat_)[A-Za-z0-9_]{10,}/g, `$1${MASK}`],
  [/\b(gh[pousr]_)[A-Za-z0-9]{16,}/g, `$1${MASK}`],
  [/\b(glpat-)[A-Za-z0-9_-]{10,}/g, `$1${MASK}`],
  [/\b(npm_)[A-Za-z0-9]{20,}/g, `$1${MASK}`],
  [/\b(sk-)[A-Za-z0-9_-]{16,}/g, `$1${MASK}`],
  [/\b(xox[abprs]-)[A-Za-z0-9-]{6,}/g, `$1${MASK}`],
  [/\b((?:AKIA|ASIA))[A-Z0-9]{16}\b/g, `$1${MASK}`],
  [/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g, MASK],
  // "name": "value" and name = "value" in code
  [new RegExp(String.raw`(["']?${SECRET_NAME}["']?\s*[:=]\s*)(["'])([^"'\n]*)\2`, "gi"), (_m, prefix, quote, value) => keepIfMasked(prefix + quote, value, quote)],
  // NAME=value, --name=value
  [new RegExp(String.raw`(\b${SECRET_NAME}=)([^\s'"]+)`, "gi"), (_m, prefix, value) => keepIfMasked(prefix, value)],
  // name: value
  [new RegExp(String.raw`(\b${SECRET_NAME}:[ \t]+)([^\s,;'"}]+)`, "gi"), (_m, prefix, value) => keepIfMasked(prefix, value)],
  // --name value
  [new RegExp(String.raw`(--${SECRET_NAME}[ \t]+)(?!-)([^\s'"]+)`, "gi"), (_m, prefix, value) => keepIfMasked(prefix, value)],
];

export function maskSecrets(text: string): string {
  let out = text;
  for (const [pattern, replacement] of RULES) {
    out = out.replace(pattern, replacement as never);
  }
  return out;
}

const ENV_DUMP = /^\s*(?:env|printenv|export\s+-p|set|declare\s+-x)\s*$/;

/** Masks a command's output. Env dumps lose every value. */
export function maskCommandOutput(command: string, output: string): string {
  if (ENV_DUMP.test(command)) {
    return output.replace(/^((?:declare\s+-x\s+|export\s+)?[A-Za-z_][A-Za-z0-9_]*=).*$/gm, `$1${MASK}`);
  }
  return maskSecrets(output);
}

const SENSITIVE_NAMES = [
  /(^|\/)\.env(\.[^/]*)?$/,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/,
  /\.(pem|key|p12|pfx|keystore|jks)$/,
  /(^|\/)\.(npmrc|pypirc|netrc|pgpass|git-credentials)$/,
  /(^|\/)(credentials|secrets)(\.[a-z]+)?$/,
];
const TEMPLATE = /(^|\/)\.env\.(example|sample|template|dist|defaults)$/;

/** True for files whose content the Live tab never shows. */
export function isSensitivePath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/");
  if (TEMPLATE.test(normalized)) return false;
  return SENSITIVE_NAMES.some((pattern) => pattern.test(normalized));
}
