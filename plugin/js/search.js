/* Emoji Studio — search & filtering. Pure JS, no host APIs. */
"use strict";
(function () {
  // Everyday words -> words that appear in emoji names/tags.
  const SYN = {
    sad: ["crying", "cry", "sob", "pleading", "disappointed", "pensive", "pleading", "frown", "frowning", "worried", "unhappy", "sad", "broken heart", "downcast", "anguished", "weary", "holding back tears"],
    cry: ["cry", "crying", "sob", "tear", "tears", "holding back tears"],
    happy: ["smile", "smiling", "grin", "grinning", "joy", "happy", "laugh", "beaming", "blush"],
    lol: ["joy", "laugh", "laughing", "rolling", "tears of joy", "rofl", "lol"],
    laugh: ["joy", "laugh", "laughing", "rolling", "tears of joy", "grin"],
    funny: ["joy", "laugh", "rolling", "zany", "clown", "wink", "tongue"],
    love: ["love", "heart", "hearts", "kiss", "heart-eyes", "heart eyes", "smiling face with hearts", "couple", "cupid"],
    cute: ["pleading", "hearts", "blush", "teddy", "kitten", "cat", "puppy", "bunny", "holding back tears"],
    angry: ["angry", "anger", "rage", "pouting", "mad", "steam", "cursing", "symbols on mouth", "furious"],
    mad: ["angry", "anger", "rage", "pouting", "steam"],
    shock: ["shocked", "astonished", "surprised", "open mouth", "scream", "flushed", "exploding", "hushed"],
    wow: ["astonished", "surprised", "open mouth", "star-struck", "exploding", "hushed", "flushed"],
    surprised: ["astonished", "surprised", "open mouth", "hushed", "flushed"],
    scared: ["fear", "fearful", "scream", "anxious", "cold sweat", "ghost"],
    dead: ["skull", "dead", "death", "coffin", "dizzy", "x-eyes", "headstone"],
    skull: ["skull", "crossbones"],
    cool: ["sunglasses", "cool", "smiling face with sunglasses", "ok", "fire", "100"],
    fire: ["fire", "flame", "lit", "hot", "burn"],
    lit: ["fire", "flame", "100", "sparkles"],
    hot: ["fire", "hot", "chili", "sun", "sweat"],
    cold: ["cold", "freezing", "snow", "ice", "snowflake"],
    money: ["money", "dollar", "cash", "bag", "coin", "currency", "money-mouth", "rich", "banknote"],
    rich: ["money", "dollar", "gem", "crown", "trophy"],
    party: ["party", "partying", "popper", "confetti", "balloon", "tada", "celebration", "birthday", "cake"],
    celebrate: ["party", "popper", "confetti", "balloon", "tada", "trophy", "clinking", "champagne"],
    yes: ["check", "ok", "thumbs up", "yes", "+1", "heavy check mark"],
    no: ["cross", "x", "no", "thumbs down", "prohibited", "stop", "no entry"],
    ok: ["ok", "check", "thumbs up", "okay"],
    good: ["thumbs up", "ok", "100", "star", "check", "clap"],
    bad: ["thumbs down", "x", "angry", "poop", "nauseated"],
    thanks: ["folded hands", "pray", "please", "thank", "heart"],
    please: ["folded hands", "pleading", "pray"],
    pray: ["folded hands", "pray", "please"],
    think: ["thinking", "think", "hmm", "monocle", "brain"],
    idea: ["light bulb", "bulb", "idea", "brain", "sparkles"],
    look: ["eyes", "eye", "look", "see", "magnifying"],
    eyes: ["eyes", "eye", "looking"],
    sleep: ["sleep", "sleeping", "zzz", "yawn", "tired", "bed"],
    tired: ["tired", "sleepy", "weary", "yawning", "zzz"],
    sick: ["sick", "nauseated", "vomit", "thermometer", "mask", "ill", "sneezing"],
    crazy: ["zany", "crazy", "exploding", "spiral eyes", "woozy", "clown"],
    evil: ["devil", "imp", "smiling face with horns", "evil", "ogre", "skull"],
    devil: ["devil", "imp", "horns"],
    shy: ["blush", "flushed", "see-no-evil", "monkey", "peeking", "shy"],
    awkward: ["grimacing", "sweat", "flushed", "see-no-evil", "upside-down", "diagonal mouth"],
    nervous: ["grimacing", "sweat", "anxious", "nail", "fearful"],
    sus: ["raised eyebrow", "eyes", "side-eye", "thinking", "suspicious", "monocle"],
    clown: ["clown"],
    kiss: ["kiss", "kissing", "lips", "blowing a kiss"],
    music: ["music", "musical", "note", "notes", "headphone", "microphone", "guitar"],
    sport: ["ball", "soccer", "basketball", "football", "trophy", "medal", "tennis"],
    win: ["trophy", "medal", "first place", "crown", "check", "100"],
    star: ["star", "glowing star", "sparkles", "star-struck", "dizzy"],
    sparkle: ["sparkles", "sparkle", "star", "glowing"],
    magic: ["sparkles", "magic", "wand", "crystal", "mage", "star"],
    rocket: ["rocket", "launch", "space"],
    fast: ["rocket", "zap", "high voltage", "dash", "racing", "running"],
    car: ["car", "automobile", "taxi", "racing car", "vehicle"],
    food: ["food", "pizza", "burger", "fries", "noodles"],
    drink: ["drink", "coffee", "tea", "beer", "wine", "cocktail", "cup"],
    coffee: ["coffee", "hot beverage", "cup"],
    dog: ["dog", "puppy", "poodle", "guide dog"],
    cat: ["cat", "kitten"],
    bear: ["bear", "teddy", "polar", "panda", "koala"],
    baby: ["baby", "bottle", "child", "angel"],
    poop: ["poo", "poop", "pile of poo"],
    phone: ["phone", "mobile", "telephone", "smartphone", "selfie"],
    camera: ["camera", "video", "movie", "film", "clapper"],
    video: ["video", "camera", "movie", "film", "clapper", "television", "play"],
    time: ["clock", "watch", "hourglass", "alarm", "timer", "stopwatch"],
    warning: ["warning", "alert", "exclamation", "siren", "stop", "no entry"],
    alert: ["warning", "siren", "exclamation", "bell", "police"],
    flag: ["flag"],
    hi: ["wave", "waving hand", "hello", "hi"],
    hello: ["wave", "waving hand", "hello"],
    bye: ["wave", "waving hand", "bye"],
    clap: ["clap", "clapping", "applause"],
    strong: ["muscle", "flexed biceps", "strong", "power"],
    point: ["point", "pointing", "index", "backhand"],
    up: ["up", "arrow", "upward", "thumbs up", "top"],
    down: ["down", "arrow", "downward", "thumbs down"],
    hundred: ["100", "hundred"],
    perfect: ["100", "ok", "chef", "kiss", "check"],
    mind: ["exploding", "brain", "mind blown"],
    mindblown: ["exploding head"],
    blown: ["exploding head"],
    facepalm: ["facepalm", "face palm"],
    shrug: ["shrug", "person shrugging"],
    hug: ["hug", "hugging", "people hugging"],
    gift: ["gift", "present", "wrapped", "ribbon"],
    christmas: ["christmas", "santa", "tree", "snow", "gift", "bell"],
    halloween: ["jack-o-lantern", "ghost", "pumpkin", "skull", "bat", "spider"],
    birthday: ["birthday", "cake", "party", "balloon", "gift", "candle"],
    weather: ["sun", "cloud", "rain", "snow", "thunder", "rainbow", "umbrella"],
    nature: ["tree", "plant", "flower", "leaf", "seedling", "herb"],
    flower: ["flower", "blossom", "rose", "tulip", "sunflower", "hibiscus", "bouquet"],
    world: ["globe", "earth", "world", "map"],
    home: ["house", "home"],
    work: ["office", "briefcase", "laptop", "computer", "technologist"],
    computer: ["computer", "laptop", "desktop", "keyboard", "technologist"],
    game: ["video game", "joystick", "game", "dice", "puzzle", "controller"],
    book: ["book", "books", "notebook", "open book"],
    school: ["school", "graduation", "student", "book", "pencil"],
    hand: ["hand"],
    heart: ["heart"],
    white: ["white"],
    black: ["black"],
    red: ["red"],
    blue: ["blue"],
  };

  const STOP = new Set(["face", "with", "the", "a", "of", "and"]);

  function stripFE0F(s) {
    return String(s).replace(/️/g, "");
  }
  function stripTone(s) {
    return stripFE0F(s).replace(/[\u{1F3FB}-\u{1F3FF}]/gu, "");
  }
  function hasEmojiChar(q) {
    return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(q);
  }

  /** Builds per-emoji search fields once. */
  function prepare(lib) {
    for (const e of lib.emojis) {
      e._name = e.n.toLowerCase();
      e._nameWords = e._name.split(/[\s:,\-]+/).filter(Boolean);
      e._tagWords = (e.t + " " + e.sc.replace(/_/g, " ")).toLowerCase().split(/\s+/).filter(Boolean);
      e._hay = " " + [e._name, e.t, e.sc.replace(/_/g, " "), e.em || ""].join(" ").toLowerCase() + " ";
      e._char = stripTone(e.c);
      e._heart = /heart|love|kiss|cupid|couple/.test(e._hay);
    }
  }

  function tokenScore(e, tok) {
    // returns 0 if no match, higher is better
    if (e._name === tok) return 100;
    if (e._nameWords.includes(tok)) return 60;
    if (e._nameWords.some((w) => w.startsWith(tok))) return 40;
    if (e._tagWords.includes(tok)) return 35;
    if (e._tagWords.some((w) => w.startsWith(tok))) return 25;
    if (tok.length >= 3 && e._hay.includes(tok)) return 10;
    return 0;
  }

  function phraseScore(e, phrase) {
    // multi-word synonyms such as "tears of joy"
    if (phrase.indexOf(" ") < 0) return tokenScore(e, phrase);
    if (e._name.includes(phrase)) return 45;
    if (e._hay.includes(" " + phrase)) return 20;
    return 0;
  }

  /**
   * Returns emojis matching the query, best first.
   * query: free text, emoji characters, or ":shortcode:".
   */
  function search(lib, query, pool) {
    const list = pool || lib.emojis;
    const q = String(query || "").trim().toLowerCase();
    if (!q) return list;

    if (hasEmojiChar(q)) {
      const chars = segment(q).map(stripTone).filter((c) => c.trim());
      const set = new Set(chars.concat([stripTone(q.replace(/\s+/g, ""))]));
      const hits = list.filter((e) => set.has(e._char));
      if (hits.length) return hits;
    }

    const toks = q.replace(/^:|:$/g, "").split(/[\s,]+/).filter((t) => t && !STOP.has(t));
    if (!toks.length) return list;
    const scored = [];
    for (const e of list) {
      let total = 0;
      let ok = true;
      for (const t of toks) {
        const direct = tokenScore(e, t);
        let synBest = 0;
        const syn = SYN[t];
        if (syn) {
          // Synonyms weigh less than direct matches; earlier synonyms rank higher.
          for (let si = 0; si < syn.length; si++) {
            const sc = phraseScore(e, syn[si]) * (0.55 - si * 0.01);
            if (sc > synBest) synBest = sc;
          }
        }
        // Matching both the word and a synonym ranks highest.
        const best = direct ? direct + synBest * 0.5 : synBest;
        if (!best) {
          ok = false;
          break;
        }
        total += best;
      }
      if (ok) scored.push([total, e]);
    }
    scored.sort((a, b) => b[0] - a[0] || a[1].o - b[1].o);
    return scored.map((x) => x[1]);
  }

  function segment(q) {
    try {
      return Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(q), (s) => s.segment);
    } catch (e) {
      return Array.from(q);
    }
  }

  window.ES = window.ES || {};
  // Optional debug log: %USERPROFILE%\Emoji Studio\debug.log (set ES.DEBUG = true).
  window.ES.DEBUG = false;
  let dbgChain = Promise.resolve();
  window.ES.dbg = function (msg) {
    if (!window.ES.DEBUG) return;
    dbgChain = dbgChain.then(async () => {
      try {
        const fs = require("fs");
        const f = require("os").homedir() + "\\Emoji Studio\\debug.log";
        let prev = "";
        try {
          prev = await fs.readFile(f, { encoding: "utf-8" });
        } catch (e) {}
        await fs.writeFile(f, String(prev).slice(-20000) + new Date().toISOString() + " " + msg + "\n", { encoding: "utf-8" });
      } catch (e) {}
    });
  };
  window.ES.search = { prepare, search, SYN, stripTone };
})();
