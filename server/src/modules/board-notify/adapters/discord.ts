const DEFAULT_DISCORD_API_URL = "https://discord.com/api/v10";
const TIMEOUT_MS = 10_000;

/** The Discord REST base; `PAPERCLIP_DISCORD_API_URL` points a test lab at a fake. */
export function discordApiBase(): string {
  return process.env.PAPERCLIP_DISCORD_API_URL?.trim() || DEFAULT_DISCORD_API_URL;
}

/**
 * Sends a direct message from a company's Discord bot. Discord only allows it
 * when the person shares a server with the bot and accepts DMs from it.
 */
export async function sendDiscordDirectMessage(input: {
  botToken: string;
  recipientId: string;
  content: string;
  fetchImpl?: typeof fetch;
  apiBase?: string;
  /** Answer buttons; Discord shows at most five per row. */
  buttons?: { customId: string; label: string }[];
}): Promise<{ channelId: string; messageId: string | null }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const base = (input.apiBase ?? discordApiBase()).replace(/\/+$/, "");
  const post = async (path: string, body: unknown) => {
    const response = await fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { authorization: `Bot ${input.botToken}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Discord answered ${response.status} on ${path.replace(/\/channels\/[^/]+/, "/channels/:id")}`);
    return (await response.json()) as { id?: unknown };
  };
  const channel = await post("/users/@me/channels", { recipient_id: input.recipientId });
  if (typeof channel.id !== "string") throw new Error("Discord returned no DM channel");
  const rows: unknown[] = [];
  const buttons = input.buttons ?? [];
  for (let i = 0; i < buttons.length && rows.length < 5; i += 5) {
    rows.push({
      type: 1,
      components: buttons.slice(i, i + 5).map((button) => ({ type: 2, style: 2, custom_id: button.customId, label: button.label.slice(0, 80) })),
    });
  }
  const message = await post(`/channels/${channel.id}/messages`, {
    content: input.content,
    allowed_mentions: { parse: [] },
    ...(rows.length > 0 ? { components: rows } : {}),
  });
  return { channelId: channel.id, messageId: typeof message.id === "string" ? message.id : null };
}
