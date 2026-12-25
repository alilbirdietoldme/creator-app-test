/* ==========================================================================
   Sample Data (Clearly labeled with `isSample: true`)
   Phase 1 includes 12 sample posts + 3 starter top tasks so Today & Calendar
   feel immediately helpful. Removable anytime with "Clear sample data".
   ========================================================================== */

(function (window) {
  'use strict';

  function buildSamplePosts(todayISO) {
    const d = (offset) => window.Storage.addDays(todayISO, offset);

    return [
      {
        id: 'sample_post_1',
        isSample: true,
        title: '90s kitchen gadgets that still slap',
        date: d(0),
        platform: 'TikTok',
        postTypeId: 'regular',
        pillar: 'Nostalgia & Rediscovery',
        status: 'Scripted',
        hook: 'Tell me you grew up in the 90s without telling me you had THIS in the junk drawer.',
        script: "Okay pause everything.\n\nIf your grandma had a turquoise plastic egg slicer that somehow lasted 32 years, we are officially cousins.\n\nI dug through three vintage bins this week and found three everyday gadgets that honestly beat half the overpriced stuff on my countertop today.\n\nNumber one: the heavy aluminum garlic press. Zero tiny plastic hinges to snap.\nNumber two: the rotary egg beater. No batteries, pure upper-arm cardio.\nNumber three: that little ceramic butter keeper.\n\nWhich one lived in your kitchen? Tell me in the comments so I know I'm not imagining things.",
        onScreenText: '3 90s kitchen staples > modern gadgets\n1. Metal garlic press\n2. Hand crank beater\n3. Butter bell',
        caption: "Digging up the kitchen classics that refused to break. Which one was always rattling around your family's junk drawer?",
        hashtags: '#90snostalgia #vintagekitchen #retrohome #everydayjoy #creatorlife',
        seoKeywords: '90s kitchen gadgets, vintage kitchen finds, nostalgic home items',
        altText: 'Creator standing at a warm cream kitchen counter holding up three vintage kitchen tools: a metal garlic press, a hand-crank beater, and a ceramic butter keeper.',
        productLink: '',
        notes: 'Film in morning window light. Grab quick close-up of the crank spinning.'
      },
      {
        id: 'sample_post_2',
        isSample: true,
        title: 'Cozy ceramic mug warmer find',
        date: d(1),
        platform: 'TikTok',
        postTypeId: 'tiktok-shop',
        pillar: 'AI for Everyday Life',
        status: 'Edited',
        hook: 'I stopped microwaving my same cup of coffee four times a morning.',
        script: "If you get distracted editing one clip and suddenly your coffee is room-temperature sadness... hi, welcome to the club.\n\nThis little mug warmer sits right beside my laptop. No flashing neon light, warm cream finish, shuts itself off when I forget.\n\nI literally saved two cups of coffee this morning while scripting. Linked right above my caption if your mug deserves better too.",
        onScreenText: 'Cold coffee problem: solved\nWarm cream desk warmer',
        caption: 'My desk finally remembers my coffee exists. Small cozy upgrade that actually earns its spot next to my keyboard.',
        hashtags: '#tiktokshopfinds #cozydesk #coffeehabit #adhdfriendly #morningroutine',
        seoKeywords: 'ceramic mug warmer, desk coffee warmer, creator desk setup',
        altText: 'Cream ceramic coffee mug resting on a tan vintage-style desk warmer beside a notebook and warm lamp.',
        productLink: 'https://example.com/sample-mug-warmer',
        notes: 'Show steam rising in first 2 seconds. Disclose affiliate link clearly.'
      },
      {
        id: 'sample_post_3',
        isSample: true,
        title: 'How I plan a week in 15 minutes',
        date: d(2),
        platform: 'YouTube',
        postTypeId: 'regular',
        pillar: 'Creator Growth',
        status: 'Filmed',
        hook: 'My brain refuses 47-tab content calendars—so I do this 15-minute Sunday reset instead.',
        script: "Every time I tried to build a massive spreadsheet, I stared at it for twenty minutes and went to reorganize my spice rack instead.\n\nHere is my calm 15-minute Sunday reset:\nStep 1: Pick just three core posts for the week.\nStep 2: Rotate pillars so I never repeat the same vibe twice in a row.\nStep 3: Write only the hook. Not the whole script. Just the spark.\n\nWhen Monday shows up, I already know what to touch first.",
        onScreenText: 'The 15-min creator reset\n1. Pick 3 posts\n2. Rotate pillars\n3. Hooks only',
        caption: 'A gentle Sunday workflow for solo creators who get overwhelmed by giant content spreadsheets. Steal this 15-minute version.',
        hashtags: '#creatorgrowth #solocreator #contentplanning #simpleworkflow #postingtips',
        seoKeywords: 'simple content planning, solo creator workflow, weekly posting reset',
        altText: 'Overhead shot of a cream desk with a small notebook showing three circled video tasks and a robin blue pen.',
        productLink: '',
        notes: 'Add calm chapter timestamps in YouTube description.'
      },
      {
        id: 'sample_post_4',
        isSample: true,
        title: 'Walmart pantry basket refresh',
        date: d(3),
        platform: 'Pinterest',
        postTypeId: 'walmart-creator',
        pillar: 'Real Life & Reinvention',
        status: 'Scheduled',
        hook: 'Three woven baskets under $18 turned my chaotic snack shelf into a calm corner.',
        script: "I did not buy a $400 pantry makeover—I grabbed three woven baskets from Walmart so I could actually find the tea bags.\n\nLabel the fronts with masking tape first so you can change your mind without ruining a single label.",
        onScreenText: 'Budget pantry calm\n3 woven baskets • masking tape labels',
        caption: 'Proof that you can reset a messy shelf without spending a fortune. Save this for your weekend tidy-up.',
        hashtags: '#walmartcreator #pantryrefresh #budgethome #cozyorganization #reallife',
        seoKeywords: 'walmart woven baskets, budget pantry organization, easy shelf reset',
        altText: 'Warm wood pantry shelf holding three woven tan baskets labeled with kraft tags for tea, oats, and snacks.',
        productLink: 'https://example.com/sample-walmart-baskets',
        notes: 'Vertical 2:3 pin layout with big bold serif title.'
      },
      {
        id: 'sample_post_5',
        isSample: true,
        title: 'Sunbeam Tea Tin — Launch reel',
        date: d(5),
        platform: 'TikTok',
        postTypeId: 'brand-collab',
        pillar: 'Nostalgia & Rediscovery',
        status: 'Idea',
        hook: 'This tea tin looks like it wandered out of a 1968 storybook kitchen.',
        script: "Draft collab angle: Open on the tin lid popping with a crisp sound, pour steaming amber tea, talk about turning 3pm scrolling into a five-minute porch pause.",
        onScreenText: 'A tiny 3pm ritual\n(Sample brand collab)',
        caption: 'Draft caption for fictional Sunbeam Tea Tin collab — add approved brand tag and disclosure before posting.',
        hashtags: '#brandcollab #vintagevibes #tearitual #slowafternoon #cozyhome #extrahashtagtodemo',
        seoKeywords: 'vintage tea tin, afternoon tea ritual, cozy kitchen break',
        altText: 'Hand opening a retro cream and blue tea tin on a sunny wooden porch table next to a porcelain cup.',
        productLink: 'https://example.com/sample-sunbeam-tea',
        notes: 'Reminder: This sample has 6 hashtags on purpose so you can see the warning badge!'
      },
      {
        id: 'sample_post_6',
        isSample: true,
        title: 'AI grocery list from fridge chaos',
        date: d(-2),
        platform: 'Facebook',
        postTypeId: 'regular',
        pillar: 'AI for Everyday Life',
        status: 'Posted',
        hook: 'I dumped my five random fridge ingredients into a quick prompt and saved myself a takeout spiral.',
        script: "When you have half a lemon, two eggs, tortillas, and zero energy to think—just type what's on the shelf and ask for three 10-minute dinners.\n\nNo fancy prompts. Plain English works every single time.",
        onScreenText: 'Fridge chaos -> 10-min dinner\nPlain English prompt inside',
        caption: 'Real talk: using everyday AI to answer "what is for dinner?" is my favorite lazy-genius shortcut.',
        hashtags: '#aiforeverydaylife #weeknightdinner #reallifehacks #simpleliving #momhack',
        seoKeywords: 'ai meal ideas from fridge, easy weeknight dinner prompt, practical ai tips',
        altText: 'Smartphone showing a short list of ingredients next to a warm skillet dinner on a rustic brown trivet.',
        productLink: '',
        notes: 'Great comments so far! Check replies later this week.'
      },
      {
        id: 'sample_post_7',
        isSample: true,
        title: 'Starting over at any age (honest chat)',
        date: d(-4),
        platform: 'TikTok',
        postTypeId: 'regular',
        pillar: 'Real Life & Reinvention',
        status: 'Posted',
        hook: 'Nobody tells you that starting over actually feels a little goofy before it feels brave.',
        script: "You don't need a dramatic movie montage to turn the page.\n\nSometimes reinvention is just buying the thrift-store lamp you actually like, saying no to the draining group chat, and posting your slightly messy video anyway.\n\nGo be wonderfully awkward in your new chapter.",
        onScreenText: 'Reinvention looks a little goofy first.',
        caption: 'Sending this to whoever feels like they are running late on their own timeline. You are right on time.',
        hashtags: '#reinvention #reallife #startingover #gentleencouragement #solocreator',
        seoKeywords: 'starting over later in life, real life reinvention, honest creator talk',
        altText: 'Close-up warm portrait of creator smiling softly with a notebook beside a sunny window.',
        productLink: '',
        notes: 'Saved well on previous sample check.'
      },
      {
        id: 'sample_post_8',
        isSample: true,
        title: '3 hooks that stop the scroll',
        date: d(4),
        platform: 'YouTube',
        postTypeId: 'regular',
        pillar: 'Creator Growth',
        status: 'Scripted',
        hook: 'If your videos drop off in 2 seconds, stop opening with "Hey guys!"',
        script: "Try one of these three punchy openers instead:\n1. Start mid-action with the weirdest prop on your desk.\n2. Say the quiet part out loud.\n3. Show the before photo first and hold the story back for two beats.",
        onScreenText: '3 better video openers\nSkip "Hey guys!"',
        caption: 'Three tiny hook swaps you can test on your very next upload—no shouting or cringe transitions required.',
        hashtags: '#videohooks #creatorgrowth #shortformtips #contentstrategy #filmmaking',
        seoKeywords: 'short form video hooks, tiktok hook examples, youtube shorts retention',
        altText: 'Three index cards laid on a tan table each displaying a short hook template.',
        productLink: '',
        notes: 'Repurpose into a Pinterest carousel pin too.'
      },
      {
        id: 'sample_post_9',
        isSample: true,
        title: 'Retro desk lamp TikTok Shop test',
        date: d(6),
        platform: 'TikTok',
        postTypeId: 'tiktok-shop',
        pillar: 'Nostalgia & Rediscovery',
        status: 'Idea',
        hook: 'I swapped my harsh overhead bulb for this tiny diner-style lamp and my whole mood changed.',
        script: "Record quick before/after lighting flip with the overhead lamp turning off and the warm pleated shade clicking on.",
        onScreenText: 'Big light: OFF\nCozy vintage glow: ON',
        caption: 'Say no to the big overhead light. This little pleated shade gives instant warm-cafe energy.',
        hashtags: '#vintagedesk #cozylighting #tiktokshop #warmhome #aestheticdesk',
        seoKeywords: 'vintage pleated desk lamp, cozy filming lighting, warm desk setup',
        altText: 'Small cream pleated table lamp with a brass base glowing warmly on a wooden desk.',
        productLink: 'https://example.com/sample-desk-lamp',
        notes: 'Need to check sample shipping ETA.'
      },
      {
        id: 'sample_post_10',
        isSample: true,
        title: 'Turning voice memos into blog outlines',
        date: d(-1),
        platform: 'Facebook',
        postTypeId: 'regular',
        pillar: 'AI for Everyday Life',
        status: 'Scheduled',
        hook: 'I talk through ideas in the car—then turn my messy ramble into a clean outline in 30 seconds.',
        script: "If typing stares back at you like a blank brick wall, hit voice memo while folding laundry.\n\nPaste the rough transcript and ask: 'Keep my exact tone, pull out the 3 main points, and give me a punchy title.' Done.",
        onScreenText: 'Voice memo -> clean outline\nin 30 seconds',
        caption: 'How I capture ideas without sitting at my desk staring at a blinking cursor.',
        hashtags: '#voicecapture #aiforeverydaylife #adhdtools #creatorworkflow #writingtips',
        seoKeywords: 'voice memo to outline, easy ai content workflow, adhd friendly writing',
        altText: 'Phone recording icon sitting next to a warm mug and open kraft notebook.',
        productLink: '',
        notes: 'Cross-post tip in comments.'
      },
      {
        id: 'sample_post_11',
        isSample: true,
        title: 'Walmart knit throw cozy corner',
        date: d(8),
        platform: 'Pinterest',
        postTypeId: 'walmart-creator',
        pillar: 'Real Life & Reinvention',
        status: 'Idea',
        hook: 'One chunky cream throw made my reading chair look twice the price.',
        script: "Pin idea: 3 quick photos showing chair before, draped throw close-up, and styled reading corner with tea.",
        onScreenText: 'Cozy reading nook on a budget',
        caption: 'Warm neutral textures make any corner feel intentional. Linked the chunky knit throw I used.',
        hashtags: '#walmartfinds #cozycorner #readingnook #warmneutrals #homedecor',
        seoKeywords: 'walmart knit throw blanket, cozy reading chair styling, budget living room',
        altText: 'Chunky cream knitted throw draped over a vintage brown armchair beside a stack of books.',
        productLink: 'https://example.com/sample-walmart-throw',
        notes: 'Pin around late afternoon.'
      },
      {
        id: 'sample_post_12',
        isSample: true,
        title: 'Golden Paper Co. stationery peek',
        date: d(10),
        platform: 'YouTube',
        postTypeId: 'brand-collab',
        pillar: 'Creator Growth',
        status: 'Idea',
        hook: 'Unpacking the vintage-style planner pads I am actually excited to write on.',
        script: "Draft unboxing: show tear-off daily top-3 pad, warm cream paper weight, and fountain pen test without bleed-through.",
        onScreenText: 'Desk stationery reset\n(Sample brand collab)',
        caption: 'A quick peek at these charming daily desk pads from fictional brand Golden Paper Co. (sample collab item).',
        hashtags: '#stationerylove #deskreset #brandcollab #creatorlife #paperlover',
        seoKeywords: 'vintage stationery haul, daily top 3 notepad, creator desk favorites',
        altText: 'Flatlay of tan and cream tear-off stationery pads beside a robin blue enamel pen.',
        productLink: 'https://example.com/sample-stationery',
        notes: 'Draft only — confirm deliverables once accepted.'
      }
    ];
  }

  function buildSampleTodayTasks() {
    return [
      {
        id: 'sample_task_1',
        isSample: true,
        text: 'Film "90s kitchen gadgets that still slap"',
        postId: 'sample_post_1',
        done: false
      },
      {
        id: 'sample_task_2',
        isSample: true,
        text: 'Double-check caption & link for mug warmer video',
        postId: 'sample_post_2',
        done: false
      },
      {
        id: 'sample_task_3',
        isSample: true,
        text: 'Trim hashtags on Sunbeam Tea Tin draft',
        postId: 'sample_post_5',
        done: false
      }
    ];
  }

  function buildSampleCollabs(todayISO) {
    const d = (offset) => window.Storage.addDays(todayISO, offset);
    return [
      {
        id: 'sample_collab_1',
        isSample: true,
        brand: 'Sunbeam Tea Co. (Sample)',
        product: 'Vintage Blue Tin Earl Grey Set',
        stage: 'Filming',
        commission: '15%',
        flatFee: 250,
        dueDate: d(1),
        deliverables: '1 TikTok reel (45–60s) + 1 cover photo',
        adAuthDays: 30,
        usageRights: 'Organic reposting + 30-day Spark Ad code',
        notes: 'Fictional sample collab showing a 1-day due alert! Confirm tag @sunbeamteaco before posting.'
      },
      {
        id: 'sample_collab_2',
        isSample: true,
        brand: 'Golden Paper Co. (Sample)',
        product: 'Daily Top-3 Tear-Off Stationery Pads',
        stage: 'Accepted',
        commission: '12%',
        flatFee: 180,
        dueDate: d(3),
        deliverables: '1 YouTube Short + pinned link comment',
        adAuthDays: 14,
        usageRights: 'Brand website testimonial quote',
        notes: 'Fictional sample collab showing a 3-day due alert! Waiting on pen swatch card.'
      },
      {
        id: 'sample_collab_3',
        isSample: true,
        brand: 'Daisy Kettle Home (Sample)',
        product: 'Cream Enamel Stovetop Kettle',
        stage: 'Sample Received',
        commission: '18%',
        flatFee: 320,
        dueDate: d(7),
        deliverables: '1 TikTok demo + 2 lifestyle stills',
        adAuthDays: 60,
        usageRights: 'Paid social usage for 60 days',
        notes: 'Fictional sample collab showing a 7-day due alert! Unbox in warm morning window light.'
      },
      {
        id: 'sample_collab_4',
        isSample: true,
        brand: 'Larkspur Candles (Sample)',
        product: 'Library Books & Vanilla Tin Trio',
        stage: 'Vetting',
        commission: '10%',
        flatFee: 0,
        dueDate: d(18),
        deliverables: 'Proposed: 1 TikTok Shop review',
        adAuthDays: 0,
        usageRights: 'Not finalized yet — ask before accepting!',
        notes: 'Fictional sample collab in Vetting. Check if they offer a flat fee or higher commission.'
      }
    ];
  }

  function buildSampleIdeas() {
    const now = new Date().toISOString();
    return [
      {
        id: 'sample_idea_1',
        isSample: true,
        title: 'Ranking forgotten school lunchbox snacks',
        hook: 'Be honest—did your mom pack the crinkly peanut butter crackers or the blue fruit snacks?',
        pillar: 'Nostalgia & Rediscovery',
        tags: ['nostalgia', 'ranking', '90s'],
        createdAt: now
      },
      {
        id: 'sample_idea_2',
        isSample: true,
        title: 'Ask AI to rewrite a scary brand email',
        hook: 'Before I hit send on a tricky collab email, I ask it to make me sound polite AND firm.',
        pillar: 'AI for Everyday Life',
        tags: ['ai', 'collabs', 'email-tip'],
        createdAt: now
      },
      {
        id: 'sample_idea_3',
        isSample: true,
        title: 'Stop filming in the big overhead light',
        hook: 'Same phone, same corner, ten seconds apart—watch what turning off the ceiling bulb does.',
        pillar: 'Creator Growth',
        tags: ['filming', 'lighting', 'quick-tip'],
        createdAt: now
      },
      {
        id: 'sample_idea_4',
        isSample: true,
        title: 'Tiny drawer reset for scattered brains',
        hook: 'I stopped buying pretty bins for my messy drawer and just put a cereal box divider inside.',
        pillar: 'Real Life & Reinvention',
        tags: ['adhd', 'home', 'budget'],
        createdAt: now
      },
      {
        id: 'sample_idea_5',
        isSample: true,
        title: 'Old recipe cards vs modern apps',
        hook: 'My aunt’s stained index card recipe still beats every pop-up-filled cooking blog on earth.',
        pillar: 'Nostalgia & Rediscovery',
        tags: ['nostalgia', 'kitchen', 'storytime'],
        createdAt: now
      },
      {
        id: 'sample_idea_6',
        isSample: true,
        title: 'One-sentence hook formula',
        hook: 'Steal this fill-in-the-blank opener whenever your brain freezes in front of the camera.',
        pillar: 'Creator Growth',
        tags: ['hooks', 'scripting', 'creator-tips'],
        createdAt: now
      },
      {
        id: 'sample_idea_7',
        isSample: true,
        title: 'Packing list prompt for chaotic trips',
        hook: 'I gave it my weather, vibe, and three shoes—and it saved me from overpacking the whole closet.',
        pillar: 'AI for Everyday Life',
        tags: ['ai', 'travel', 'practical'],
        createdAt: now
      },
      {
        id: 'sample_idea_8',
        isSample: true,
        title: 'Permission to start over messy',
        hook: 'You do not need a matching brand kit before you post video number one.',
        pillar: 'Real Life & Reinvention',
        tags: ['pep-talk', 'reinvention', 'honest'],
        createdAt: now
      }
    ];
  }

  function buildSampleBroll() {
    return [
      {
        id: 'sample_broll_1',
        isSample: true,
        description: 'Morning coffee pouring into cream ceramic mug (steam visible)',
        tags: ['coffee', 'morning', 'cozy'],
        fileLocation: 'Phone > Favorites > Cozy Desk / IMG_4821.MOV',
        used: false
      },
      {
        id: 'sample_broll_2',
        isSample: true,
        description: 'Hands flipping through tan vintage notebook with blue pen',
        tags: ['desk', 'planning', 'writing'],
        fileLocation: 'Laptop > Videos > B-roll > desk_flip_01.mp4',
        used: true
      },
      {
        id: 'sample_broll_3',
        isSample: true,
        description: 'Sunlight moving slowly across kitchen counter & teapot',
        tags: ['light', 'kitchen', 'aesthetic'],
        fileLocation: 'Phone > Albums > Window Light / sun_kitchen.MOV',
        used: false
      },
      {
        id: 'sample_broll_4',
        isSample: true,
        description: 'Opening vintage thrift-store lamp switch click (warm glow)',
        tags: ['lighting', 'retro', 'before-after'],
        fileLocation: 'Laptop > Videos > B-roll > lamp_click.mp4',
        used: false
      },
      {
        id: 'sample_broll_5',
        isSample: true,
        description: 'Overhead shot typing on laptop beside a tiny sticky note stack',
        tags: ['creator', 'work', 'laptop'],
        fileLocation: 'Drive > Creator B-roll > overhead_typing_v2.mp4',
        used: true
      }
    ];
  }

  function seedPhase1IfNeeded(state) {
    if (state.meta && state.meta.seededPhase1) return false;
    const todayISO = window.Storage.toISODate(new Date());
    if (state.posts.length === 0) {
      state.posts = buildSamplePosts(todayISO);
    }
    if (state.todayTasks.length === 0) {
      state.todayTasks = buildSampleTodayTasks();
    }
    state.meta.seededPhase1 = true;
    window.Storage.saveState(state, { isSampleSeed: true, skipSync: true });
    return true;
  }

  function seedPhase2IfNeeded(state) {
    if (state.meta && state.meta.seededPhase2) return false;
    const todayISO = window.Storage.toISODate(new Date());
    if (state.collabs.length === 0) {
      state.collabs = buildSampleCollabs(todayISO);
    }
    // Only seed sample ideas if user has zero ideas so far (never overwrite Quick Captures!)
    if (!state.ideas.some((i) => i.isSample) && state.ideas.length < 3) {
      state.ideas = state.ideas.concat(buildSampleIdeas());
    }
    if (state.broll.length === 0) {
      state.broll = buildSampleBroll();
    }
    state.meta.seededPhase2 = true;
    window.Storage.saveState(state, { isSampleSeed: true, skipSync: true });
    return true;
  }

  function restorePhase1Samples(state) {
    const todayISO = window.Storage.toISODate(new Date());
    const nowIso = new Date().toISOString();
    const del = (state.meta && state.meta.deletedItems) || {};
    const mergeById = (col, arr, items) => {
      const existing = new Set(arr.map((x) => x.id));
      items.forEach((item) => {
        if (del[col] && del[col][item.id]) delete del[col][item.id];
        if (!existing.has(item.id)) {
          item.updatedAt = nowIso;
          arr.push(item);
        }
      });
    };

    if (state.meta) state.meta.sampleClearedAt = null;
    mergeById('posts', state.posts, buildSamplePosts(todayISO));
    mergeById('todayTasks', state.todayTasks, buildSampleTodayTasks());
    mergeById('collabs', state.collabs, buildSampleCollabs(todayISO));
    mergeById('ideas', state.ideas, buildSampleIdeas());
    mergeById('broll', state.broll, buildSampleBroll());
    state.meta.seededPhase1 = true;
    state.meta.seededPhase2 = true;
    window.Storage.saveState(state);
  }

  window.SampleData = {
    buildSamplePosts,
    buildSampleTodayTasks,
    buildSampleCollabs,
    buildSampleIdeas,
    buildSampleBroll,
    seedPhase1IfNeeded,
    seedPhase2IfNeeded,
    restorePhase1Samples
  };
})(window);
