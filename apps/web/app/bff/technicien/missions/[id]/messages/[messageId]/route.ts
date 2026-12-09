import { messagePhotoResponse, missionMessagesPath } from "@/lib/messages/server";

// Photo d'un message (T13, F22) : l'API donne un lien temporaire (5 minutes), le navigateur y est renvoyé.

export async function GET(
  _request: Request,
  { params }: RouteContext<"/bff/technicien/missions/[id]/messages/[messageId]">,
) {
  const { id, messageId } = await params;
  return messagePhotoResponse(missionMessagesPath, id, messageId);
}
