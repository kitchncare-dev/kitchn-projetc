import {
  escapeHtml,
  notificationEmail,
  passwordResetEmail,
} from './mail-templates.js';

describe('modèles d’e-mails', () => {
  it('lien de réinitialisation en texte et en HTML', () => {
    const mail = passwordResetEmail({
      to: 'jean@example.com',
      firstName: 'Jean',
      url: 'https://app.example/reset-password?token=abc',
      validMinutes: 30,
    });
    expect(mail.subject).toBe('Réinitialisation de votre mot de passe');
    expect(mail.text).toContain('https://app.example/reset-password?token=abc');
    expect(mail.html).toContain(
      'href="https://app.example/reset-password?token=abc"',
    );
    expect(mail.text).toContain('30 minutes');
  });

  it('échappe le contenu inséré dans le HTML', () => {
    expect(escapeHtml('<b>"x" & \'y\'</b>')).toBe(
      '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;',
    );
    const mail = notificationEmail({
      to: 'a@b.fr',
      firstName: '<script>',
      type: 'technician_document.expired',
      title: 'Titre',
      body: 'Ligne 1\nLigne <2>',
      url: null,
    });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('Ligne &lt;2&gt;');
    expect(mail.category).toBe('technician_document.expired');
  });
});
