# Google OAuth 2.0 Credentials Setup Guide

This guide walks you through creating a Google Cloud Project and configuring OAuth 2.0 credentials for use with **Helm**. These credentials enable:
- **User Authentication** (Google SSO via NextAuth)
- **Google Workspace Integration** (Drive, Docs, Sheets)
- **Google Analytics Integration** (campaign metrics)

---

## Prerequisites

- A Google account (personal or Google Workspace admin)
- Access to [Google Cloud Console](https://console.cloud.google.com/)
- For production: a custom domain (e.g., helm.blueorange.dev)

---

## Step 1: Create a New Google Cloud Project

1. Go to **[Google Cloud Console](https://console.cloud.google.com/)**
2. Click the **Project Selector** dropdown (top-left, next to "Google Cloud")
3. Click **NEW PROJECT**
4. Enter Project Name: `Helm` (or your preferred name)
5. Click **CREATE**
6. Wait for the project to be created (~1 minute)
7. The new project will be automatically selected

**Screenshot reference**: The project selector is in the top-left corner.

---

## Step 2: Enable Required APIs

In the left sidebar, go to **APIs & Services → Enabled APIs & Services**

### Enable these 4 APIs:

For **each API below**, follow these steps:
1. Click **+ ENABLE APIS AND SERVICES** (top-right)
2. In the **search box**, enter the API name exactly
3. Click on the result from the dropdown
4. Click the blue **ENABLE** button
5. Wait for confirmation (~5-10 seconds)
6. You'll see "API enabled" message at the top

#### 2a. Google Drive API
- Search for: `Google Drive API`
- Official name in results: "Google Drive API"

#### 2b. Google Docs API
- Search for: `Google Docs API`
- Official name in results: "Google Docs API"

#### 2c. Google Sheets API
- Search for: `Google Sheets API`
- Official name in results: "Google Sheets API"

#### 2d. Google Analytics Data API
- Search for: `Google Analytics Data API`
- **Note**: If this API doesn't appear as a separate enableable API in your project:
  - It may already be enabled by default
  - Helm will request the `analytics.readonly` scope during OAuth, and Google will handle access via the Data API endpoint (`analyticsdata.googleapis.com`)
  
If you find it, enable it. If not, that's okay — move on to Step 3. The scope will still work during OAuth authorization.

**Screenshot reference**: After enabling Drive, Docs, and Sheets, go to **APIs & Services → Enabled APIs & Services** and you should see those 3+ listed there.

---

## Step 3: Create OAuth 2.0 Credentials

### 3a. Set Up OAuth Consent Screen

1. In the left sidebar, go to **APIs & Services → OAuth consent screen**
2. Select **External** (unless you're a Google Workspace admin)
3. Click **CREATE**

**Fill in the form:**
- **App name**: `Helm`
- **User support email**: Your email address
- **Developer contact**: Your email address
- Click **SAVE AND CONTINUE**

**Scopes:**
- Click **ADD OR REMOVE SCOPES**
- Search and add these scopes:
  - `.../auth/drive`
  - `.../auth/documents`
  - `.../auth/spreadsheets`
  - `.../auth/analytics.readonly`
  - `openid`
  - `email`
  - `profile`
- Click **UPDATE** and **SAVE AND CONTINUE**

**Test users** (for development):
- Add your email address as a test user
- Click **ADD USERS** → Enter your email → **SAVE AND CONTINUE**

### 3b. Create OAuth 2.0 Client ID

1. In the left sidebar, go to **APIs & Services → Credentials**
2. Click **+ CREATE CREDENTIALS** (top)
3. Select **OAuth client ID**
4. Choose **Web application**
5. Enter Name: `Helm` (or `Helm Dev` for development)

**Authorized JavaScript origins:**
- Click **ADD URI**
- For **local development**: `http://localhost:3000`
- For **staging**: `https://your-staging-domain.com`
- For **production**: `https://helm.blueorange.dev`

**Authorized redirect URIs:**
- Click **ADD URI** for each:
  - `http://localhost:3000/api/auth/callback/google` (local dev)
  - `https://your-staging-domain.com/api/auth/callback/google` (staging)
  - `https://helm.blueorange.dev/api/auth/callback/google` (production)

Click **CREATE**

---

## Step 4: Copy Your Credentials

After clicking **CREATE**, a popup will appear with your credentials. **Copy these immediately**:

### **Where to find them in the popup:**

```
Client ID:     [HIGHLIGHTED HERE - Copy this]
Client secret: [HIGHLIGHTED HERE - Copy this]
```

**You can always retrieve them later:**
1. Go to **APIs & Services → Credentials**
2. Under "OAuth 2.0 Client IDs", click your credential name
3. Scroll down to see **Client ID** and **Client Secret**

---

## Step 5: Update Your `.env` File

Open `/Users/deancirielli/Documents/code/helm/.env` and update these values:

```env
# Google OAuth (from Google Cloud Console)
GOOGLE_CLIENT_ID="YOUR_CLIENT_ID_HERE"
GOOGLE_CLIENT_SECRET="YOUR_CLIENT_SECRET_HERE"
```

**Example:**
```env
GOOGLE_CLIENT_ID="1234567890-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="GOCSPX-abcdefghijklmnopqrstuvwxyz"
```

---

## Step 6: Configure Email Domain Restriction (Optional)

By default, Helm restricts authentication to `@blueorange.digital` email addresses. To change this:

1. Open `src/lib/auth.ts`
2. Find this line:
   ```typescript
   const ALLOWED_DOMAIN = "@blueorange.digital";
   ```
3. Change it to your domain (e.g., `"@yourcompany.com"`)

---

## Step 7: Test Your Setup

1. Ensure PostgreSQL and Redis are running:
   ```bash
   docker compose up -d
   ```

2. Start the development server:
   ```bash
   pnpm dev
   ```

3. Open `http://localhost:3000`

4. Click **Sign in with Google**

5. Authorize the app to access:
   - Your Google account info (email, profile)
   - Google Drive files
   - Google Docs
   - Google Sheets
   - Google Analytics data

6. You should be redirected to the Helm dashboard

---

## Scopes Explained

| Scope | Purpose | Used By |
|-------|---------|---------|
| `openid` | Verify identity | NextAuth (authentication) |
| `email` | Access email address | NextAuth (authentication) |
| `profile` | Access profile info (name, picture) | NextAuth, user profile |
| `https://www.googleapis.com/auth/drive` | Read/write Google Drive files | Google Workspace Adapter, Drive Sync |
| `https://www.googleapis.com/auth/documents` | Create/edit Google Docs | Google Workspace Adapter |
| `https://www.googleapis.com/auth/spreadsheets` | Create/edit Google Sheets | Google Workspace Adapter |
| `https://www.googleapis.com/auth/analytics.readonly` | Read-only Google Analytics data | Google Analytics Adapter |

---

## Troubleshooting

### "Invalid Client ID"
- Verify you copied the Client ID correctly (no extra spaces)
- Confirm the Client ID matches your project in Google Cloud Console

### "Redirect URI mismatch"
- Ensure your `NEXT_PUBLIC_APP_URL` matches your authorized redirect URIs
- For local dev: use `http://localhost:3000` (not `https`)
- For production: use `https://` (must be HTTPS)

### "Authorization failed"
- Confirm your email is added as a test user (step 3a)
- Ensure your email ends with the `ALLOWED_DOMAIN` (default: `@blueorange.digital`)

### "403 Forbidden" when accessing Drive/Docs/Sheets
- The user hasn't granted permission to those scopes
- They may need to re-authorize or clear browser cookies

### "No Google OAuth token found"
- The user hasn't logged in yet
- Or their Google session has expired (need to sign in again)

---

## Production Checklist

Before deploying to production:

- [ ] Create a **separate** OAuth client for production
- [ ] Use your production domain (e.g., `helm.blueorange.dev`) as the origin
- [ ] Update redirect URIs to point to production domain
- [ ] Change `ALLOWED_DOMAIN` to your organization domain
- [ ] Enable **Change OAuth Consent Screen from "External" to "Internal"** (if using Google Workspace)
- [ ] Store credentials in a secure secret manager (AWS Secrets Manager, HashiCorp Vault, etc.)
- [ ] Test all three integrations:
  - Sign in with Google
  - Drive Sync (configure a Drive folder in a persona)
  - Create a Google Doc/Sheet via an agent workflow

---

## Reference: How Credentials Are Used in Helm

### Authentication (NextAuth)
- Location: `src/lib/auth.ts`
- Uses: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Purpose: Google SSO for user login

### Google Workspace Operations
- Location: `src/server/integrations/google/adapter.ts`
- Uses: OAuth access token from user session
- Purpose: Create/edit Docs, Sheets, upload to Drive

### Google Drive Auto-Sync
- Location: `src/server/services/drive-sync.ts`
- Uses: OAuth access token from user session
- Purpose: Automatically sync Drive folders to knowledge base

### Google Analytics
- Location: `src/server/integrations/google-analytics/adapter.ts`
- Uses: OAuth access token from user session
- Purpose: Retrieve campaign metrics (sessions, conversions, etc.)

---

## Additional Resources

- [Google Cloud Console](https://console.cloud.google.com/)
- [Google OAuth 2.0 Documentation](https://developers.google.com/identity/protocols/oauth2)
- [NextAuth Google Provider Docs](https://next-auth.js.org/providers/google)
- [Google Drive API Docs](https://developers.google.com/drive/api/guides/about-sdk)

