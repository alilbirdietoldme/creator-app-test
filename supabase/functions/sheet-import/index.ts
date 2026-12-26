// Private Google Sheet Import — Supabase Edge Function
// Function name MUST be: sheet-import
//
// Required secrets in Supabase -> Edge Functions -> Secrets (NEVER put in GitHub):
//   ALLOWED_USER_ID             = Your exact Supabase Auth User UUID (shown in Settings -> Cloud Sync)
//   GOOGLE_SHEET_ID             = The ID from your private Content Calendar Sheet URL
//   GOOGLE_SERVICE_ACCOUNT_JSON = Full JSON contents of your read-only Google Service Account key
//
// Optional secret:
//   GOOGLE_SHEET_RANGE          = Default: Posts!A1:T
//
// Security:
// - Fails closed if ALLOWED_USER_ID, SUPABASE_URL, GOOGLE_SHEET_ID, or GOOGLE_SERVICE_ACCOUNT_JSON is missing.
// - Verifies the caller's Supabase JWT AND checks exact user.id === ALLOWED_USER_ID (403 for any other user).
// - Uses Google OAuth scope `spreadsheets.readonly` only (cannot write or modify the Sheet).
// - Also disable new sign-ups in Supabase Auth -> Providers -> Email so no one else can register.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const READONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function base64UrlEncode(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = String(pem || "")
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function verifyOwner(req: Request): Promise<{ ok: boolean; status?: number; error?: string }> {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: false, status: 401, error: "Please sign in to Cloud Sync first." };
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").trim();
  const allowedUserId = (Deno.env.get("ALLOWED_USER_ID") || "").trim();
  const apiKey = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";

  if (!supabaseUrl || !allowedUserId) {
    return {
      ok: false,
      status: 500,
      error: "Server lock not finished yet: add ALLOWED_USER_ID in Supabase Edge Functions -> Secrets.",
    };
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authHeader,
      apikey: apiKey,
    },
  });

  if (!res.ok) {
    return { ok: false, status: 401, error: "Your login session expired. Sign in again in Settings." };
  }

  const user = await res.json().catch(() => null);
  if (!user || !user.id || String(user.id).trim() !== allowedUserId) {
    return { ok: false, status: 403, error: "Access denied: this private Sheet bridge only allows the owner account." };
  }

  return { ok: true };
}

async function getGoogleReadonlyAccessToken(serviceAccountJson: string): Promise<string> {
  let creds: { client_email?: string; private_key?: string; token_uri?: string };
  try {
    creds = JSON.parse(serviceAccountJson);
  } catch (_err) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }

  const clientEmail = String(creds.client_email || "").trim();
  const privateKeyPem = String(creds.private_key || "").trim();
  const tokenUri = String(creds.token_uri || GOOGLE_TOKEN_URL).trim();

  if (!clientEmail || !privateKeyPem) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: READONLY_SCOPE,
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 300,
    }),
  );

  const signingInput = `${header}.${claimSet}`;
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuf))}`;

  const tokenRes = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || `Google auth failed (${tokenRes.status}).`);
  }
  return String(tokenData.access_token);
}

async function fetchSheetValues(sheetId: string, range: string, accessToken: string): Promise<string[][]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg = data?.error?.message || `Google Sheets API error (${res.status})`;
    if (res.status === 403 || res.status === 404) {
      throw new Error(`Could not read the Sheet (${res.status}). Make sure the Sheet is shared as Viewer with your service account email. Details: ${apiMsg}`);
    }
    throw new Error(apiMsg);
  }

  return Array.isArray(data.values) ? data.values : [];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResp({ error: "Use POST." }, 405);
  }

  try {
    const auth = await verifyOwner(req);
    if (!auth.ok) {
      return jsonResp({ error: auth.error || "Unauthorized" }, auth.status || 401);
    }

    const sheetId = (Deno.env.get("GOOGLE_SHEET_ID") || "").trim();
    const serviceAccountJson = (Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON") || "").trim();
    const range = (Deno.env.get("GOOGLE_SHEET_RANGE") || "Posts!A1:T").trim();

    if (!sheetId || !serviceAccountJson) {
      return jsonResp(
        {
          error: "Missing GOOGLE_SHEET_ID or GOOGLE_SERVICE_ACCOUNT_JSON secret in Supabase Edge Functions -> Secrets.",
        },
        500,
      );
    }

    const accessToken = await getGoogleReadonlyAccessToken(serviceAccountJson);
    const values = await fetchSheetValues(sheetId, range, accessToken);

    const headers = values.length > 0 ? values[0].map((v) => String(v || "").trim()) : [];
    const rows = values.slice(1).map((row, idx) => ({
      rowNumber: idx + 2,
      cells: Array.isArray(row) ? row.map((cell) => (cell == null ? "" : String(cell))) : [],
    }));

    return jsonResp({
      range,
      fetchedAt: new Date().toISOString(),
      headers,
      rows,
    });
  } catch (err) {
    return jsonResp(
      { error: err instanceof Error ? err.message : "Could not read your Content Calendar Sheet." },
      500,
    );
  }
});
