// Butler: verschickt Push-Nachrichten.
// Wird von einem Supabase-Webhook aufgerufen, sobald eine neue Zeile in "notifications" steht.
// Braucht drei Geheimnisse (Edge Functions -> Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (z. B. mailto:deine@adresse.de)
// Freiwillig für den verstärkten Notfall-Alarm per SMS/Anruf (Twilio, kostet pro Nachricht):
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (z. B. +4915112345678)
// Version 10: web-push 4 (nur noch "import * as"), supabase-js 2.120.0
import * as webpush from "npm:web-push@4.0.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

// Laufzeit von Supabase: Arbeit nach der Antwort zu Ende führen (siehe unten)
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

Deno.serve(async (req) => {
  try {
    webpush.setVapidDetails(
      Deno.env.get("VAPID_SUBJECT") ?? "mailto:butler@example.org",
      Deno.env.get("VAPID_PUBLIC_KEY") ?? "",
      Deno.env.get("VAPID_PRIVATE_KEY") ?? "",
    );
  } catch (e) {
    return new Response("VAPID-Schlüssel fehlen oder sind falsch: " + (e as Error).message, { status: 500 });
  }
  const payload = await req.json().catch(() => ({}));
  const id = payload?.record?.id;
  if (!id) return new Response("kein Datensatz", { status: 400 });
  // Version 10: Der Datenbank-Webhook wartet nur kurz (oft 1 Sekunde) und bricht dann ab.
  // Damit dabei keine Mitteilung verloren geht (z. B. der Notfall vom Echo Show),
  // antworten wir sofort und verschicken im Hintergrund weiter.
  const job = send(id).catch((e) => console.error("Push", id, e));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
    EdgeRuntime.waitUntil(job);
    return new Response(JSON.stringify({ queued: id }), { status: 202, headers: { "content-type": "application/json" } });
  }
  const res = await job;
  return new Response(JSON.stringify(res ?? {}), { headers: { "content-type": "application/json" } });
});

async function send(id: number) {
  // Nur echte Einträge aus der Datenbank verschicken (nie Inhalte aus der Anfrage selbst)
  const { data: n } = await sb.from("notifications").select("*").eq("id", id).maybeSingle();
  if (!n) return { sent: 0, why: "unbekannt" };
  if (Date.now() - new Date(n.created_at).getTime() > 10 * 60 * 1000) return { sent: 0, why: "zu alt" };

  // Empfänger bestimmen
  let q = sb.from("profiles").select("id, role, has_license").eq("active", true);
  if (n.recipient) q = q.eq("id", n.recipient);
  else q = q.in("role", ["helfer", "admin"]);
  const { data: people, error } = await q;
  if (error) throw new Error(error.message);

  const ids = (people ?? [])
    .filter((p) => !n.only_license || p.has_license)
    .filter((p) => p.id !== n.exclude)
    .map((p) => p.id);
  if (n.kind === "notfall") await alarmPhones(n, ids).catch((e) => console.error("SMS/Anruf", e));
  if (!ids.length) return { sent: 0, why: "niemand" };

  const { data: subs } = await sb.from("push_subscriptions").select("*").in("profile_id", ids);
  // ein Gerät (z. B. das iPad von Oma und Opa) bekommt jede Nachricht nur einmal
  const unique = [...new Map((subs ?? []).map((s) => [s.endpoint, s])).values()];
  if (!unique.length) return { sent: 0, why: "kein Gerät angemeldet" };
  const pids = [...new Set(unique.map((s) => s.profile_id as string))];

  // Zahl am App-Symbol und Namen je Empfänger ("Mama", "Oma", "Agnes" …) – Version 10: in EINEM Schritt
  const badges: Record<string, number> = {};
  const texts: Record<string, { title: string; body: string }> = {};
  const prep = await sb.rpc("push_prep", { p_ids: pids, p_title_tpl: n.title_tpl ?? null, p_body_tpl: n.body_tpl ?? null });
  if (!prep.error && Array.isArray(prep.data)) {
    for (const r of prep.data as { pid: string; badge: number | null; title: string | null; body: string | null }[]) {
      if (typeof r.badge === "number") badges[r.pid] = r.badge;
      texts[r.pid] = { title: r.title || n.title, body: r.body || n.body };
    }
  } else {
    // Datenbank noch ohne Version 10: wie bisher einzeln (Fehler hier stoppen den Versand nicht)
    await Promise.all(pids.map(async (pid) => {
      const b = await sb.rpc("badge_count", { p: pid });
      if (typeof b.data === "number") badges[pid] = b.data;
      if (n.title_tpl || n.body_tpl) {
        const [t, bb] = await Promise.all([
          n.title_tpl ? sb.rpc("push_text", { p: pid, t: n.title_tpl }) : Promise.resolve({ data: null }),
          n.body_tpl ? sb.rpc("push_text", { p: pid, t: n.body_tpl }) : Promise.resolve({ data: null }),
        ]).catch(() => [{ data: null }, { data: null }]);
        texts[pid] = { title: (t.data as string) || n.title, body: (bb.data as string) || n.body };
      }
    }));
  }
  const bodyFor = (pid: string) =>
    JSON.stringify({ title: texts[pid]?.title ?? n.title, body: texts[pid]?.body ?? n.body, url: n.url, tag: "butler-" + n.id, badge: badges[pid] ?? null });
  let sent = 0;
  await Promise.all(unique.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        bodyFor(s.profile_id),
        { TTL: 60 * 60 * 24, urgency: n.kind === "notfall" ? "high" : "normal" },
      );
      sent++;
    } catch (e) {
      // Gerät abgemeldet oder App gelöscht: Abo entfernen
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      } else console.error("Push an Gerät fehlgeschlagen", code, (e as Error).message);
    }
  }));
  console.log("Push", id, n.kind || "", "an", unique.length, "Geräte, ok:", sent);
  return { sent };
}

// ---------- Verstärkter Notfall-Alarm: SMS und/oder Anruf über Twilio (Version 7) ----------
// Nur, wenn im Butler unter Verwalten → Notfall-Alarm eingeschaltet UND die drei TWILIO-Geheimnisse eingetragen sind.
async function alarmPhones(n: { body: string }, _ids: string[]) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"), token = Deno.env.get("TWILIO_AUTH_TOKEN"), from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) return;
  const { data: rows } = await sb.from("settings").select("key, value").in("key", ["alarm_plus_on", "alarm_sms_on", "alarm_call_on", "alarm_sms_to"]);
  const s = Object.fromEntries((rows ?? []).map((r) => [r.key, r.value]));
  if (s.alarm_plus_on !== true || (s.alarm_sms_on !== true && s.alarm_call_on !== true)) return;
  const to: string[] = Array.isArray(s.alarm_sms_to) ? s.alarm_sms_to : [];
  if (!to.length) return;
  const { data: people } = await sb.from("profiles").select("id, phone").in("id", to).eq("active", true);
  const intl = (p: string) => {
    let x = String(p || "").replace(/[^0-9+]/g, "");
    if (x.startsWith("00")) x = "+" + x.slice(2);
    else if (x.startsWith("0")) x = "+49" + x.slice(1);
    return /^\+[1-9][0-9]{6,14}$/.test(x) ? x : "";
  };
  const auth = "Basic " + btoa(sid + ":" + token);
  const api = (what: string, form: Record<string, string>) =>
    fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/${what}.json`, {
      method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form),
    });
  const text = String(n.body || "Notfall im Butler!").slice(0, 300);
  const say = text.replace(/[<>&]/g, " ");
  await Promise.all((people ?? []).map((p) => intl(p.phone)).filter(Boolean).flatMap((num) => [
    s.alarm_sms_on === true ? api("Messages", { To: num, From: from, Body: "🚨 Butler-Notfall: " + text + " Bitte sofort melden!" }) : null,
    s.alarm_call_on === true ? api("Calls", { To: num, From: from, Twiml: `<Response><Say language="de-DE">Achtung, Notfall im Butler. ${say} Bitte sofort melden.</Say><Pause length="1"/><Say language="de-DE">Ich wiederhole: ${say}</Say></Response>` }) : null,
  ].filter(Boolean) as Promise<Response>[]));
}
