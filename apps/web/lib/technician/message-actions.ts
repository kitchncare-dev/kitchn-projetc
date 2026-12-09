"use server";

import { missionMessagesPath, sendMessage } from "@/lib/messages/server";

// Message du technicien au restaurateur (T13, F22). Confirmé en ligne : il prévient le restaurateur.

export async function sendMissionMessage(assignmentId: string, formData: FormData, key: string) {
  return sendMessage(missionMessagesPath(assignmentId), formData, key);
}
