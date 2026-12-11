import { useId, useState } from "react";

export interface SliderImage {
  contentPath: string;
  filename: string;
}

/**
 * Two versions of one image stacked on top of each other: the newer one fills
 * the frame and the older one shows to the left of a divider. A native range
 * input drives the divider, so arrow keys, Home/End and touch work without
 * extra code; it stays invisible on top of the picture and draws its focus
 * ring on the handle.
 */
export function BeforeAfterSlider({
  before,
  after,
  onOpen,
}: {
  before: SliderImage;
  after: SliderImage;
  /** Opens one version in the gallery. */
  onOpen?: (contentPath: string) => void;
}) {
  const [position, setPosition] = useState(50);
  const captionId = useId();
  return (
    <figure className="m-0 flex w-full min-w-0 flex-col gap-1.5" data-before-after>
      <div className="relative w-full overflow-hidden rounded-md border border-border bg-muted">
        <img src={after.contentPath} alt={after.filename} className="block h-auto w-full select-none" draggable={false} />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          data-before-layer
        >
          <img src={before.contentPath} alt={before.filename} className="h-full w-full select-none object-contain" draggable={false} />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
          aria-label={`Compare ${before.filename} with ${after.filename}`}
          aria-describedby={captionId}
          aria-valuetext={`${position}% ${before.filename}`}
          className="peer absolute inset-0 h-full w-full cursor-ew-resize appearance-none bg-transparent opacity-0"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background shadow-sm"
          style={{ left: `${position}%` }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-xs text-muted-foreground shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
          style={{ left: `${position}%` }}
        >
          ⇆
        </div>
      </div>
      <figcaption id={captionId} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <VersionLabel label="Before" image={before} onOpen={onOpen} />
        <VersionLabel label="After" image={after} onOpen={onOpen} align="end" />
      </figcaption>
    </figure>
  );
}

function VersionLabel({
  label,
  image,
  onOpen,
  align = "start",
}: {
  label: string;
  image: SliderImage;
  onOpen?: (contentPath: string) => void;
  align?: "start" | "end";
}) {
  const text = (
    <>
      <span className="font-medium text-foreground">{label}</span> · <span className="truncate">{image.filename}</span>
    </>
  );
  const className = `min-w-0 truncate ${align === "end" ? "text-right" : ""}`;
  return onOpen ? (
    <button type="button" className={`${className} rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`} onClick={() => onOpen(image.contentPath)}>
      {text}
    </button>
  ) : (
    <span className={className}>{text}</span>
  );
}
