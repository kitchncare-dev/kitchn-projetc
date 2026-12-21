import { messagePhotoResponse, missionMessagesPath } from "@/lib/messages/server";

// Photo d'un message (T13, F22) : l'API donne un lien temporaire (5 minutes), le BFF relaie la photo ou
// redirige vers la vidéo (ADR 0026).

export async function GET(
  request: Request,
  { params }: RouteContext<"/bff/technicien/missions/[id]/messages/[messageId]">,
) {
  const { id, messageId } = await params;
  return messagePhotoResponse(request, missionMessagesPath, id, messageId);
}
