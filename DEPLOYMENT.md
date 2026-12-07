# Deploy Evolix

## ClinicOS production deployment

For the current Next.js application, configure an independent `.env.clinicos` on the deployment host and use `compose.clinicos.yaml` with `compose.clinicos.edge.yaml`. See [ClinicOS setup](README.md#clinicos-nextjs-and-postgresql) and [public website hosting](README.md#public-websites-and-custom-domains) for the database, DNS, HTTPS, and provider settings.

Initialize the platform owner, create each customer clinic, and let the owner enter services, prices, locations, and clinician hours. New websites remain private until the owner publishes. Run the notification worker when enabling live reminders and connect each clinic's payment account before accepting online payments.

### Render and Neon behind a Cloudflare Workers URL

Prepare a dedicated Neon database. Use the direct, TLS-enabled Neon owner connection for `pnpm clinicos:db` and the platform-owner bootstrap. The migration creates the restricted `clinicos_app` role in SQL. Use that role for `CLINICOS_DATABASE_URL` on Render and keep the Neon owner credentials outside the running web service.

Connect the GitHub repository to a Render **Web Service**. Select Docker, set the Dockerfile path to `./Dockerfile.clinicos`, set `PORT` to `3040`, and set the health check path to `/api/healthz`. Store `AUTH_SECRET`, `CLINICOS_EDGE_KEY`, `CLINICOS_DATABASE_URL`, and `CLINICOS_PHONE_SECRET` as Render environment secrets. Leave `AUTH_URL` unset so platform and staff sessions use their respective public hostnames. Set `AUTH_TRUST_HOST=true` and `CLINICOS_INTERNAL_ORIGIN=http://127.0.0.1:3040`.

For the `evolixstudios.workers.dev` account subdomain, set `CLINICOS_DOMAIN=evolixstudios.workers.dev` on Render and configure the three public origins.

- `CLINICOS_GATEWAY_ORIGIN=https://clinicos.evolixstudios.workers.dev`
- `CLINICOS_APP_ORIGIN=https://app.evolixstudios.workers.dev`
- `CLINICOS_ADMIN_ORIGIN=https://admin.evolixstudios.workers.dev`

Deploy `deploy/cloudflare/worker.mjs` as Workers named `clinicos`, `app`, and `admin`. Each Worker needs its own `CLINICOS_PUBLIC_HOST` (its hostname), `CLINICOS_RENDER_ORIGIN` (the HTTPS `onrender.com` origin), and the same `CLINICOS_EDGE_KEY` as Render. The key must contain at least 32 characters. Each patient website on `workers.dev` needs a Worker named for its clinic slug. Verify direct Render requests receive 404 for the workspace while health checks succeed, then verify each public host with a fictional account.

When Render wakes from idle, the Worker serves the ClinicOS loading screen directly. The browser checks the same hostname's `/api/healthz` and reloads the requested page when the database is ready. Requests that expect JSON get a retryable 503 during startup. Deploy the Worker code itself to update this screen.

Render watches the repository's `main` branch for app updates. The [Deploy ClinicOS Workers workflow](.github/workflows/deploy-cloudflare-workers.yml) tests and publishes the three existing Workers when a push changes the Worker code, its tests, or the workflow. Store the account-owned token as `CLOUDFLARE_API_TOKEN` in the repository's Actions secrets. Give it Individual Workers Editor access to `admin`, `app`, and `clinicos`. The deploy uploads code and retains the existing runtime variables and secrets. Run **Deploy ClinicOS Workers** from the Actions tab for the first deployment if the token was added after the workflow was pushed.

Free Render compute and `workers.dev` support a hosted evaluation. Provide an always-on web service, a Redis-compatible store, the notification worker, and configured providers before accepting live appointments with SMS verification or promising timed reminders.

## Legacy SQLite production installation

The retained Express and SQLite application runs separately. Its deployment and data migration are described below.

Use a Linux server with Docker Engine and the Compose plugin. Point a domain's DNS to the server, allow inbound TCP 80 and 443, and keep the application port private. Install the project in a private directory on an encrypted filesystem.

Generate independent secrets on a machine with Node.js 24 or newer, without printing them. If generated locally, transfer the configuration file privately to the server:

```text
npm run configure:production -- clinic.your-domain.com owner@your-domain.com
```

This writes a new `.env.production` file and refuses to overwrite an existing one. Keep its setup token and backup key private and store a separate secure copy of the backup key.

Start the deployment:

```text
docker compose --env-file .env.production up -d --build
```

Caddy obtains and renews HTTPS certificates. Only the proxy exposes host ports. The application runs as a non-root user with a read-only container filesystem and a persistent data volume. `TRUST_PROXY=1` is appropriate for this bundled single-proxy topology; do not expose the application directly with that setting.

Open `https://clinic.your-domain.com/admin/`. Create the first platform super-admin with the server `SETUP_TOKEN`. Platform administrators manage tenant onboarding, access and an audit trail. They cannot open clinic staff workspaces without a separately issued clinic account.

1. Select **Create clinic** and choose its name and URL slug.
2. Give the clinic's setup page and setup code privately to its verified owner. Share the code only with the intended owner. Regenerate it from the directory if needed before the owner completes setup.
3. The owner chooses their username and password at `/c/<slug>/#roles`, configures clinic details, and creates separate staff accounts from **Staff & access**.
4. Publish the clinic's patient URL `/c/<slug>/`. The patient site and all staff workspaces use that clinic's database. Suspending a clinic blocks patient and staff access and signs staff out. Reactivate it from the platform directory.

On upgrade, `DATABASE_PATH` stays assigned to **City Care Clinic** at `/c/city-care/`. Existing records and user accounts stay in that file. The former root patient address redirects there. Existing staff should sign in again so the browser receives the tenant-specific session cookie.

Production startup refuses missing HTTPS origin, weak/missing bootstrap token or missing backup encryption key. Staff cookies are Secure, HttpOnly and SameSite Strict in production. The hosted checkout handoff uses a separate Secure, HttpOnly, SameSite Lax signup cookie. Browser API writes use same-origin JSON. Provider webhooks validate their provider signatures. The patient portal uses staff-issued, expiring single-use codes scoped to an individual visit.

## Paid clinic signup and website domains

1. Keep the main Evolix address in `CLINIC_DOMAIN`. Set `CLINIC_SITE_BASE_DOMAIN` to an address your business manages, such as `sites.example.com`. Add a DNS wildcard record such as `*.sites.example.com` pointing to the Evolix reverse proxy. For example, the clinic slug `olive-clinic` publishes at `olive-clinic.sites.example.com`. Existing links under `/c/<slug>/` continue to work.
2. Create an INR subscription plan in Razorpay. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID` and `RAZORPAY_WEBHOOK_SECRET` in the private production environment. Set `RAZORPAY_BILLING_CYCLES` to the number of recurring charges advertised for your plan. It defaults to 12. Use Razorpay test mode in staging.
3. Configure the Razorpay `subscription.charged` webhook at `https://<CLINIC_DOMAIN>/webhooks/razorpay/subscriptions` with the same webhook secret. Share `https://<CLINIC_DOMAIN>/subscribe/` with clinics. A confirmed charge provisions the tenant and opens owner setup. Pending reservations and card authorization alone do not grant access. Clinics should return to the original signup browser after hosted checkout. A platform admin can reissue an unused owner setup code if the browser session is lost.
4. In **Clinic website settings**, the owner can share the Evolix address or add their own domain. Add the displayed ownership TXT record, then point the domain at Evolix. Use the displayed CNAME target for subdomains. For an apex domain, use your provider’s ALIAS, ANAME or CNAME flattening, or point A and AAAA records directly to the reverse proxy. Click **Verify DNS** after the TXT record propagates. Caddy requests an HTTPS certificate after the verified domain points to the server. The ownership status only confirms the TXT record. Check the HTTPS address from an external network before sharing it.

The bundled proxy exposes only public booking, the patient portal, and waiting-room features on hosted clinic domains. Staff sign in on the main Evolix address. Caddy checks a fast internal allowlist before issuing a certificate. Only active tenants with a configured subdomain or verified custom domain are eligible. Existing platform-created clinics keep their managed access. For paid clinics, confirmed recurring charges extend access through the paid period. Public hosting and online booking pause after that period. The clinic’s staff records remain available from the main Evolix workspace.

See the [Razorpay subscription API](https://razorpay.com/docs/api/payments/subscriptions/create-subscription/), [Razorpay webhooks](https://razorpay.com/docs/webhooks/subscriptions/), and [Caddy on-demand HTTPS](https://caddyserver.com/docs/automatic-https#on-demand-tls).

## Backups and restoration

When `BACKUP_KEY` is configured, the server takes an encrypted SQLite online backup on startup and every six hours. AES-256-GCM authenticates the backup contents. The backup directory defaults to `/app/data/backups` in Docker and is covered by the persistent data volume. Scheduled backups are stored under separate platform and clinic slug directories. Archive the platform and clinic backups together. A temporary plaintext snapshot is removed after encryption. Copy encrypted backups to secure off-server storage; keeping the only copy on this server does not protect against server loss. Configure retention on that off-server store.

Make an additional backup for the first clinic. To back up another clinic or the platform registry manually, set `DATABASE_PATH` for the backup command.

```text
docker compose --env-file .env.production exec app npm run backup
```

Backups are named `clinic-<timestamp>-<random>.sqlite.enc`. Restore to a **new** file; existing databases are never overwritten:

```text
docker compose --env-file .env.production exec app npm run restore -- /app/data/backups/your-backup.sqlite.enc /app/data/restored.sqlite
```

The restore command decrypts, authenticates and checks the SQLite file before publishing the output file. A wrong key fails and leaves no restored database. To activate a restored database, stop the app and preserve its current data volume. Restore the platform registry and affected clinic database files to the corresponding locations before restarting. SQLite WAL and SHM files for the old database must stay with the saved copy of that database. Check on a staging copy before activating the restored volume.

Store the backup key independently: encrypted backups cannot be recovered if the key is lost. The active SQLite database is not encrypted by this application; use encrypted server storage and restricted host/volume access.

## Updates and operational checks

Take a backup, update the source, then run the Compose start command again. The data volume is retained. Do not use `docker compose down -v` unless you deliberately intend to erase stored volumes.

`/healthz` is the public liveness endpoint. Signed-in owners can view configuration and backup status under **Clinic settings**. Backend logs omit passwords and patient payloads. The owner is responsible for access review, off-server backups and restoration drills.

## Before using real patient records

Configure the actual clinic identity and approved operational procedures; verify staff roles, appointment capacity, patient identity checks, allergy recording, report review, dispensing, invoice reconciliation, and receipt printing with the clinic team. Publish the clinic's approved privacy/contact and retention policies. Complete the applicable security, clinical and privacy review for the intended jurisdiction. This package does not claim regulatory certification, ABDM integration or diagnostic decision support.

Each tenant is one clinic with its own staff, rooms and clinician schedules. The platform registry is `platform.sqlite`, the first clinic uses `DATABASE_PATH`, and additional clinic databases live under `clinics/` beside it. The browser origin and server are shared across tenants. This deployment is designed for a single application process and host. Payments and refunds are staff-entered records for cash, card and UPI. Provider capture and settlement, insurance claims, clinical interoperability and multi-branch administration need separate implementation.

## Optional communication providers

For Meta, register the clinic's own WhatsApp Business phone number and configure the HTTPS webhook at `/webhooks/whatsapp`. Set the Graph version, phone number ID, access token, app secret and a distinct verification token. Use approved utility templates with a static body, no substitution parameters and no patient details. Set each template name and language in the production environment. Leave an event's template blank until it is approved. Reception can audit the outbox and handle failed delivery. Status `accepted` means Meta accepted the request. Ambiguous network failures need reconciliation before resending. The BOOK keyword sends a booking link. All other questions route to reception, while STOP records a contact opt-out.

For Twilio, point the clinic number's voice webhook to `/webhooks/voice` using POST. Set `TWILIO_AUTH_TOKEN` and `RECEPTION_TRANSFER_NUMBER` in international format. The recorded menu requests a transfer or callback. Pilot the forwarding number, caller identification and delivery status using the provider sandboxes before enabling clinic traffic. These adapters were checked with simulated provider requests. Live calls, WhatsApp approvals and physical printing still require the clinic's accounts and hardware.

Provider environment variables apply to the first clinic by default. For another clinic, put its provider settings in a private `tenant-channels.json` file keyed by clinic slug. Each value is an object using the same provider environment variable names. Set `TENANT_CHANNELS_FILE` to that file or launch with both Compose files.

```text
docker compose --env-file .env.production -f compose.yaml -f compose.channels.yaml up -d --build
```

Set provider webhooks to `/c/<slug>/webhooks/whatsapp` and `/c/<slug>/webhooks/voice`. Make the configuration readable by the container user and restrict access to the file. Use independent clinic provider credentials.

Provider references: [Meta WhatsApp webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview), [Meta message templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview), and [Twilio webhook validation](https://www.twilio.com/docs/usage/webhooks/webhooks-security).

## Verification and reference workflow

Run `npm ci`, `npm test` and `npm run test:coverage` before deployment. The Windows workspace used for development did not have Docker, so the Docker image and Compose deployment must be built and exercised on the target server before launch. Backend, encryption/restore, role-isolation and full-tour tests run locally; browser checks cover desktop and mobile.

The workflow follows appointment → arrival/identity → assessment → consultation/orders → result verification/clinician acknowledgement → dispensing → invoice/payments → checkout/follow-up. Service order can vary by clinic and patient; the software does not mandate investigations or medicine dispensing for every encounter.

References: [NIC eHospital modules](https://ehospital.gov.in/ehospitalsso/Login.jsp), [AHRQ ambulatory workflow examples](https://digital.ahrq.gov/health-it-tools-and-resources/evaluation-resources/workflow-assessment-health-it-toolkit/examples/finalize), [ONC SAFER Guides](https://www.healthit.gov/topic/safety/safer-guides), [OWASP ASVS](https://owasp.org/projects/ASVS) and [OWASP multi-tenant security](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html).
