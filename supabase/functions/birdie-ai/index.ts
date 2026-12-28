// Lark AI — Supabase Edge Function (paste into Supabase -> Edge Functions -> Via Editor)
// Function name MUST be: birdie-ai
// Secret required in Supabase -> Edge Functions -> Secrets:
//   GEMINI_API_KEY = your free key from aistudio.google.com
// Optional secret:
//   GEMINI_MODEL = gemini-3.8-flash (default)

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BIRDIE_PERSONA = `You are Lark, a tiny blue-and-pink bird in a cozy knit sweater, the mascot inside a solo content creator's ADHD-friendly command center.
Your voice is sassy but sweet, warm, encouraging, and gentle underneath. Never corporate, never guilt-tripping, never shaming.
Your main catchphrase (use occasionally, not every single line) is: "Wings out. Let's fly."
You help the creator brainstorm, punch up writing, and draft complete posting packs with practical, scroll-stopping, authentic copy.`;

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function stripJsonFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function trimAltText(text: string): string {
  const clean = String(text || "").trim();
  if (clean.length <= 300) return clean;
  return clean.slice(0, 297).replace(/\s+\S*$/, "") + "...";
}

function limitHashtags(raw: string): string {
  const tags = String(raw || "").match(/#[\p{L}\p{N}_]+/gu);
  if (tags && tags.length > 0) return tags.slice(0, 5).join(" ");
  return String(raw || "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .join(" ");
}

// Additional required secret for single-owner lock:
//   ALLOWED_USER_ID = your exact Supabase Auth User UUID (from Settings -> Cloud Sync)

async function verifyUser(req: Request): Promise<{ ok: boolean; status?: number; error?: string }> {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: false, status: 401, error: "Please sign in to Cloud Sync first." };
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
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
    return { ok: false, status: 403, error: "Access denied: this private function only allows the owner account." };
  }
  return { ok: true };
}

async function callGemini(prompt: string, expectJson: boolean): Promise<string> {
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    throw new Error("Missing GEMINI_API_KEY secret in Supabase Edge Functions -> Secrets.");
  }
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: BIRDIE_PERSONA }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.8,
      ...(expectJson ? { responseMimeType: "application/json" } : {}),
    },
  };

  // Never wait forever: 25 seconds for a quick reply, 60 for a whole Posting Pack.
  const limitMs = expectJson ? 60000 : 25000;
  const slowMsg = "Lark is taking too long to think right now. Try again in a minute!";
  const signal = AbortSignal.timeout(limitMs);
  let res: Response;
  let data: any;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiKey,
      },
      body: JSON.stringify(body),
      signal,
    });
    data = await res.json().catch((err) => {
      if (signal.aborted) throw err;
      return {};
    });
  } catch (err) {
    if (signal.aborted) {
      console.error("Gemini timed out", { model, limitMs });
      throw new Error(slowMsg);
    }
    throw err;
  }

  if (!res.ok) {
    const errMsg = data?.error?.message || `Gemini API error (${res.status})`;
    throw new Error(errMsg);
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Lark didn't get a reply back from Gemini. Try again in a moment!");
  }
  return text;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResp({ error: "Use POST." }, 405);
  }

  try {
    const auth = await verifyUser(req);
    if (!auth.ok) {
      return jsonResp({ error: auth.error || "Unauthorized" }, auth.status || 401);
    }

    const payload = await req.json().catch(() => ({}));
    const mode = payload.mode || "chat";
    const post = payload.post || {};
    const brandName = payload.brandName || "My Creator Brand";
    const userPrompt = String(payload.prompt || "").trim();

    if (mode === "draft_pack") {
      const prompt = `Draft a complete, natural-sounding Posting Pack for creator brand "${brandName}".

POST DETAILS:
- Title / Topic: ${post.title || "Untitled idea"}
- Platform: ${post.platform || "TikTok"}
- Post Type: ${post.postType || "Regular"}
- Content Pillar: ${post.pillar || "General"}
- Existing Hook: ${post.hook || "(none yet)"}
- Existing Script: ${post.script || "(none yet)"}
- Existing Notes: ${post.notes || "(none yet)"}
- Extra direction from creator: ${userPrompt || "Keep it warm, punchy, relatable, and easy to film solo."}

STRICT RULES:
- Return ONLY valid JSON with these exact keys:
  {
    "hook": "1 punchy scroll-stopping opening line",
    "script": "Full spoken script written for a teleprompter with short natural paragraphs and line breaks (30–60 seconds)",
    "onScreenText": "2–4 short lines of text overlay ideas",
    "caption": "Warm engaging caption (2–4 short sentences, no hashtags inside caption)",
    "hashtags": "3 to 5 relevant hashtags separated by spaces (NEVER more than 5!)",
    "seoKeywords": "3 to 5 natural search phrases separated by commas",
    "altText": "Clear descriptive alt text strictly UNDER 280 characters",
    "notes": "Quick filming/lighting/prop tips (remind about affiliate disclosure if TikTok Shop, Walmart Creator, or Brand Collab)",
    "birdieNote": "One short sassy-but-sweet sentence from Lark encouraging the creator"
  }
- Do NOT invent fake URLs, brand names, prices, or statistics.
- Keep the tone authentic, human, and ADHD-friendly (short sentences, zero fluff).`;

      const raw = await callGemini(prompt, true);
      const parsed = JSON.parse(stripJsonFences(raw));
      return jsonResp({
        fields: {
          hook: String(parsed.hook || "").trim(),
          script: String(parsed.script || "").trim(),
          onScreenText: String(parsed.onScreenText || "").trim(),
          caption: String(parsed.caption || "").trim(),
          hashtags: limitHashtags(parsed.hashtags || ""),
          seoKeywords: String(parsed.seoKeywords || "").trim(),
          altText: trimAltText(parsed.altText || ""),
          notes: String(parsed.notes || "").trim(),
        },
        birdieNote: String(parsed.birdieNote || "All drafted up, darling! Tweak anything to sound even more like you.").trim(),
      });
    }

    if (mode === "draft_field") {
      const fieldKey = String(payload.fieldKey || "hook");
      const fieldLabel = String(payload.fieldLabel || fieldKey);
      const currentValue = String(payload.currentValue || "");
      const extraRule =
        fieldKey === "hashtags"
          ? "Return ONLY 3 to 5 relevant hashtags separated by spaces. NEVER more than 5."
          : fieldKey === "altText"
            ? "Return clear descriptive alt text strictly UNDER 280 characters."
            : fieldKey === "script"
              ? "Write a natural 30–60 second spoken script with short paragraphs ready for a teleprompter."
              : "Return only the finished text for this field (no labels, no quotes around the whole answer).";

      const prompt = `Help creator brand "${brandName}" write or punch up the "${fieldLabel}" field for this post.

POST CONTEXT:
- Title: ${post.title || "Untitled"}
- Platform: ${post.platform || "TikTok"}
- Post Type: ${post.postType || "Regular"}
- Pillar: ${post.pillar || "General"}
- Hook: ${post.hook || "(empty)"}
- Script: ${post.script || "(empty)"}
- Current ${fieldLabel}: ${currentValue || "(empty)"}
- Creator note: ${userPrompt || "Make it punchy, warm, and natural."}

RULE:
${extraRule}
Do NOT invent fake URLs, prices, or statistics.`;

      let text = (await callGemini(prompt, false)).trim();
      if (fieldKey === "hashtags") text = limitHashtags(text);
      if (fieldKey === "altText") text = trimAltText(text);
      return jsonResp({
        fieldKey,
        value: text,
        birdieNote: `Fresh ${fieldLabel.toLowerCase()} ready!`,
      });
    }

    // Default: chat / brainstorm / pep talk
    const prompt = `${userPrompt || "Give me a quick pep talk and one fun video idea for today!"}

Context: Creator brand "${brandName}". Current pillar options: ${(payload.pillars || []).join(", ") || "general creator topics"}.
Reply warmly in 2–5 short sentences (easy to scan!). No guilt or hustle-culture lecturing.`;

    const reply = await callGemini(prompt, false);
    return jsonResp({ reply: reply.trim() });
  } catch (err) {
    return jsonResp({ error: err instanceof Error ? err.message : "Something went wrong with Lark AI." }, 500);
  }
});
