# Supabase Deployment & Security Runbook

This guide covers the mandatory setup, database migrations, security remediation, edge function deployment, and mobile build requirements for the **OCR Parking Management System**.

---

## 1. Security Action: Rotate Supabase Service Role Key (Immediate)

> [!CAUTION]
> A previous commit in git history contained the `service_role` key in `parking-app/check-db.js`. Because any repository collaborator could obtain this key and completely bypass Row Level Security (RLS), you **must roll the key immediately**.

### Steps to Rotate:
1. Log in to [Supabase Dashboard](https://supabase.com/dashboard).
2. Open your project.
3. Navigate to **Project Settings** (gear icon) → **API**.
4. Scroll to **Project API Keys** → find `service_role` (secret).
5. Click **Roll key** (or **Generate new key**).
6. Confirm the old key is revoked.

### Important Rules:
- **Never embed the `service_role` key in the mobile app or client `.env` file.**
- The mobile app (`parking-app/.env`) must **only** contain:
  ```env
  SUPABASE_URL=https://<your-project-id>.supabase.co
  SUPABASE_ANON_KEY=<your-anon-public-key>
  ```
- If testing `check-db.js` locally, pass the new key as a temporary terminal environment variable without committing it:
  ```powershell
  $env:SUPABASE_URL="https://<your-project-id>.supabase.co"
  $env:SUPABASE_SERVICE_ROLE_KEY="<your-new-service-role-key>"
  node parking-app/check-db.js
  ```

---

## 2. Run Database Migrations in Order

Apply the SQL migration scripts in sequence using the **Supabase Dashboard → SQL Editor** (or via the Supabase CLI: `supabase db push`).

### Execution Order:
1. **`0001_init.sql`** (`parking-app/supabase/migrations/0001_init.sql`)
   - Creates tables: `users`, `vehicle_owners`, `vehicles`, `parking_records`, `logs`.
   - Configures base Row Level Security (RLS) policies.
   - Creates the `plate_images` Supabase Storage bucket for captured license plate photos.
   - Configures Realtime publications for `parking_records` and `vehicles`.

2. **`0002_allow_guards_register_vehicles.sql`** (`parking-app/supabase/migrations/0002_allow_guards_register_vehicles.sql`)
   - Adds policies allowing authenticated guards to register new vehicle owners and vehicles from the field.

3. **`0003_fix_entry_exit_rls.sql`** (`parking-app/supabase/migrations/0003_fix_entry_exit_rls.sql`)
   - Grants update permissions so guards can toggle `vehicles.status` and mark `parking_records` with `time_out`.
   - Protects immutable identity columns with trigger guards (`restrict_non_admin_vehicle_update`, `restrict_non_admin_record_update`).
   - Grants admin deletion policy on `parking_records`.

> [!WARNING]
> Do not skip migration `0002` or `0003`. If skipped, Postgres will return `0 rows updated` during vehicle check-in/out without returning an explicit error, causing silent failures in the guard UI.

### Verify Realtime Replication:
1. Navigate to **Database** → **Replication** in the Supabase Dashboard.
2. Ensure both `parking_records` and `vehicles` tables have replication toggled **ON**.

---

## 3. Deploy the Edge Function (`create-user`)

Admin user management (creating and deleting guard or admin accounts) is handled server-side through a Supabase Edge Function so the mobile client never needs administrative privileges.

### Prerequisites:
Install and authenticate the Supabase CLI if not already installed:
```bash
npm install -g supabase
supabase login
supabase link --project-ref <your-project-ref>
```

### Deploy:
From the root or `parking-app/` directory:
```bash
cd parking-app
supabase functions deploy create-user
```

*Note: Hosted Supabase Edge Functions automatically have `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` injected by the runtime.*

---

## 4. Bootstrap Initial Admin User

Because account creation requires an admin token, create the very first admin account manually:

1. In Supabase Dashboard, go to **Authentication** → **Users** → **Add User** (Create user with email and password).
2. Copy the generated user UID (`UUID`).
3. Open the **SQL Editor** and run:
   ```sql
   INSERT INTO public.users (id, full_name, role, contact_no)
   VALUES (
     '<PASTE_THE_AUTH_UUID_HERE>',
     'System Administrator',
     'admin',
     '09123456789'
   );
   ```
4. Now sign in using this email and password in the mobile app. From the **Users** screen, you can create additional guard or admin accounts.

---

## 5. Mobile App & Keystore Notes

- **Release Keystore**:
  - `parking-app/android/app/my-release-key.keystore` is gitignored to protect app signing credentials.
  - Keep a secure local backup of your keystore and signing passwords.
  - To build a release APK:
    ```bash
    cd parking-app/android
    ./gradlew clean
    ./gradlew assembleRelease
    ```
- **Rebuilding After Environment Changes**:
  - React Native configuration (`.env`) is bundled at compile time. Whenever you change `SUPABASE_URL` or `SUPABASE_ANON_KEY`, trigger a clean rebuild:
    ```bash
    cd parking-app/android
    ./gradlew clean
    cd ..
    npx react-native run-android
    ```
