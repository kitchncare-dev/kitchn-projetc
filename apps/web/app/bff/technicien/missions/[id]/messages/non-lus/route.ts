import { missionMessagesPath, unreadMessagesResponse } from "@/lib/messages/server";

// Nombre de messages non lus de la mission (T13, F22), sans lire la conversation.

export async function GET(_request: Request, { params }: RouteContext<"/bff/technicien/missions/[id]/messages/non-lus">) {
  const { id } = await params;
  return unreadMessagesResponse(missionMessagesPath, id);
}
