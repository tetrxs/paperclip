import type { DiffHunk } from "../model/events.js";
import { highlightLine, languageFor } from "./highlight.js";

interface Props {
  path: string;
  hunks: DiffHunk[];
}

/** Read-only code view of a change: hunk header, two line number columns, sign, code. */
export function DiffView({ path, hunks }: Props) {
  const language = languageFor(path);
  return (
    <div className="code" role="region" aria-label={`Änderungen in ${path}`} tabIndex={0}>
      {hunks.map((hunk, hunkIndex) => {
        let oldLine = hunk.oldStart;
        let newLine = hunk.newStart;
        return (
          <div key={hunkIndex}>
            {hunks.length > 1 || hunkIndex > 0 ? (
              <div className="hunk">
                @@ −{hunk.oldStart} +{hunk.newStart} @@
              </div>
            ) : null}
            {hunk.lines.map((line, lineIndex) => {
              const sign = line.slice(0, 1);
              const text = line.slice(1);
              const added = sign === "+";
              const removed = sign === "-";
              const oldNumber = added ? "" : String(oldLine);
              const newNumber = removed ? "" : String(newLine);
              if (!added) oldLine += 1;
              if (!removed) newLine += 1;
              return (
                <div key={lineIndex} className={`l${added ? " a" : removed ? " r" : ""}`}>
                  <span className="n">{oldNumber}</span>
                  <span className="n">{newNumber}</span>
                  <span className="s">{added ? "+" : removed ? "−" : ""}</span>
                  <span className="t">
                    {highlightLine(text, language).map((token, tokenIndex) =>
                      token.cls ? (
                        <span key={tokenIndex} className={token.cls}>
                          {token.text}
                        </span>
                      ) : (
                        token.text
                      ),
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
