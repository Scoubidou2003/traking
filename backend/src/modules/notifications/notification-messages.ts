import { ShipmentStatus } from '@prisma/client';

/**
 * Customer-facing notification copy, per organization locale. Kept in code
 * (not in the i18n JSON) because these messages are sent from background jobs
 * that have no request locale — the organization's `defaultLocale` decides.
 */

export type NotificationLocale = 'fr' | 'en';

/** Status changes that trigger a customer notification. */
export const NOTIFIABLE_STATUSES: readonly ShipmentStatus[] = [
  ShipmentStatus.CREATED,
  ShipmentStatus.PICKED_UP,
  ShipmentStatus.IN_TRANSIT,
  ShipmentStatus.OUT_FOR_DELIVERY,
  ShipmentStatus.DELIVERY_ATTEMPTED,
  ShipmentStatus.DELIVERY_FAILED,
  ShipmentStatus.DELIVERED,
  ShipmentStatus.RETURN_IN_PROGRESS,
];

type Copy = { headline: string; body: string };

const COPY: Record<NotificationLocale, Partial<Record<ShipmentStatus, Copy>>> = {
  fr: {
    CREATED: {
      headline: 'Votre colis est enregistré',
      body: 'Votre expéditeur a préparé un envoi à votre attention.',
    },
    PICKED_UP: {
      headline: 'Votre colis a été pris en charge',
      body: 'Le transporteur a récupéré votre colis.',
    },
    IN_TRANSIT: {
      headline: 'Votre colis est en transit',
      body: 'Votre colis est en route vers votre région.',
    },
    OUT_FOR_DELIVERY: {
      headline: 'Livraison prévue aujourd’hui',
      body: 'Votre colis est en cours de livraison.',
    },
    DELIVERY_ATTEMPTED: {
      headline: 'Tentative de livraison',
      body: 'Nous n’avons pas pu vous remettre votre colis. Une nouvelle tentative sera organisée.',
    },
    DELIVERY_FAILED: {
      headline: 'Livraison non effectuée',
      body: 'La livraison de votre colis n’a pas pu être réalisée. Le transporteur va vous recontacter.',
    },
    DELIVERED: {
      headline: 'Votre colis a été livré',
      body: 'Votre colis a été remis avec succès.',
    },
    RETURN_IN_PROGRESS: {
      headline: 'Retour à l’expéditeur',
      body: 'Votre colis est en cours de retour vers l’expéditeur.',
    },
  },
  en: {
    CREATED: {
      headline: 'Your parcel is registered',
      body: 'Your sender has prepared a shipment for you.',
    },
    PICKED_UP: {
      headline: 'Your parcel has been picked up',
      body: 'The carrier has collected your parcel.',
    },
    IN_TRANSIT: {
      headline: 'Your parcel is in transit',
      body: 'Your parcel is on its way to your area.',
    },
    OUT_FOR_DELIVERY: {
      headline: 'Delivery expected today',
      body: 'Your parcel is out for delivery.',
    },
    DELIVERY_ATTEMPTED: {
      headline: 'Delivery attempted',
      body: 'We could not hand over your parcel. Another attempt will be arranged.',
    },
    DELIVERY_FAILED: {
      headline: 'Delivery not completed',
      body: 'Your parcel could not be delivered. The carrier will contact you.',
    },
    DELIVERED: {
      headline: 'Your parcel has been delivered',
      body: 'Your parcel was handed over successfully.',
    },
    RETURN_IN_PROGRESS: {
      headline: 'Returning to sender',
      body: 'Your parcel is on its way back to the sender.',
    },
  },
};

const UI: Record<NotificationLocale, { cta: string; footer: string }> = {
  fr: { cta: 'Suivre mon colis', footer: 'Message automatique, merci de ne pas répondre.' },
  en: { cta: 'Track my parcel', footer: 'Automated message, please do not reply.' },
};

export function notificationCopy(locale: string, status: ShipmentStatus) {
  const lang: NotificationLocale = locale === 'en' ? 'en' : 'fr';
  const copy = COPY[lang][status];
  return copy ? { lang, ...copy, ...UI[lang] } : null;
}
