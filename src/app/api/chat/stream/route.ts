import { db } from "@/lib/db";
import { chatBus, convChannel, customerChannel, customerStateDTO, findCustomerConversation, getChatIdentity, messageDTO } from "@/lib/chat";
import { parseCursor, sseResponse, waitForEvent } from "@/lib/sse";

const STREAM_MS = 5 * 60 * 1000;
const POLL_MS = 4000;

/** Live updates for the visitor's own conversation: new messages, typing, read/closed state. */
export async function GET(request: Request) {
  const identity = await getChatIdentity();
  // First contact from staff: no local chat history or conversation id is required.
  // Wake just this account. The widget fetches the actual messages using its current session.
  if (new URL(request.url).searchParams.has("watch")) {
    const userId = identity.user?.id;
    if (!userId) return new Response(null, { status: 204 });
    return sseResponse(request.signal, async (io) => {
      const deadline = Date.now() + STREAM_MS;
      while (!io.closed && Date.now() < deadline) {
        const latest = await db.chatConversation.findFirst({
          where: { userId }, orderBy: { number: "desc" }, select: { customerUnread: true },
        });
        if (latest?.customerUnread) {
          io.send("available", {});
          return;
        }
        await waitForEvent(chatBus, customerChannel(userId), 15_000, request.signal);
      }
    });
  }
  const conversation = await findCustomerConversation(identity);
  // 204 tells EventSource to stop reconnecting: there is nothing to follow yet.
  if (!conversation) return new Response(null, { status: 204 });
  const channel = convChannel(conversation.id);
  let cursor = parseCursor(request);

  return sseResponse(request.signal, async (io) => {
    const sent = new Set<string>();
    let lastState = "";
    const onBus = (e: { type: string }) => {
      if (e.type === "typing") io.send("typing", {});
    };
    chatBus.on(channel, onBus);
    try {
      const deadline = Date.now() + STREAM_MS;
      while (!io.closed && Date.now() < deadline) {
        const [messages, state] = await Promise.all([
          db.chatMessage.findMany({
            // A small overlap covers rows committed out of order; duplicates are skipped by id.
            where: { conversationId: conversation.id, createdAt: { gt: new Date(cursor.getTime() - 3000) } },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: 100,
          }),
          db.chatConversation.findUnique({ where: { id: conversation.id }, select: { userId: true, status: true, staffReadAt: true, customerUnread: true } }),
        ]);
        // A guest stream must stop when another tab attaches this conversation to an account.
        if (!state || state.userId !== (identity.user?.id ?? null)) {
          io.send("state", { status: "CLOSED", staffReadAt: null, unread: 0, online: false });
          break;
        }
        for (const m of messages) {
          if (sent.has(m.id)) continue;
          sent.add(m.id);
          if (m.createdAt > cursor) cursor = m.createdAt;
          io.send("message", messageDTO(m, false), cursor.toISOString());
        }
        const s = JSON.stringify(customerStateDTO(state));
        if (s !== lastState) {
          lastState = s;
          io.send("state", JSON.parse(s));
        }
        await waitForEvent(chatBus, channel, POLL_MS, request.signal);
      }
    } finally {
      chatBus.off(channel, onBus);
    }
  });
}
