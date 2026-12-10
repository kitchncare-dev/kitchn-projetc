import { conversationReadResponse, missionMessagesPath } from "@/lib/messages/server";

// Conversation de la mission lue (T13, F22) : messagerie ouverte à l'écran.

export async function POST(_request: Request, { params }: RouteContext<"/bff/technicien/missions/[id]/messages/read">) {
  const { id } = await params;
  return conversationReadResponse(missionMessagesPath, id);
}
