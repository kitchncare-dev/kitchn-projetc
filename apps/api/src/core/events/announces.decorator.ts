import { SetMetadata } from '@nestjs/common';

export const ANNOUNCES_KEY = 'announces';
export type Announcement = 'conversation' | 'nothing';

/**
 * Ce qu'une écriture sur une demande, une affectation, une proposition ou un devis annonce aux écrans ouverts. Sans
 * ce décorateur : « la demande a changé ». À poser sur les messages, et sur les écritures que personne n'attend.
 */
export const Announces = (what: Announcement) =>
  SetMetadata(ANNOUNCES_KEY, what);
