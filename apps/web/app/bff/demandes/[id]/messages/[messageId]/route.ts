import { messagePhotoResponse, requestMessagesPath } from "@/lib/messages/server";

// Photo d'un message (R03, F22) : l'API donne un lien temporaire (5 minutes), le navigateur y est renvoyé.

export async function GET(_request: Request, { params }: RouteContext<"/bff/demandes/[id]/messages/[messageId]">) {
  const { id, messageId } = await params;
  return messagePhotoResponse(requestMessagesPath, id, messageId);
}
