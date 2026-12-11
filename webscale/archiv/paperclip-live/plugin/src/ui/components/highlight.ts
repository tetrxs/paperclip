// Tiny syntax highlighting for the diff view (design: 4 classes only).
// It colors keywords, strings, numbers and comments line by line. Lines are
// highlighted on their own, so a string that spans lines stays uncolored.

export type TokenClass = "tk" | "ts" | "tn" | "tc" | null;
export interface Token {
  text: string;
  cls: TokenClass;
}

type Language = "js" | "json" | "sh" | "py" | "css" | "yaml" | "go" | null;

const KEYWORDS: Record<Exclude<Language, null>, string[]> = {
  js: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "import", "from", "export", "default", "class", "new", "await", "async", "type", "interface", "extends", "true", "false", "null", "undefined", "try", "catch", "throw", "of", "in", "switch", "case", "break"],
  json: ["true", "false", "null"],
  sh: ["if", "then", "else", "fi", "for", "do", "done", "case", "esac", "export", "function", "return", "while", "local", "set"],
  py: ["def", "return", "if", "elif", "else", "for", "while", "import", "from", "as", "class", "None", "True", "False", "with", "try", "except", "raise", "in", "not", "and", "or", "lambda", "yield", "async", "await"],
  css: ["important"],
  yaml: ["true", "false", "null"],
  go: ["func", "return", "if", "else", "for", "range", "package", "import", "type", "struct", "interface", "var", "const", "nil", "true", "false", "go", "defer", "switch", "case"],
};

export function languageFor(path: string): Language {
  const name = path.toLowerCase();
  if (/\.(m?[jt]sx?|cjs|mts|cts)$/.test(name)) return "js";
  if (/\.json$/.test(name)) return "json";
  if (/\.(sh|bash|zsh)$/.test(name) || /(^|\/)(dockerfile|makefile)$/.test(name)) return "sh";
  if (/\.py$/.test(name)) return "py";
  if (/\.(css|scss)$/.test(name)) return "css";
  if (/\.(ya?ml|toml)$/.test(name)) return "yaml";
  if (/\.go$/.test(name)) return "go";
  return null;
}

const comment: Record<Exclude<Language, null>, RegExp | null> = {
  js: /\/\/.*$|\/\*.*?\*\//,
  json: null,
  sh: /(^|\s)#.*$/,
  py: /#.*$/,
  css: /\/\*.*?\*\//,
  yaml: /(^|\s)#.*$/,
  go: /\/\/.*$/,
};

export function highlightLine(text: string, language: Language): Token[] {
  if (!language) return [{ text, cls: null }];
  const words = new Set(KEYWORDS[language]);
  const commentPattern = comment[language];
  const pattern = new RegExp(
    [
      commentPattern ? `(?<c>${commentPattern.source})` : null,
      String.raw`(?<s>"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\`(?:[^\`\\]|\\.)*\`)`,
      String.raw`(?<n>\b\d+(?:\.\d+)?\b)`,
      String.raw`(?<w>\b[A-Za-z_][A-Za-z0-9_]*\b)`,
    ]
      .filter(Boolean)
      .join("|"),
    "g",
  );
  const tokens: Token[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    const groups = match.groups ?? {};
    let cls: TokenClass = null;
    if (groups.c !== undefined) cls = "tc";
    else if (groups.s !== undefined) cls = "ts";
    else if (groups.n !== undefined) cls = "tn";
    else if (groups.w !== undefined && words.has(groups.w)) cls = "tk";
    if (!cls) continue;
    if (index > last) tokens.push({ text: text.slice(last, index), cls: null });
    tokens.push({ text: match[0], cls });
    last = index + match[0].length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last), cls: null });
  return tokens.length ? tokens : [{ text, cls: null }];
}
