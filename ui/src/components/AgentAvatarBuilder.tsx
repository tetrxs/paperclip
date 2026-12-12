import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dices, Undo2 } from "lucide-react";
import { AGENT_PALETTE_IDS, builtAvatarUrl, defaultBuiltAvatar, withPaletteColor, resolveAgentAppearance, type AgentAppearance, type BuiltAvatar, type BuiltAvatarStyle } from "@paperclipai/shared";
import { agentAvatarsApi, type BuiltAvatarPart, type BuiltAvatarStyleInfo } from "@/api/agentAvatars";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AgentAvatar } from "./AgentAvatar";

/** Names people use for a style's parts; anything else is spelled out from its key. */
const PART_LABELS: Record<string, string> = {
  top: "Hair and hats", head: "Hair", hair: "Hair", clothing: "Clothing", clothesColor: "Clothing color", clothingColor: "Clothing color",
  clothingGraphic: "Shirt print", accessories: "Glasses", accessoriesColor: "Glasses color", glasses: "Glasses", facialHair: "Beard",
  beard: "Beard", hatColor: "Hat color", hairColor: "Hair color", skinColor: "Skin", headContrastColor: "Hair color", body: "Outfit",
  bodyIcon: "Badge", gesture: "Gesture", baseColor: "Color", sides: "Sides", texture: "Texture", face: "Face",
};

export function partLabel(key: string) {
  return PART_LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_m, c: string) => ` ${c.toLowerCase()}`);
}

function randomIndex(length: number) {
  const bytes = new Uint32Array(1);
  globalThis.crypto.getRandomValues(bytes);
  return bytes[0]! % length;
}

/** Faces a colleague should have by default; everything stays choosable by hand. */
const FRIENDLY: Partial<Record<string, Record<string, string[]>>> = {
  avataaars: {
    eyes: ["default", "happy", "wink", "squint", "side", "surprised"],
    mouth: ["default", "smile", "twinkle", "serious"],
    eyebrows: ["default", "defaultNatural", "raisedExcited", "raisedExcitedNatural", "upDown", "upDownNatural", "flatNatural"],
  },
  openPeeps: { face: ["calm", "cheeky", "smile", "smileBig", "smileTeethGap", "solemn", "contempt", "eyesClosed", "awe", "blank"] },
  bottts: { eyes: ["bulging", "eva", "frame1", "frame2", "glow", "happy", "hearts", "robocop", "round", "roundFrame01", "roundFrame02", "shade01"], mouth: ["smile01", "smile02", "square01", "square02", "grill01"] },
};
/** The parts people reach for first: hair, clothes, glasses; colours after their part. */
const PART_ORDER = ["top", "head", "hair", "clothing", "body", "accessories", "glasses", "facialHair", "beard", "face", "eyes", "mouth", "lips", "eyebrows", "brows", "skinColor"];
export function orderedParts(parts: BuiltAvatarPart[]) {
  const rank = (p: BuiltAvatarPart) => {
    const own = PART_ORDER.indexOf(p.key);
    if (own >= 0) return own * 2;
    // "clothesColor" belongs to "clothing", "facialHairColor" to "facialHair": same stem.
    const stem = p.key.replace(/Color$/, "").slice(0, 5);
    const owner = p.key === stem ? -1 : PART_ORDER.findIndex((k) => k.slice(0, 5) === stem);
    return owner >= 0 ? owner * 2 + 1 : 1000 + (p.kind === "color" ? 1 : 0);
  };
  return [...parts].sort((a, b) => rank(a) - rank(b));
}

/** Every part chosen at random from friendly faces; optional parts are left off half the time. */
export function randomBuiltAvatar(style: BuiltAvatarStyleInfo, seed: string): BuiltAvatar {
  const options: Record<string, string> = {};
  for (const part of style.parts) {
    const optional = part.values[0] === "none";
    if (optional && randomIndex(2) === 0) { options[part.key] = "none"; continue; }
    const friendly = FRIENDLY[style.id]?.[part.key]?.filter((v) => part.values.includes(v));
    const values = friendly?.length ? friendly : optional ? part.values.slice(1) : part.values;
    options[part.key] = values[randomIndex(values.length)]!;
  }
  return { style: style.id, seed, options };
}

/** A part as it shows now: the explicit choice, or the first value as a stand-in. */
function chosen(built: BuiltAvatar, part: BuiltAvatarPart) {
  return built.options[part.key];
}

export interface AgentAvatarBuilderProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agent: { id: string; name: string; appearance?: AgentAppearance | null };
  onSave: (appearance: AgentAppearance) => Promise<unknown>;
}

export function AgentAvatarBuilder({ open, onOpenChange, agent, onSave }: AgentAvatarBuilderProps) {
  const current = useMemo(() => resolveAgentAppearance(agent.appearance, agent.id), [agent.appearance, agent.id]);
  const styles = useQuery({ queryKey: ["agent-avatar-styles"], queryFn: agentAvatarsApi.styles, staleTime: 60 * 60_000, enabled: open });
  const [draft, setDraft] = useState<AgentAppearance>(current);
  const [activePart, setActivePart] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setDraft(current); setActivePart(null); setError(null); } }, [open, current]);

  const styleInfo = styles.data?.styles.find((s) => s.id === draft.built?.style) ?? null;
  const parts = useMemo(() => orderedParts(styleInfo?.parts ?? []), [styleInfo]);
  const part = parts.find((p) => p.key === activePart) ?? parts[0] ?? null;

  function pickStyle(style: BuiltAvatarStyleInfo) {
    if (draft.built?.style === style.id) return;
    // A built avatar replaces an uploaded picture.
    const { customAvatarAssetId: _upload, ...rest } = draft;
    setDraft({ ...rest, built: randomBuiltAvatar(style, draft.built?.seed || agent.name) });
    setActivePart(orderedParts(style.parts)[0]?.key ?? null);
  }
  function pick(key: string, value: string) {
    if (!draft.built) return;
    setDraft({ ...draft, built: { ...draft.built, options: { ...draft.built.options, [key]: value } } });
  }
  async function save() {
    setSaving(true); setError(null);
    try { await onSave(draft); onOpenChange(false); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not save the avatar"); }
    finally { setSaving(false); }
  }

  const { built: _built, customAvatarAssetId: _upload, ...plain } = draft;
  const standard = { ...plain, built: defaultBuiltAvatar(agent.id) };
  const isStandard = JSON.stringify(draft.built) === JSON.stringify(standard.built);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Build {agent.name}'s avatar</DialogTitle>
          <DialogDescription>Pick a style, then dress it up. The color is used for the name everywhere.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
          <div className="grid content-start justify-items-center gap-2">
            <div className="flex size-40 items-center justify-center rounded-xl border border-border bg-muted/40" style={{ boxShadow: `inset 0 -6px 0 var(--agent-accent-${draft.paletteId})` }}>
              <AgentAvatar appearance={draft} name={agent.name} size={128} label={`${agent.name} avatar preview`} />
            </div>
            <span className="text-sm font-semibold" style={{ color: `var(--agent-accent-${draft.paletteId})` }}>{agent.name}</span>
            <div className="flex gap-1">
              <Button size="xs" variant="outline" disabled={!styleInfo} onClick={() => styleInfo && setDraft({ ...draft, built: randomBuiltAvatar(styleInfo, draft.built?.seed || agent.name) })}>
                <Dices /> Surprise me
              </Button>
              {isStandard ? null : (
                <Button size="xs" variant="ghost" onClick={() => setDraft(standard)} title="Back to the default avatar">
                  <Undo2 /> Default
                </Button>
              )}
            </div>
          </div>

          <div className="grid min-w-0 content-start gap-3">
            <section className="grid gap-1.5" aria-label="Style">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Style</h3>
              <div className="flex flex-wrap gap-1.5">
                {styles.isLoading ? <span className="text-xs text-muted-foreground">Loading styles…</span> : null}
                {styles.data?.styles.map((style) => (
                  <button key={style.id} type="button" aria-pressed={draft.built?.style === style.id} onClick={() => pickStyle(style)}
                    className={cn("flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-sm hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      draft.built?.style === style.id && "border-primary bg-accent")}>
                    <img src={builtAvatarUrl({ style: style.id, seed: agent.name, options: {} })} alt="" className="size-6" />
                    {style.label}
                  </button>
                ))}
              </div>
            </section>

            {draft.built && styleInfo && part ? (
              <>
                <div className="flex flex-wrap gap-1" role="tablist" aria-label="Parts">
                  {parts.map((p) => (
                    <button key={p.key} type="button" role="tab" aria-selected={p.key === part.key} onClick={() => setActivePart(p.key)}
                      className={cn("rounded-full px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        p.key === part.key && "bg-accent text-accent-foreground")}>
                      {partLabel(p.key)}
                    </button>
                  ))}
                </div>
                <div role="tabpanel" aria-label={partLabel(part.key)} className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-1.5">
                  {part.values.map((value) => {
                    const selected = chosen(draft.built!, part) === value;
                    const preview: BuiltAvatar = { ...draft.built!, options: { ...draft.built!.options, [part.key]: value } };
                    return (
                      <button key={value} type="button" aria-pressed={selected} aria-label={`${partLabel(part.key)}: ${value === "none" ? "none" : value}`} onClick={() => pick(part.key, value)}
                        className={cn("relative flex aspect-square items-center justify-center rounded-md border border-border bg-muted/30 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          selected && "border-primary ring-2 ring-primary/40")}>
                        <img src={builtAvatarUrl(withPaletteColor(preview, draft.paletteId))} alt="" loading="lazy" className="size-full p-0.5" />
                        {value === "none" ? <span className="absolute bottom-0.5 text-[10px] text-muted-foreground">none</span> : null}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  {styleInfo.label} by {styleInfo.creator}, {styleInfo.license}. Drawn on this server with DiceBear.
                </p>
              </>
            ) : !styles.isLoading ? (
              <p className="text-sm text-muted-foreground">Choose a style above to start building. Until then {agent.name} keeps the uploaded picture.</p>
            ) : null}

            <section className="grid gap-1.5" aria-label="Color">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Color</h3>
              <div className="flex flex-wrap gap-1.5">
                {AGENT_PALETTE_IDS.map((id) => (
                  <button key={id} type="button" aria-pressed={draft.paletteId === id} aria-label={id.replace(/-/g, " ")} title={id.replace(/-/g, " ")} onClick={() => setDraft({ ...draft, paletteId: id })}
                    className={cn("size-6 rounded-full border border-border focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", draft.paletteId === id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
                    style={{ background: `var(--agent-accent-${id})` }} />
                ))}
              </div>
            </section>
          </div>
        </div>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save avatar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
