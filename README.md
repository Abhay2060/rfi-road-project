# Road RFI · Assignment 4

A local MERN application for road inspection requests and approval-driven progress. [PROGRESS.md](./PROGRESS.md) records the module checkpoints and what was verified.

## Run locally on Windows

Use Node.js 22.12+ and a running local MongoDB Community Server listening at `127.0.0.1:27017`. Run the following from the project root in PowerShell.

**Terminal 1 — Express API**

```powershell
cd backend
if (-not (Test-Path .env)) {
  $secret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
  (Get-Content .env.example) -replace 'replace-with-a-long-random-secret', $secret | Set-Content .env -Encoding ascii
}
# Edit .env and choose a demo password before continuing.
npm.cmd ci
npm.cmd run seed
npm.cmd run dev
```

**Terminal 2 — React UI** (start again from the project root)

```powershell
cd frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev
```

Open [http://localhost:5173](http://localhost:5173). The API listens on [http://localhost:3000/api](http://localhost:3000/api). If MongoDB is installed as a Windows service, use the Services app to start it when needed. The seed creates PKG1 and the four accounts below while preserving existing records.

If MongoDB was installed without a service, run the following in a third PowerShell terminal from the project root. Keep the terminal open while using the app.

```powershell
$mongo = Get-ChildItem "$env:ProgramFiles\MongoDB\Server\*\bin\mongod.exe" | Select-Object -First 1
New-Item -ItemType Directory -Path .mongo-data -Force | Out-Null
& $mongo.FullName --bind_ip 127.0.0.1 --port 27017 --dbpath .mongo-data
```

| Role | Demo login |
| --- | --- |
| Admin | `admin@rfi.local` |
| Contractor | `contractor@rfi.local` |
| Engineer | `engineer@rfi.local` |
| Project manager | `manager@rfi.local` |

Set `SEED_PASSWORD` in your local `backend/.env` before running the seed. All newly seeded accounts use that password. Existing accounts keep their saved passwords.

## Create accounts through the app

Signup can create the first admin on an empty database. On the sign-in screen, click **Create an account**, enter your name, email and password, pick a role, and enter that role's invite code. The password you enter is the account's login password. The invite code authorizes signup and stays only in the backend environment and with the person invited.

| Role | Backend environment variable |
| --- | --- |
| Admin | `SIGNUP_ADMIN_CODE` |
| Contractor | `SIGNUP_CONTRACTOR_CODE` |
| Engineer | `SIGNUP_ENGINEER_CODE` |
| Project manager | `SIGNUP_MANAGER_CODE` |

Set only the roles you want to open for signup. Generate each code separately with `node -p "require('node:crypto').randomBytes(24).toString('hex')"`. For local signup, configure the values in `backend/.env`. On Vercel, configure them in the **backend project's Production environment** and redeploy. Removing or rotating a code prevents further use of that code after the backend restarts or redeploys. Existing accounts still work, and administrators can still create users under **Users**.

Sign-in and signup set an HttpOnly session cookie. It is valid for eight hours, and **Sign out** clears it from the browser.

## Demonstrate the workflow

1. As the admin, open **Packages & layers** to check PKG1 and the default construction order.
2. As the contractor, raise and submit an Embankment RFI for `0+000` to `1+000`. Try submitting a Subgrade RFI on the same stretch before the Embankment is approved to see the missing prerequisite.
3. As the engineer, schedule and record the Embankment inspection, then approve it. Submit the existing Subgrade draft as the contractor. As the engineer, partly approve `0+000` to `0+400` and explain the remaining rework.
4. As the project manager, enter a 500 m Subgrade target for the decision month. Subgrade shows 400 m actual, −100 m variance, 2% cumulative completion and 80% plan achievement. In the chainage view, GSB becomes eligible up to `0+400` and the remaining stretch shows its missing Subgrade approval.
5. As the contractor, open the partly approved Subgrade RFI and create a revision for `0+400` to `1+000`. The original approval stays in the history. Once the revision is approved, the dashboard counts 1,000 m of Subgrade in total.

The progress table uses the selected month in Asia/Kolkata. The status counts and chainage view show current site conditions. Package codes and layer order are locked after the first RFI so existing numbers and prerequisite rules stay consistent. An unsubmitted original draft receives a new number if its package or layer changes.

## Deploy the frontend and API

The React frontend can run as a static Vercel site. Host the Express API as a single Node.js web service, such as Render. The overlap check uses a lock inside the API process, so keep one running API instance. Both the API and seed command need access to the same hosted MongoDB database.

1. In Vercel, use **Root Directory** `frontend`, **Framework Preset** Vite, **Build Command** `npm run build`, and **Output Directory** `dist`. The included rewrite keeps direct links such as `/dashboard` working.
2. Create the Node web service with root directory `backend`, build command `npm ci`, and start command `npm start`. Set `HOST=0.0.0.0`, `MONGO_URI` to the hosted database URI with its database name, `JWT_SECRET` to a fresh random secret, and `CLIENT_URL` to the exact Vercel site origin, such as `https://your-rfi.vercel.app`. Use the port supplied by your Node host. For Atlas, allow the Node host's outbound IP addresses in the database project's IP access list.
3. Set `VITE_API_URL=/api` in the frontend project so authentication uses the frontend's origin. The `frontend/vercel.json` rewrite forwards those requests to `https://rfibackend.vercel.app/api`. If you use a different backend host, change the rewrite destination to that backend's HTTPS URL. Deploy the frontend after saving the build-time setting. Keep the MongoDB URI, JWT secret and invite codes in the backend environment.
4. Create the first account through signup using the role invite code configured in the backend. You can also seed demo accounts by running `npm run seed` from a shell with access to the hosted database and its `MONGO_URI` and `SEED_PASSWORD` in the shell environment.
5. Open the API URL with `/health` appended and check for `{"status":"ok"}`. Then open the frontend URL and sign in with a seeded account. The database from a previous local demo stays on that machine.

If Vercel shows `FUNCTION_INVOCATION_FAILED`, open the project's **Logs**, reload the failing URL, and check the first error on the new HTTP 500 entry. With Vercel serving the static frontend, look in the Node host's logs for API startup and MongoDB errors.

For a Vercel-hosted backend demo, use a separate Vercel project with root directory `backend` and the Express framework. Set `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL` in that project's Production environment and redeploy. The Vercel entry is the default Express export in `backend/src/app.js`. Open `/api/health` to verify initialization or check Runtime Logs for the cause of a 503. Vercel can run multiple function instances, so keep the API on a single Node process for the assignment's concurrent-overlap guarantee.

For `CLIENT_URL`, copy the frontend's Production domain from **Settings → Domains** and open the app from that domain. Vercel generates a different deployment-specific URL on each build. Using the Production domain keeps the allowed origin stable across deploys.

## Verify

`npm test` in `backend` runs unit tests and Supertest API scenarios. It creates and drops a uniquely named database on local MongoDB. `npm run test:unit` runs the pure interval, locking and reporting checks. `npm run build` in `frontend` verifies the production bundle.

