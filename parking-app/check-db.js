// Quick sanity check that the Supabase project is reachable and that the
// expected tables exist.
//
// Credentials are read from the environment so they never end up in git:
//   set SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
//   set SUPABASE_SERVICE_ROLE_KEY=...   (or SUPABASE_ANON_KEY for read-only)
//   node check-db.js
//
// NOTE: a service role key bypasses Row Level Security. Do not commit it, do
// not put it in the mobile app, and rotate it if it has ever been committed.

const { createClient } = require("@supabase/supabase-js");

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error(
    "Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) in the environment.",
  );
  process.exit(1);
}

const supabase = createClient(url, key);

const TABLES = ["users", "vehicle_owners", "vehicles", "parking_records", "logs"];

async function check() {
  let failed = false;

  for (const table of TABLES) {
    const { data, error } = await supabase.from(table).select("*").limit(1);
    if (error) {
      failed = true;
      console.error(`FAIL  ${table}: ${error.message}`);
    } else {
      console.log(`OK    ${table} (${data.length} sample row(s))`);
    }
  }

  process.exit(failed ? 1 : 0);
}

check();
