import { randomBytes } from "node:crypto";
import { sql } from "../db.ts";
import { sha256 } from "../lib/ids.ts";
import { beehiivConfigured, subscribeBeehiiv, unsubscribeBeehiiv } from "../providers/beehiiv.ts";

export type NewsletterStatus = "pending" | "active" | "unsubscribed";

/** Persist the reader's explicit request, then sync it with Beehiiv when configured. */
export async function activateNewsletter(email: string, readerId: number | null, manageToken: string) {
  const outcome = await sql.begin(async (tx) => {
    const [existing] = await tx<{ status: NewsletterStatus; beehiiv_id: string | null; reader_id: number | null }[]>`
      SELECT status, beehiiv_id, reader_id FROM newsletter_subscribers WHERE email = ${email} FOR UPDATE`;
    if (existing?.status === "active" && (existing.beehiiv_id || !beehiivConfigured())) {
      if (readerId && !existing.reader_id) await tx`UPDATE newsletter_subscribers SET reader_id = ${readerId}, updated_at = now() WHERE email = ${email}`;
      return { already: true as const, beehiivId: existing.beehiiv_id };
    }
    if (existing) {
      await tx`UPDATE newsletter_subscribers SET reader_id = coalesce(${readerId}, reader_id), status = 'pending', manage_hash = ${sha256(manageToken)}, subscribed_at = now(), unsubscribed_at = null, updated_at = now() WHERE email = ${email}`;
      return { already: false as const, beehiivId: existing.beehiiv_id };
    }
    await tx`INSERT INTO newsletter_subscribers (email, reader_id, status, manage_hash) VALUES (${email}, ${readerId}, 'pending', ${sha256(manageToken)})`;
    return { already: false as const, beehiivId: null };
  });
  if (outcome.already) return { status: "active" as const, alreadySubscribed: true, deliveryConfigured: beehiivConfigured() };

  let externalId = outcome.beehiivId;
  let status: NewsletterStatus = "pending";
  const deliveryConfigured = beehiivConfigured();
  if (deliveryConfigured) {
    const subscription = await subscribeBeehiiv(email);
    externalId = subscription.id;
    status = subscription.status === "active" ? "active" : "pending";
  }
  await sql`UPDATE newsletter_subscribers SET beehiiv_id = ${externalId}, status = ${status}, updated_at = now() WHERE email = ${email}`;
  return { status, alreadySubscribed: false, deliveryConfigured };
}

async function turnOffExternal(beehiivId: string | null) {
  if (beehiivId) await unsubscribeBeehiiv(beehiivId);
}

export async function unsubscribeNewsletterByToken(token: string): Promise<boolean> {
  const [subscriber] = await sql<{ id: number; beehiiv_id: string | null }[]>`
    SELECT id, beehiiv_id FROM newsletter_subscribers
    WHERE manage_hash = ${sha256(token)} AND status IN ('pending', 'active')`;
  if (!subscriber) return false;
  await turnOffExternal(subscriber.beehiiv_id);
  await sql`UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = now(), updated_at = now() WHERE id = ${subscriber.id}`;
  return true;
}

export async function setReaderNewsletter(readerId: number, email: string, next: "active" | "unsubscribed") {
  if (next === "active") {
    return activateNewsletter(email, readerId, randomBytes(32).toString("base64url"));
  }
  const [subscriber] = await sql<{ id: number; beehiiv_id: string | null }[]>`
    SELECT id, beehiiv_id FROM newsletter_subscribers WHERE reader_id = ${readerId} AND email = ${email}`;
  if (!subscriber) return { status: "unsubscribed" as const, alreadySubscribed: false, deliveryConfigured: beehiivConfigured() };
  await turnOffExternal(subscriber.beehiiv_id);
  await sql`UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = now(), updated_at = now() WHERE id = ${subscriber.id}`;
  return { status: "unsubscribed" as const, alreadySubscribed: false, deliveryConfigured: beehiivConfigured() };
}
