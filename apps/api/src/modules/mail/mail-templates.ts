import type { MailMessage } from './mailer.js';

/** Échappe le texte inséré dans le HTML d'un e-mail. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

interface Layout {
  to: string;
  category: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  footer?: string;
}

/** Mise en page commune : texte brut et HTML sobre (pas d'image ni de suivi). */
function render(layout: Layout): MailMessage {
  const footer =
    layout.footer ??
    'Cet e-mail vous est envoyé automatiquement par Kitchn. Merci de ne pas y répondre.';
  const text = [
    layout.greeting,
    '',
    ...layout.paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(layout.action
      ? [`${layout.action.label} : ${layout.action.url}`, '']
      : []),
    '--',
    footer,
  ].join('\n');
  const html = [
    '<!doctype html><html lang="fr"><body style="font-family:Arial,sans-serif;line-height:1.5;color:#1f2937">',
    `<p>${escapeHtml(layout.greeting)}</p>`,
    ...layout.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    layout.action
      ? `<p><a href="${escapeHtml(layout.action.url)}" style="display:inline-block;padding:10px 16px;background:#1f2937;color:#ffffff;text-decoration:none;border-radius:6px">${escapeHtml(layout.action.label)}</a></p>` +
        `<p style="font-size:12px;color:#6b7280">Si le bouton ne fonctionne pas, copiez ce lien : ${escapeHtml(layout.action.url)}</p>`
      : '',
    `<hr style="border:none;border-top:1px solid #e5e7eb"><p style="font-size:12px;color:#6b7280">${escapeHtml(footer)}</p>`,
    '</body></html>',
  ].join('');
  return {
    to: layout.to,
    subject: layout.subject,
    text,
    html,
    category: layout.category,
  };
}

const greeting = (firstName: string) => `Bonjour ${firstName},`;

export function passwordResetEmail(input: {
  to: string;
  firstName: string;
  url: string;
  validMinutes: number;
}): MailMessage {
  return render({
    to: input.to,
    category: 'password_reset',
    subject: 'Réinitialisation de votre mot de passe',
    greeting: greeting(input.firstName),
    paragraphs: [
      'Vous avez demandé à réinitialiser le mot de passe de votre compte Kitchn.',
      `Ce lien est valable ${input.validMinutes} minutes et ne sert qu’une fois.`,
      'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.',
    ],
    action: { label: 'Choisir un nouveau mot de passe', url: input.url },
  });
}

export function emailVerificationEmail(input: {
  to: string;
  firstName: string;
  url: string;
  validHours: number;
}): MailMessage {
  return render({
    to: input.to,
    category: 'email_verification',
    subject: 'Confirmez votre adresse e-mail',
    greeting: greeting(input.firstName),
    paragraphs: [
      'Pour finaliser votre compte Kitchn, confirmez votre adresse e-mail.',
      `Ce lien est valable ${input.validHours} heures.`,
      'Si vous n’avez pas créé de compte, ignorez cet e-mail.',
    ],
    action: { label: 'Confirmer mon adresse', url: input.url },
  });
}

/** E-mail qui accompagne une notification du centre interne. */
export function notificationEmail(input: {
  to: string;
  firstName: string;
  type: string;
  title: string;
  body: string;
  url: string | null;
}): MailMessage {
  return render({
    to: input.to,
    category: input.type,
    subject: input.title,
    greeting: greeting(input.firstName),
    paragraphs: input.body.split('\n').filter((line) => line.trim()),
    action: input.url ? { label: 'Ouvrir Kitchn', url: input.url } : undefined,
  });
}
