import { conversationResponse, requestMessagesPath } from "@/lib/messages/server";

// Conversation de la demande (R03, F22), relue par le navigateur toutes les quelques secondes.

export async function GET(request: Request, { params }: RouteContext<"/bff/demandes/[id]/messages">) {
  const { id } = await params;
  return conversationResponse(request, requestMessagesPath, id);
}
