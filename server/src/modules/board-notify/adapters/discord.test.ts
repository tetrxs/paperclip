import { describe, expect, it } from "vitest";
import { sendDiscordDirectMessage } from "./discord.js";

describe("sendDiscordDirectMessage", () => {
  it("opens the DM channel, then posts the message without pinging anyone", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const body = url.endsWith("/users/@me/channels") ? { id: "dm-9" } : { id: "msg-1" };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const sent = await sendDiscordDirectMessage({ botToken: "tok", recipientId: "123", content: "Done: LAB-1", fetchImpl, apiBase: "http://fake/api/v10/" });
    expect(sent).toEqual({ channelId: "dm-9", messageId: "msg-1" });
    expect(calls.map((call) => call.url)).toEqual(["http://fake/api/v10/users/@me/channels", "http://fake/api/v10/channels/dm-9/messages"]);
    expect(calls[0]!.init.headers).toMatchObject({ authorization: "Bot tok", "content-type": "application/json" });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ recipient_id: "123" });
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ content: "Done: LAB-1", allowed_mentions: { parse: [] } });
  });

  it("adds answer buttons in rows of five", async () => {
    const bodies: unknown[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: url.endsWith("/channels") ? "dm-9" : "msg-1" }), { status: 200 });
    }) as unknown as typeof fetch;
    await sendDiscordDirectMessage({
      botToken: "tok", recipientId: "1", content: "Mia asks", fetchImpl, apiBase: "http://fake",
      buttons: [{ customId: "pcbn:a:0", label: "Yes" }, { customId: "pcbn:a:1", label: "No" }],
    });
    expect(bodies[1]).toMatchObject({
      components: [{ type: 1, components: [
        { type: 2, style: 2, custom_id: "pcbn:a:0", label: "Yes" },
        { type: 2, style: 2, custom_id: "pcbn:a:1", label: "No" },
      ] }],
    });
  });

  it("fails with the status and never with the token", async () => {
    const fetchImpl = (async () => new Response("{\"message\":\"Cannot send messages to this user\"}", { status: 403 })) as unknown as typeof fetch;
    const error = await sendDiscordDirectMessage({ botToken: "secret-token", recipientId: "1", content: "x", fetchImpl, apiBase: "http://fake" }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("403");
    expect((error as Error).message).not.toContain("secret-token");
  });
});
