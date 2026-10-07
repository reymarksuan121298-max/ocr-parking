// Supabase Edge Function: create-user
// Admin-only auth/user management.
//
// The service role key lives ONLY here on the server. The mobile app calls this
// function with the signed-in admin's own JWT, so shipping the app never
// exposes a key that bypasses Row Level Security.
//
// Deploy with: supabase functions deploy create-user
//
// Body:
//   { action: "create", email, password, full_name, role, contact_no? }
//   { action: "delete", user_id }

import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing Authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: "Server is missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY." }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Validate the *caller's* JWT explicitly. Passing the token avoids relying
    // on session storage, which does not exist inside an edge function.
    const callerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    const {
      data: { user: caller },
      error: callerError,
    } = await adminClient.auth.getUser(callerToken);

    if (callerError || !caller) {
      return json({ error: "Invalid session" }, 401);
    }

    const { data: callerProfile } = await adminClient
      .from("users")
      .select("role")
      .eq("id", caller.id)
      .single();

    if (callerProfile?.role !== "admin") {
      return json({ error: "Only admins can manage accounts" }, 403);
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return json({ error: "Invalid JSON body" }, 400);
    }

    const action = body.action ?? "create";

    if (action === "delete") {
      if (!body.user_id) {
        return json({ error: "user_id is required" }, 400);
      }
      const { error } = await adminClient.auth.admin.deleteUser(body.user_id);
      if (error) {
        return json({ error: error.message }, 400);
      }
      return json({ ok: true });
    }

    if (action !== "create") {
      return json({ error: `Unknown action: ${action}` }, 400);
    }

    const { email, password, full_name, role, contact_no } = body;
    if (!email || !password || !full_name || !role) {
      return json({ error: "Missing required fields" }, 400);
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createError || !created.user) {
      return json({ error: createError?.message ?? "User creation failed" }, 400);
    }

    const { error: profileError } = await adminClient.from("users").insert({
      id: created.user.id,
      full_name,
      role,
      contact_no: contact_no ?? null,
    });

    if (profileError) {
      // Roll back: without this the account can sign in but never shows up in
      // the user list, because public.users has no row for it.
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json({ error: profileError.message }, 400);
    }

    return json({ id: created.user.id });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
