// Butler: verschickt Push-Nachrichten.
// Wird von einem Supabase-Webhook aufgerufen, sobald eine neue Zeile in "notifications" steht.
// Braucht drei Geheimnisse (Edge Functions -> Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (z. B. mailto:deine@adresse.de)
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:butler@example.org",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

Deno.serve(async (req) => {
  const payload = await req.json().catch(() => ({}));
  const n = payload.record;
  if (!n) return new Response("kein Datensatz", { status: 400 });

  // Empfänger bestimmen
  let q = sb.from("profiles").select("id, role, has_license").eq("active", true);
  if (n.recipient) q = q.eq("id", n.recipient);
  else q = q.in("role", ["helfer", "admin"]);
  const { data: people, error } = await q;
  if (error) return new Response(error.message, { status: 500 });

  const ids = (people ?? [])
    .filter((p) => !n.only_license || p.has_license)
    .filter((p) => p.id !== n.exclude)
    .map((p) => p.id);
  if (!ids.length) return new Response("niemand", { status: 200 });

  const { data: subs } = await sb.from("push_subscriptions").select("*").in("profile_id", ids);
  const body = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: "butler-" + n.id });

  // ein Gerät (z. B. das iPad von Oma und Opa) bekommt jede Nachricht nur einmal
  const unique = [...new Map((subs ?? []).map((s) => [s.endpoint, s])).values()];
  let sent = 0;
  await Promise.all(unique.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        body,
        { TTL: 60 * 60 * 24 },
      );
      sent++;
    } catch (e) {
      // Gerät abgemeldet oder App gelöscht: Abo entfernen
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }
  }));
  return new Response(JSON.stringify({ sent }), { headers: { "content-type": "application/json" } });
});
