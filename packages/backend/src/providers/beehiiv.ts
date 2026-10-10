import { credential } from "../config.ts";

const API = "https://api.beehiiv.com/v2";

export interface BeehiivSubscription {
  id: string;
  status: string;
}

export class BeehiivError extends Error {
  readonly status: number;
  constructor(status: number) { super(`Beehiiv request failed (${status})`); this.status = status; }
}

function credentials(): { apiKey: string; publicationId: string } | null {
  const apiKey = credential("integrations", "BEEHIIV_API_KEY");
  const publicationId = credential("integrations", "BEEHIIV_PUBLICATION_ID");
  return apiKey && publicationId ? { apiKey, publicationId } : null;
}

export function beehiivConfigured(): boolean {
  return credentials() !== null;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = credentials();
  if (!config) throw new BeehiivError(503);
  const response = await fetch(`${API}/publications/${config.publicationId}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new BeehiivError(response.status);
  return await response.json() as T;
}

/** Create/reactivate only after the reader explicitly asks to subscribe. */
export async function subscribeBeehiiv(email: string): Promise<BeehiivSubscription> {
  const response = await request<{ data: BeehiivSubscription }>("/subscriptions", {
    method: "POST",
    body: JSON.stringify({ email, reactivate_existing: true, send_welcome_email: false }),
  });
  return response.data;
}

/** Use Beehiiv's supported unsubscribe operation; never delete a subscriber by raw email. */
export async function unsubscribeBeehiiv(subscriptionId: string): Promise<void> {
  await request<unknown>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "PUT",
    body: JSON.stringify({ unsubscribe: true }),
  });
}
