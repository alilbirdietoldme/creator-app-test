/* ==========================================================================
   Lark — Mascot SVG & Contextual Prewritten Helper
   IMPORTANT: Lark is NOT connected to AI yet and does not pretend to be.
   All messages below are prewritten and chosen based on what's happening
   in the app.

   HOW TO CONNECT A REAL AI AGENT LATER:
   Call `Birdie.Brain.setAdapter(async (event, context) => { ... })` from a
   future module. Your adapter receives the event name (e.g. 'focus_start')
   and a small plain-object `context` (task title, pillar, alert counts, etc.)
   and returns a string. Nothing else in the UI needs to change.
   ========================================================================== */

(function (window) {
  'use strict';

  /**
   * Generates an original, warm, slightly sassy little robin-style songbird SVG.
   * Pulls live colors from the app's CSS custom properties (zero green!).
   */
  function getBirdieSVG(mood) {
    const eyebrow =
      mood === 'sassy'
        ? '<path d="M51 39 Q56 35 61 38" fill="none" stroke="var(--color-brown-dark)" stroke-width="2.4" stroke-linecap="round"/>'
        : mood === 'focus'
          ? '<path d="M49 39 L59 41" fill="none" stroke="var(--color-brown-dark)" stroke-width="2.4" stroke-linecap="round"/>'
          : '';

    const leftEye =
      mood === 'proud'
        ? '<path d="M50 47 Q54 42 58 47" fill="none" stroke="var(--color-brown-dark)" stroke-width="2.6" stroke-linecap="round"/>'
        : mood === 'gentle'
          ? '<path d="M50 46 Q54 49 58 46" fill="none" stroke="var(--color-brown-dark)" stroke-width="2.6" stroke-linecap="round"/>'
          : '<ellipse cx="54" cy="46" rx="4.2" ry="4.8" fill="var(--color-brown-dark)"/><circle cx="55.5" cy="44.3" r="1.5" fill="#FFFBF4"/>';

    const scarfSpark =
      mood === 'focus'
        ? '<circle cx="87" cy="29" r="5" fill="none" stroke="var(--color-red)" stroke-width="2.2"/><path d="M87 26 v3 l2 1.5" fill="none" stroke="var(--color-red)" stroke-width="2" stroke-linecap="round"/>'
        : '<path d="M87 25 L89 29 L93 31 L89 33 L87 37 L85 33 L81 31 L85 29 Z" fill="var(--color-red)"/>';

    return `
      <svg viewBox="0 0 110 110" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Lark the little mascot bird">
        <circle cx="55" cy="56" r="46" fill="var(--color-blue-soft)" stroke="var(--color-tan-deep)" stroke-width="2.5" stroke-dasharray="5 4"/>
        <ellipse cx="54" cy="91" rx="22" ry="5" fill="rgba(74,47,34,0.14)"/>
        <!-- Feet -->
        <path d="M47 78 L45 89 M45 89 L39 90 M45 89 L49 91" fill="none" stroke="var(--color-brown)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M61 78 L63 89 M63 89 L59 91 M63 89 L69 90" fill="none" stroke="var(--color-brown)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Perky tail feathers -->
        <path d="M29 66 L13 55 L17 69 L12 75 L34 74 Z" fill="var(--color-blue-deep)" stroke="var(--color-brown-dark)" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Plump body -->
        <path d="M28 60 C27 38, 43 26, 60 27 C74 28, 82 39, 80 57 C79 74, 66 84, 50 83 C37 82, 29 73, 28 60 Z"
              fill="var(--color-blue)" stroke="var(--color-brown-dark)" stroke-width="2.6"/>
        <!-- Warm cream belly -->
        <path d="M42 79 C41 64, 50 53, 66 53 C73 53, 77 55, 79 59 C77 74, 65 83, 50 82 C46 82, 44 81, 42 79 Z"
              fill="var(--color-cream-card)" stroke="var(--color-tan-deep)" stroke-width="1.6"/>
        <!-- Crest feather -->
        <path d="M51 28 C46 19, 54 14, 59 22 C61 16, 68 18, 65 28"
              fill="var(--color-blue-deep)" stroke="var(--color-brown-dark)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Folded wing -->
        <path d="M35 55 C44 50, 56 53, 59 63 C52 72, 37 72, 31 64 C30 60, 32 57, 35 55 Z"
              fill="var(--color-blue-deep)" stroke="var(--color-brown-dark)" stroke-width="2.3"/>
        <path d="M37 61 Q46 58 53 63" fill="none" stroke="var(--color-cream-card)" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>
        <!-- Cherry-red vintage neckerchief scarf -->
        <path d="M41 53 Q59 62 77 52 Q79 56 75 59 Q58 67 42 59 Z"
              fill="var(--color-red)" stroke="var(--color-brown-dark)" stroke-width="2"/>
        <path d="M67 56 L77 67 L71 70 L64 60 Z"
              fill="var(--color-red)" stroke="var(--color-brown-dark)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="67" cy="56" r="3" fill="var(--color-red-deep)"/>
        <!-- Rosy cheek -->
        <ellipse cx="63" cy="50.5" rx="4.2" ry="2.6" fill="var(--color-red)" opacity="0.38"/>
        <!-- Sassy upturned beak -->
        <path d="M77 41 L93 45 L78 51 Z" fill="#D99B4E" stroke="var(--color-brown-dark)" stroke-width="2.2" stroke-linejoin="round"/>
        ${leftEye}
        ${eyebrow}
        ${scarfSpark}
      </svg>
    `;
  }

  /**
   * Prewritten message library keyed by app event.
   * Voice: sassy but sweet, gentle underneath, NEVER guilt-tripping.
   */
  const PREWRITTEN_LINES = {
    today_ready: [
      "Wings out. Let's fly. Just pick one tiny perch and we'll go from there.",
      "Deep breath, buttercup. Only three things matter today—everything else can wait its turn.",
      "Coffee warm, extra tabs closed? Pick one post and let's make it sparkle. Wings out. Let's fly."
    ],
    today_all_done: [
      "Look at you clearing your whole nest! Close the laptop and enjoy a victory snack.",
      "Top three: handled. You are officially off the hook—no bonus guilt tasks allowed."
    ],
    today_collab_alert: [
      "Tiny head-pat and a reminder: you've got a collab due soon! Peek at Brand Collabs when you're ready.",
      "Sweetheart, one of your brand collabs is flapping for attention. Let's knock out the easiest step first."
    ],
    idea_saved: [
      "Tucked safe in the nest! Now shoo back to what you were doing—your brain gets a star.",
      "Caught that thought before it flew off! Safe and waiting for later."
    ],
    post_created: [
      "Ooh, fresh feather on the calendar! Make it punchy, darling.",
      "Saved to your calendar. Future-you is already sending flowers."
    ],
    post_rescheduled: [
      "Moved smoothly! Plans are allowed to bend—we're creators, not concrete.",
      "Rescheduled with zero drama. Look at that tidy nest."
    ],
    copied_field: [
      "Copied! Go paste it like you own the place.",
      "Snatched to clipboard. Ready to roll."
    ],
    copied_all: [
      "Whole Posting Pack copied! Wings out. Let's fly.",
      "Everything bundled up in your clipboard. Go hit post!"
    ],
    task_checked: [
      "Checked off! One feather lighter.",
      "Tiny win logged—and tiny wins build the whole nest."
    ],
    sample_cleared: [
      "All sample clutter swept right out. A brand-new clean nest!"
    ],
    // Phase 3: Focus Mode
    focus_ready: [
      "Just this one perch. Ignore the rest of the tree until the timer chimes. Wings out. Let's fly.",
      "You don't have to finish the whole movie—just press Start and touch step one.",
      "No multitasking medals today, gorgeous. One task, one timer, gentle pace."
    ],
    focus_start: [
      "Timer rolling! Put your phone face-down and give yourself these cozy minutes.",
      "Wings out. Let's fly. If a random idea pops up, park it—don't chase it!"
    ],
    focus_pause: [
      "Taking a breather is smart, not lazy. Water check, shoulder drop, jump back when ready.",
      "Paused gently. Your progress isn't going anywhere."
    ],
    focus_done: [
      "Ding! You stayed perched through the whole timer. Stretch those shoulders—you earned it!",
      "Timer complete! Even ten messy minutes counts as real momentum."
    ],
    focus_step_done: [
      "Another tiny step down! Your future self is grinning.",
      "Boop! Step checked off."
    ],
    // Phase 3: Weekly Rhythm
    rhythm_balanced: [
      "Look at that pretty little pillar rotation! Steady wings, zero burnout.",
      "Your week has breathing room AND variety. That's chef's kiss."
    ],
    rhythm_gaps: [
      "A few open nests this week—and open spots are opportunities, not failures! Pick any pillared slot to fill one.",
      "No pressure to pack every square. Fill just the next open day that sounds fun."
    ],
    rhythm_behind: [
      "A couple posts drifted past their date? Happens to literally every creator alive. Tap Gentle Reshuffle and we'll glide them forward—zero guilt.",
      "Behind is just a calendar needing a quick fluff. Let's reshuffle those dates gently!"
    ],
    rhythm_reshuffled: [
      "All tidied up! No broken-streak nonsense here—just a clean fresh runway. Wings out. Let's fly.",
      "Reshuffled smooth as butter. Look how calm the week looks again!"
    ],
    // Phase 3: Business Tools
    collab_moved_done: [
      "Collab marked Done! Invoice, exhale, and do a tiny chair dance.",
      "That's a wrap on another brand deal! Proud of you, sunshine."
    ],
    collab_vetting: [
      "Smart cookie—vetting the details before saying yes protects your time and rate."
    ],
    results_missing: [
      "No fake numbers allowed in this nest! Leave blanks empty until you've got real stats to type in."
    ]
  };

  function pick(pool) {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /**
   * Resolves a contextual mood + message automatically based on live app state.
   */
  function getContextualTodayMessage(state) {
    const todayISO = window.Storage.toISODate(new Date());
    const tasks = (state.todayTasks || []).slice(0, 3);
    if (tasks.length > 0 && tasks.every((t) => t.done)) {
      return { mood: 'proud', text: pick(PREWRITTEN_LINES.today_all_done), event: 'today_all_done' };
    }
    if (window.BusinessTools) {
      const urgent = window.BusinessTools.getActiveCollabAlerts(state).filter((a) => a.alert.days <= 3);
      if (urgent.length > 0) {
        const first = urgent[0];
        return {
          mood: 'sassy',
          text: `${pick(PREWRITTEN_LINES.today_collab_alert)} (${first.collab.brand}: ${first.alert.label})`,
          event: 'today_collab_alert'
        };
      }
    }
    const behind = (state.posts || []).filter((p) => p.status !== 'Posted' && p.date && p.date < todayISO);
    if (behind.length > 0) {
      return {
        mood: 'gentle',
        text: `Heads up, sweetheart: ${behind.length} post${behind.length === 1 ? '' : 's'} drifted past ${behind.length === 1 ? 'its' : 'their'} date. Weekly Rhythm can reshuffle gently whenever you're ready.`,
        event: 'rhythm_behind'
      };
    }
    return { mood: 'happy', text: pick(PREWRITTEN_LINES.today_ready), event: 'today_ready' };
  }

  const BIRDIE_PREF_KEY = 'creator_birdie_ai_enabled_v1';

  function isAIEnabled() {
    try {
      return window.localStorage.getItem(BIRDIE_PREF_KEY) === 'true';
    } catch (_e) {
      return false;
    }
  }

  function setAIEnabled(enabled) {
    try {
      window.localStorage.setItem(BIRDIE_PREF_KEY, enabled ? 'true' : 'false');
    } catch (_e) {}
    BirdieBrain.mode = enabled ? 'ai' : 'prewritten';
  }

  function isAIReady() {
    return Boolean(isAIEnabled() && window.CloudSync && window.CloudSync.isSignedIn());
  }

  const BirdieBrain = {
    mode: isAIEnabled() ? 'ai' : 'prewritten',
    catchphrase: "Wings out. Let's fly.",
    adapter: null,

    /**
     * Future/custom AI agent plug-in hook.
     */
    setAdapter(fn) {
      this.adapter = typeof fn === 'function' ? fn : null;
      this.mode = this.adapter ? 'custom-adapter' : (isAIEnabled() ? 'ai' : 'prewritten');
    },

    isAIEnabled,
    setAIEnabled,
    isAIReady,

    getMessage(event, _context) {
      const pool = PREWRITTEN_LINES[event] || PREWRITTEN_LINES.today_ready;
      return pick(pool);
    },

    async callAI(payload) {
      if (this.adapter) {
        return await this.adapter(payload.mode || 'chat', payload);
      }
      if (!window.CloudSync || typeof window.CloudSync.invokeBirdieAI !== 'function') {
        throw new Error('Cloud Sync module is not loaded.');
      }
      return await window.CloudSync.invokeBirdieAI(payload);
    },

    async draftPack(post, brandName, prompt) {
      return await this.callAI({ mode: 'draft_pack', post, brandName, prompt });
    },

    async draftField(fieldKey, fieldLabel, currentValue, post, brandName, prompt) {
      return await this.callAI({
        mode: 'draft_field',
        fieldKey,
        fieldLabel,
        currentValue,
        post,
        brandName,
        prompt
      });
    },

    async chat(prompt, brandName, pillars, extra) {
      return await this.callAI(Object.assign({ mode: 'chat', prompt, brandName, pillars }, extra || {}));
    },

    async ask(event, context) {
      if (this.adapter) {
        return await this.adapter(event, context || {});
      }
      return this.getMessage(event, context);
    },

    getContextualTodayMessage,

    getLabel() {
      if (isAIReady()) return 'Lark • AI Helper Ready (Gemini)';
      if (isAIEnabled()) return 'Lark • Sign in to wake AI';
      return 'Lark • Prewritten helper (AI ready in Settings)';
    },

    listTriggers() {
      return Object.keys(PREWRITTEN_LINES);
    }
  };

  window.Birdie = {
    // Lark's face. Falls back to the drawn bird when the art isn't loaded (file://, tests).
    getSVG: (mood) => {
      const puzzled = /sassy|concern|worr|alert|nudge/.test(String(mood || ''));
      return `<img class="birdie-img" src="img/${puzzled ? 'larkhm' : 'larkyay'}.webp" alt="" onerror="this.outerHTML=window.Birdie.drawBird('happy')" />`;
    },
    drawBird: getBirdieSVG,
    Brain: BirdieBrain,
    PREWRITTEN_LINES
  };
})(window);
