# DNS Lens — Swiss Resolver Transparency Tool

Compares DNS resolution between **Swisscom** (dns1.bluewin.ch) and **Quad9** (9.9.9.9), with detection of Swisscom's IP-level domain blocking.

## Features

- Resolves A records using both resolvers in parallel
- Follows CNAME chains transitively
- Detects Swisscom blocking IPs and labels the reason:
  - `195.186.4.210` — Federal Act on Gambling
  - `195.186.4.211` — Child Pornography
  - `195.186.4.212` — PWLAN Content Filter
  - `195.186.4.213` — Court Order
  - `195.186.4.214` — Internet Guard (Malware/Phishing)
- Returns `NXDOMAIN` with a human-readable label when domain doesn't exist

## Project Structure

```
dns-checker/
├── public/
│   └── index.html          # Static frontend
├── netlify/
│   └── functions/
│       └── resolve.js      # Netlify serverless function
├── netlify.toml            # Netlify config
└── package.json
```

## Deploy to Netlify

### Option A: Netlify CLI

```bash
npm install -g netlify-cli
netlify login
netlify deploy --prod
```

### Option B: GitHub + Netlify UI

1. Push this repo to GitHub
2. Go to [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git**
3. Select your repository
4. Build settings (auto-detected from `netlify.toml`):
   - **Publish directory**: `public`
   - **Functions directory**: `netlify/functions`
5. Click **Deploy site**

No environment variables or build steps needed — the function uses Node.js built-ins only (`dns`, `util`).

## Local Development

```bash
npm install -g netlify-cli
netlify dev
```

Then open `http://localhost:8888`.

## How It Works

- The frontend (`public/index.html`) is a single static HTML file
- On submit, it calls `GET /api/resolve?domain=example.com`
- `netlify.toml` redirects `/api/*` → `/.netlify/functions/:splat`
- The function `resolve.js` creates two `dns.Resolver` instances with custom nameservers and runs parallel resolution with CNAME following
- Results are returned as JSON and rendered in the browser
