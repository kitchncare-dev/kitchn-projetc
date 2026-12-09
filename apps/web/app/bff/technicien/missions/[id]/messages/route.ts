import { conversationResponse, missionMessagesPath } from "@/lib/messages/server";

// Conversation de la mission (T13, F22), relue par le navigateur toutes les quelques secondes.

export async function GET(_request: Request, { params }: RouteContext<"/bff/technicien/missions/[id]/messages">) {
  const { id } = await params;
  return conversationResponse(missionMessagesPath, id);
}
