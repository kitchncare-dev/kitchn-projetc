import { conversationReadResponse, requestMessagesPath } from "@/lib/messages/server";

// Conversation de la demande lue (R03, F22) : messagerie ouverte à l'écran.

export async function POST(_request: Request, { params }: RouteContext<"/bff/demandes/[id]/messages/read">) {
  const { id } = await params;
  return conversationReadResponse(requestMessagesPath, id);
}
