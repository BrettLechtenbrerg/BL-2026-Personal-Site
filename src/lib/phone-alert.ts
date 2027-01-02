// A buzz on Brett's iPhone (the Pushover app) when a speaking request comes in. Brett, 2 Jan 2027: "yes to your suggested
// updates". Off until PUSHOVER_APP_TOKEN and PUSHOVER_USER_KEY are set in Vercel. Free of '@/' imports so node --test loads it.
export interface PhoneAlert {
  title: string;
  message: string;
  url?: string;
  urlTitle?: string;
}
export type PhoneAlertResult = { ok: true } | { ok: false; error: string; notSetUp?: boolean };

const ENDPOINT = "https://api.pushover.net/1/messages.json";
const TIMEOUT_MS = 5_000;

export async function sendPhoneAlert(
  alert: PhoneAlert,
  deps: { env?: Record<string, string | undefined>; fetch?: typeof fetch } = {},
): Promise<PhoneAlertResult> {
  const env = deps.env ?? process.env;
  const token = (env.PUSHOVER_APP_TOKEN ?? "").trim();
  const user = (env.PUSHOVER_USER_KEY ?? "").trim();
  if (!token || !user) return { ok: false, error: "not set up", notSetUp: true };
  try {
    const res = await (deps.fetch ?? fetch)(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        user,
        title: alert.title.slice(0, 250),
        message: alert.message.slice(0, 1024),
        sound: "incoming",
        ...(alert.url ? { url: alert.url, url_title: alert.urlTitle } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? { ok: true } : { ok: false, error: `Pushover answered ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
