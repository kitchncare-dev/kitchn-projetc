// Messages reçus par la page publique « Nous contacter » (A55).

export const CONTACT_MESSAGES_PAGE_SIZE = 20;

export type ContactMessageStatus = "OPEN" | "HANDLED";

export type AdminContactMessage = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactMessageStatus;
  handled_at: string | null;
  handled_by_id: string | null;
  created_at: string;
};
