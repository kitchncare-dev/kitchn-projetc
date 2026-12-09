"use server";

import { requestMessagesPath, sendMessage } from "@/lib/messages/server";

// Message du restaurateur au technicien affecté (R03, F22). Confirmé en ligne : il prévient le technicien.

export async function sendRequestMessage(requestId: string, formData: FormData, key: string) {
  return sendMessage(requestMessagesPath(requestId), formData, key);
}
