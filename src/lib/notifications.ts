/**
 * Booking notifications.
 *
 * There is no email or SMS provider configured for 24 BLENDZ today, so this
 * module never claims a message was sent. It reports NOT_CONFIGURED, the
 * booking still succeeds, and the confirmation screen simply does not mention
 * email. When a provider is added, implement `sendEmail` and the rest of the
 * app needs no changes.
 */

import type { Booking } from '@/lib/types';

export type DeliveryStatus = 'SENT' | 'NOT_CONFIGURED' | 'FAILED';

export type NotificationResult = {
  email: DeliveryStatus;
  sms: DeliveryStatus;
};

type EmailMessage = { to: string; subject: string; text: string };

/**
 * Returns a sender only when a provider is genuinely configured.
 * Wire a real transport in here (Resend, Postmark, SMTP, …) and set the
 * matching environment variables; nothing else has to change.
 */
function getEmailTransport(): ((message: EmailMessage) => Promise<void>) | null {
  return null;
}

function getSmsTransport(): ((to: string, body: string) => Promise<void>) | null {
  return null;
}

export async function notifyBookingCreated(booking: Booking): Promise<NotificationResult> {
  const result: NotificationResult = { email: 'NOT_CONFIGURED', sms: 'NOT_CONFIGURED' };

  const emailTransport = getEmailTransport();
  if (emailTransport && booking.customerEmail) {
    try {
      await emailTransport({
        to: booking.customerEmail,
        subject: `Bokning bekräftad — ${booking.date} ${booking.startTime}`,
        text: `Din tid för ${booking.serviceName} är bokad ${booking.date} kl ${booking.startTime}.`,
      });
      result.email = 'SENT';
    } catch {
      // A failed notification must never fail the booking itself.
      result.email = 'FAILED';
    }
  }

  const smsTransport = getSmsTransport();
  if (smsTransport) {
    try {
      await smsTransport(
        booking.customerPhone,
        `Bokning bekräftad ${booking.date} kl ${booking.startTime}.`,
      );
      result.sms = 'SENT';
    } catch {
      result.sms = 'FAILED';
    }
  }

  return result;
}
