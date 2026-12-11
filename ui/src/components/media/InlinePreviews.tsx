import { useEffect, useRef, useState } from "react";

/**
 * Renders its children only once the placeholder comes near the viewport, so
 * a long thread with many PDFs does not fetch them all on open. Without
 * IntersectionObserver (old browsers, tests) it renders right away.
 */
function useNearViewport<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !ref.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: "400px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

/**
 * The first page of a PDF through the browser's own viewer. Where the browser
 * cannot show PDFs inline the object falls back to a plain link.
 */
export function PdfPreview({ contentPath, filename }: { contentPath: string; filename: string }) {
  const { ref, near } = useNearViewport<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className="h-80 w-full max-w-[var(--tc-image-grid-max-width)] overflow-hidden rounded-md border border-border bg-muted"
      data-pdf-preview
    >
      {near ? (
        <object
          data={`${contentPath}#page=1&view=FitH&toolbar=0`}
          type="application/pdf"
          aria-label={`Preview of ${filename}`}
          className="h-full w-full"
        >
          <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
            <a href={contentPath} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Open {filename}
            </a>
          </div>
        </object>
      ) : null}
    </div>
  );
}

/** A video that plays where it stands; only its metadata loads up front. */
export function VideoPreview({ contentPath, filename }: { contentPath: string; filename: string }) {
  return (
    <div className="w-full max-w-[var(--tc-image-grid-max-width)] overflow-hidden rounded-md border border-border bg-muted" data-video-preview>
      <video src={contentPath} controls preload="metadata" playsInline aria-label={filename} className="block max-h-96 w-full" />
    </div>
  );
}
