# Traccar position receiver

Deploy as a Supabase Edge Function with JWT verification disabled because the caller is the Traccar server. The function enforces a private `x-traccar-secret` header itself and uses the Supabase service role only server-side.

Required secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TRACCAR_FORWARD_SECRET`.

Apply `../../traccar-integration.sql` before deployment. Configure Traccar to POST JSON position forwarding to `/functions/v1/traccar-position` over HTTPS. Do not put the shared secret in a public URL or source file.
