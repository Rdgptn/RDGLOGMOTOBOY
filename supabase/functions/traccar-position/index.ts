import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const jsonHeaders = { "content-type": "application/json; charset=utf-8" };
function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}
function firstObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function finite(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}
function iso(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const expected = Deno.env.get("TRACCAR_FORWARD_SECRET");
  const supplied = req.headers.get("x-traccar-secret");
  if (!expected || !supplied || supplied !== expected) return reply(401, { error: "unauthorized" });

  let payload: unknown;
  try { payload = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  const root = firstObject(payload);
  if (!root) return reply(400, { error: "invalid_payload" });
  // Traccar JSON forwarding sends a device object and a position object.
  // Accept the known wrapper and flat form to allow compatible Traccar releases.
  const device = firstObject(root.device);
  const position = firstObject(root.position) ?? root;
  const uniqueId = String(device?.uniqueId ?? root.uniqueId ?? root.deviceId ?? "").trim();
  const lat = finite(position.latitude ?? position.lat);
  const lng = finite(position.longitude ?? position.lng ?? position.lon);
  const accuracy = finite(position.accuracy);
  if (!uniqueId || lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return reply(400, { error: "missing_or_invalid_device_position" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply(503, { error: "backend_not_configured" });
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: deliveries, error: lookupError } = await db
    .from("deliveries")
    .select("id")
    .eq("traccar_device_id", uniqueId)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .limit(2);
  if (lookupError) return reply(500, { error: "delivery_lookup_failed" });
  if (!deliveries?.length) return reply(200, { accepted: true, ignored: "no_active_delivery" });
  if (deliveries.length !== 1) return reply(409, { error: "device_has_multiple_active_deliveries" });

  const { error: insertError } = await db.from("tracking_locations").insert({
    delivery_id: deliveries[0].id,
    lat,
    lng,
    accuracy: accuracy !== null && accuracy >= 0 ? accuracy : null,
    recorded_at: iso(position.fixTime ?? position.deviceTime ?? position.serverTime),
  });
  if (insertError) return reply(500, { error: "position_store_failed" });
  return reply(200, { accepted: true });
});
