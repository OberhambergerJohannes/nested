# Nested online: free hosting with Google sign-in

This folder puts Nested on the internet at an address like **`https://nested.your-name.workers.dev`**:

- **Sign in with Google.** Your valleys, diaries and birder are saved to your account, so you can play on any
  computer, tablet or phone and carry on where you left off.
- **Co-op over the internet.** Friends open the same address, sign in, and join your valley. No port forwarding
  or VPN needed. Each friend's bag, rank and friendships in your valley follow their Google account.
- **Private.** Only the Google accounts you list can sign in.
- **Free.** It runs on Cloudflare's free Workers plan, which needs no credit card. If a daily free limit were
  ever reached, the server would just refuse requests until midnight UTC. There is nothing that could be charged.
  Google sign-in is free too.

The game is the same code as the offline version: opened as a file or through `server.py`, nothing changes.

## What the free plan covers

| Free limit (per day) | What Nested uses |
|---|---|
| Static files: unlimited | Loading the game (one 1 MB file, compressed) never counts. |
| 100,000 requests | Signing in and loading takes ~5. Playing saves about once a minute (1 request). Co-op: Cloudflare counts 20 messages as one request, so two players use ~3,600 an hour and six players ~9,000. |
| 13,000 GB-seconds of Durable Object time | The co-op relay is a single object and sleeps while nobody sends anything, so it can't use more than its 24 hours a day. The free allowance covers ~29. |
| 5 GB of storage | A valley takes 10–100 KB (compressed). |

Usage is shown in the Cloudflare dashboard under **Workers & Pages → nested → Metrics**.

## You need

- A **Cloudflare account**: free, sign up at <https://dash.cloudflare.com/sign-up>.
- Your **Google account**: to create the sign-in keys in Google Cloud Console (no billing needed).
- **Node.js 20 or newer** on your computer: <https://nodejs.org>. It runs Cloudflare's `wrangler` tool.

## 1. Put the game online (5 minutes)

```bash
cd cloud
npm install
npx wrangler login     # opens your browser: allow access to your Cloudflare account
npm run deploy
```

The first time, Cloudflare asks you to pick a `workers.dev` subdomain (also possible in the dashboard under
**Workers & Pages**). The deploy prints your address, e.g. `https://nested.your-name.workers.dev`. Open it: you'll see the title
screen saying sign-in isn't set up yet. That's the next step.

## 2. Create the Google sign-in keys (5 minutes, free)

1. Open <https://console.cloud.google.com/projectcreate>, name the project `Nested` and click **Create**.
2. Open <https://console.cloud.google.com/auth/overview> (Google Auth Platform) and click **Get started**:
   app name `Nested`, your email as support email, audience **External**, your email as contact. Agree and **Create**.
3. Go to **Audience** and click **Publish app**. Nested only asks Google for your name and email address, which
   needs no review by Google. Alternatively, leave it in *Testing* and add yourself and your friends under **Test users**.
4. Go to **Clients → Create client**, choose **Web application**, name it `Nested`, and under
   **Authorized redirect URIs** add your address followed by `/auth/callback`:
   ```
   https://nested.your-name.workers.dev/auth/callback
   ```
   Click **Create** and keep the **Client ID** and **Client secret** that are shown.

## 3. Give the server its keys

```bash
npm run setup
```

It asks for the client ID, the client secret and **who may sign in** (your Gmail address, plus friends:
`you@gmail.com, friend@gmail.com`), creates a random `SESSION_SECRET`, and stores all four as encrypted secrets
in your Cloudflare account. Nothing is written to disk, and the secrets never go into git.

You can also set them one by one:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ALLOWED_EMAILS      # you@gmail.com, friend@gmail.com  ("@example.com" = a whole domain, "*" = anyone)
openssl rand -base64 32 | npx wrangler secret put SESSION_SECRET
```

## 4. Play

Open your address and click **Sign in with Google**. Bookmark it, or add it to your phone's home screen.
You stay signed in as long as you play at least once a month.

**Bring your valleys along:** in the offline game, choose *Play Solo* and click **Export** next to a valley.
That downloads a file. Online, click **Import file** in an empty slot. Export also works online, as a backup.

**Co-op:** add your friends' Google addresses to the guest list (`npm run setup` again, and press Enter to keep
the other answers). They open the same address and sign in. You choose *Host Co-op*, and they choose
*Join Co-op* and pick your valley (or type your room code). Up to 6 players. As before, the host's browser runs the
valley: it is open while the host is playing.

## Updating

After changing the game, run `npm run deploy` in this folder again. Saves and sign-ins are not affected.

Optional, deploys on every push to GitHub: in the Cloudflare dashboard open **Workers & Pages → nested → Settings → Build**,
connect your GitHub repository and set the **root directory** to `cloud`. The secrets you set stay in place.

You can also use your own domain if it is on Cloudflare: **Settings → Domains & Routes → Add**. Then add
`https://your.domain/auth/callback` as a redirect URI in Google Cloud Console.

## Trying it on your computer

```bash
cp .dev.vars.example .dev.vars
npm run dev
```

Open <http://localhost:8787/auth/dev?email=you@example.com> to sign in without Google (this test sign-in only works
on localhost, and only with `DEV_LOGIN=1` in `.dev.vars`, which is never uploaded). Saves go into `.wrangler/`.

## How it works

```
browser (the game, unchanged)                     Cloudflare (free plan)
 ├─ the page, js ─────────────────────────────────> static files (public/, built by build.mjs)
 ├─ Sign in with Google ── /auth/login ───────────> Worker ── Google OpenID Connect (code flow + PKCE)
 │                                                    └─ signed cookie: who you are, for 30 days
 ├─ saves, diary, birder ── /api/... ─────────────> Worker ──> UserData: one Durable Object per account (SQLite)
 └─ co-op ── WebSocket /ws ───────────────────────> Worker ──> CoopHub: one Durable Object relaying all rooms
```

- **`src/worker.js`**: the whole server, about 450 lines with no dependencies.
- **Saves** are compressed in the browser and stored as they are. Every upload names the revision it builds on.
  If the same valley was saved from another device in the meantime, the game asks which one to keep instead of
  silently overwriting either. Until an upload has succeeded, the game also keeps a copy in the browser, so
  closing the tab or losing the connection never loses progress.
- **Co-op** works exactly as on a home network: the host's browser runs the world and the relay forwards
  messages, using the same protocol as `server.py`. The relay also tells the host which account each guest is
  signed in with. It uses Cloudflare's WebSocket *hibernation*, so idle connections cost nothing.
- **`js/net/cloud.js`** (in the game): sign-in, cloud saves and the conflict question. It is switched on by
  `build.mjs` and stays off in the offline game.

## Troubleshooting

| Problem | Fix |
|---|---|
| Google: *Error 400: redirect_uri_mismatch* | The redirect URI in Google Cloud Console (step 2.4) must be exactly your address + `/auth/callback`, with `https://`. |
| Google: *Access blocked … has not completed the Google verification process* | The app is in *Testing* and your account isn't a test user: publish it (step 2.3) or add the account under **Test users**. |
| Google asks for an *authorized domain* | On the **Branding** page, add your `your-name.workers.dev` under *Authorized domains*. |
| *This valley is private* | That Google account isn't in `ALLOWED_EMAILS`. Add it with `npm run setup`. |
| *No guest list yet* | `ALLOWED_EMAILS` isn't set yet. Run `npm run setup`. |
| Title screen: *Sign-in isn't set up* | One of the secrets is missing. Run `npm run setup`. |
| Something else | Watch the server's log live with `npx wrangler tail` while you try again. |
