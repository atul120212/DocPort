# Deploy Aligarh Doctor Finder

## 1. Publish a preview

Import the repository in Vercel. Choose `apps/web` as Root Directory and Next.js as the framework. Enable inclusion of source files outside the root directory for the workspace. Keep the default install and output settings. Select Node.js 24.x. The repository pins pnpm 10.33.2 and includes its workspace lockfile.

Set `NEXT_PUBLIC_DIRECTORY_MODE=preview` in the environment you intend to deploy. This includes the Production environment if your first public deployment is only a demonstration. Redeploy after changing public variables. No API credentials are needed for preview. Check `/en`, `/hi`, search, maps and the sample directory notice. Patient login and booking are disabled. Use deployment protection for private reviews.

## 2. Prepare services for live booking

- Follow [Supabase setup](SUPABASE.md) for the owner migration connection, restricted runtime login, private schema, verified TLS and database checks. Run migrations from a protected checkout before promoting a release. Never seed a live project.
- Provision verified clinic, specialty, area, doctor, schedule, membership and staff records before enabling search. Test an enrolled administrator before enforcing admin two-factor authentication.
- Provision a persistent Redis service with a Redis protocol URL, support for BullMQ and Lua, and a no-eviction policy. Keep staging and live queues separate.
- Configure Cloudflare Turnstile for the frontend hostname, a mobile verification provider below and approved WhatsApp templates if used. Use separate credentials in staging. Confirm delivery on a controlled device.
- Keep database and provider secrets out of Git, the web project and every `NEXT_PUBLIC_*` variable.

## 3. Deploy the API

Import the same repository as a second Vercel project. Root Directory is `apps/api`, framework is NestJS and Node.js is 24.x. Include external workspace files. Keep the native NestJS entry point `src/main.ts` and default install/build settings. The API uses a checked-in shared source copy. After changing shared code, run `pnpm --filter @adf/api build` and include the synchronized files in the commit.

| API variable | Live value |
| --- | --- |
| DATABASE_URL, DB_SSL, DB_POOL_MAX | Supabase adf_app transaction URL (6543), true, 2 initially |
| REDIS_URL | Managed rediss:// URL shared with the worker |
| CORS_ORIGINS | Exact HTTPS web origins separated by commas, without paths, wildcards or trailing slashes |
| JWT_ACCESS_SECRET, DATA_ENCRYPTION_KEY | Independent randomly generated secrets of at least 32 characters. Retain the encryption key for existing TOTP records |
| OTP_PROVIDER, SMS_PROVIDER | Set to `phone_email` and `disabled` respectively for Phone.Email, or both to `msg91` for MSG91 |
| MSG91_AUTH_KEY, MSG91_TEMPLATE_ID | Only needed for MSG91 |
| TURNSTILE_PROVIDER, TURNSTILE_SECRET_KEY | cloudflare and the matching secret |
| REQUIRE_ADMIN_2FA | true after enrollment |
| S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY, S3_SECRET_KEY, S3_PRIVATE_BUCKET | Private object storage for document uploads. Test upload and read URLs before use |

Leave DISABLE_REDIS, DISABLE_QUEUES, FIXED_MOCK_OTP and SYNC_NOTIFICATIONS unset. Keep the migration connection off Vercel. Verify `GET /api/v1/health` returns HTTP 200 and both dependency flags are true. This check does not cover queue consumption, storage or provider delivery.

### Phone.Email mobile verification

1. Register your frontend origin at the [Phone.Email dashboard](https://admin.phone.email/). Select the [website phone verification plugin](https://www.phone.email/docs-sign-in-with-phone) with the single button and JSON URL callback. Copy its public client ID.
2. In the Vercel web project set `NEXT_PUBLIC_PHONE_EMAIL_CLIENT_ID` as Config. In the API project edit the existing `OTP_PROVIDER=phone_email` and `SMS_PROVIDER=disabled` entries. Redeploy both projects together. Keep Turnstile enabled. To switch back to MSG91, clear the public client ID and configure the MSG91 settings above.
3. Test Book Appointment and My Bookings with a controlled +91 number in staging. Allow the popup. Confirm the browser receives the callback and the API verifies it before issuing a patient session. Check popup cancellation, wrong OTP, retries and provider quota exhaustion.

Phone.Email handles OTP only. Appointment SMS and SMS fallback are disabled. Check [pricing](https://www.phone.email/pricing) before launch and before the six-month offer ends. Configure provider-side limits because API limits apply after the provider sends the OTP.

Treat the verification URL as a credential. Exclude request bodies and outbound verification URLs from telemetry. The API stores one permanent replay hash per successful exchange in persistent Redis. Monitor capacity and avoid flushing these keys. The public integration guide does not document a signed audience or expiry in the JSON response. Confirm app binding and token lifetime with Phone.Email before allowing access to real patient data.

## 4. Start the worker

Run `apps/worker` as a continuously running process with automatic restarts. It consumes BullMQ jobs and sweeps expired holds every minute. The two Vercel projects do not start it.

```sh
pnpm install --frozen-lockfile
pnpm --filter @adf/shared build
pnpm --filter @adf/worker build
pnpm --filter @adf/worker start
```

Set runtime NODE_ENV=production, DATABASE_URL, DB_SSL=true, REDIS_URL, WHATSAPP_PROVIDER=whatsapp_cloud, WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_GRAPH_VERSION to a supported Graph API version. Use the same Supabase project and Redis namespace as the API. Give the worker its own adf_app session pooler URL (5432). The worker expects these positional template fields.

| Template | Body values in order |
| --- | --- |
| booking_confirmed | patientName, doctorName, clinicName, slotTime |
| reminder_24h and reminder_2h | doctorName, slotTime, clinicName |
| review_request | doctorName |
| leave_cancelled | slotTime, reason |

SENT means the provider returned a message ID. Monitor FAILED, old QUEUED and stuck SENDING records and reconcile uncertain provider outcomes before retrying. Automated reconciliation, delivery webhooks and worker SMS fallback are not implemented.

## 5. Switch the web project to live

Set these in Vercel Production, replacing the example hostnames. Configure the same variables against isolated services for a live staging test. Redeploy the frontend.

```dotenv
NEXT_PUBLIC_DIRECTORY_MODE=live
NEXT_PUBLIC_APP_URL=https://directory.example.org
NEXT_PUBLIC_API_URL=https://api.example.org/api/v1
NEXT_PUBLIC_TURNSTILE_SITE_KEY=replace-with-public-site-key
NEXT_PUBLIC_GRIEVANCE_EMAIL=replace-with-monitored-address
```

API_INTERNAL_URL is optional. If used, point it to the same environment with the /api/v1 suffix. Verify both the browser and Vercel server can reach the API. Do not put login protection in front of a public API without configuring the clients to use it.

## 6. Launch checks and rollback

1. In staging, verify real doctor identities, fees, clinic coordinates, approved helpline numbers and local appointment times in both languages. Review public contact information, privacy, retention and consent with the person responsible for patient data.
2. Use an isolated disposable test database for `RUN_DB_TESTS=true pnpm test:integration`. This suite migrates and seeds data and attempts an audit-log deletion. Keep production credentials out of that shell. Confirm conflicting holds, confirmation versus expiration, cancellation, rescheduling, cross-clinic isolation and audit history.
3. Test the full booking journey with Turnstile, actual SMS, appointment confirmation, WhatsApp, hold expiry, reminders, opt-out and staff permissions. Verify an API outage offers retry and never displays sample patients or slots.
4. Alert on health failures, elevated errors, queue submission failures, queue age, worker downtime and stale holds. Test a database restore and incident response. Avoid sending request bodies, phone numbers, OTPs or tokens to monitoring services.
5. Roll back the web and API to previously tested compatible deployments if necessary. Coordinate worker rollback with queue consumers and database compatibility. Pause new bookings during an incident and reconcile existing reservations before reopening. Rolling back application code does not reverse migrations.

References include [Vercel monorepos](https://vercel.com/docs/monorepos), [NestJS deployment](https://vercel.com/docs/frameworks/backend/nestjs), [Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [Turnstile rendering](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/) and [MSG91 SendOTP](https://docs.msg91.com/en/otp/sendotp).
