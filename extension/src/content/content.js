/* Umpire's Call Content Script — Clean, Minimal, Premium Co-Pilot */
(async () => {
  const HOST_ID = "umpires-call-shadow-host";
  if (document.getElementById(HOST_ID)) return;

  let bundle = null;
  let PLAYER_PHOTOS = {};
  try {
    const [res, photoRes] = await Promise.all([
      fetch(chrome.runtime.getURL("data/copilot_bundle.json")),
      fetch(chrome.runtime.getURL("data/player_photos.json")),
    ]);
    bundle = await res.json();
    PLAYER_PHOTOS = await photoRes.json();
  } catch (err) {
    console.warn("[Umpire's Call] Could not load bundle:", err);
    return;
  }

  const allMatches = bundle.sampleMatches || [];
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  function slugifyTeam(name) {
    return (name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function detectMatchIndex() {
    if (!allMatches.length) return 0;
    const urlText = (window.location.href || "").toLowerCase();
    const bodyText = ((document.title || "") + " " + (document.body?.innerText || "").slice(0, 3500)).toLowerCase();

    let bestIdx = 0;
    let bestScore = 0;

    allMatches.forEach((m, idx) => {
      let score = 0;
      const t1 = (m.team1 || "").toLowerCase();
      const t2 = (m.team2 || "").toLowerCase();
      const s1 = slugifyTeam(m.team1);
      const s2 = slugifyTeam(m.team2);

      const urlHas1 = urlText.includes(s1) || (s1.includes("bengaluru") && urlText.includes("bangalore"));
      const urlHas2 = urlText.includes(s2) || (s2.includes("bengaluru") && urlText.includes("bangalore"));
      const bodyHas1 = bodyText.includes(t1);
      const bodyHas2 = bodyText.includes(t2);

      // URL slug match (strongest signal on iplt20.com / espncricinfo / cricbuzz)
      if (urlHas1) score += 6;
      if (urlHas2) score += 6;
      if (urlHas1 && urlHas2) score += 6; // big bonus for exact pair match!

      // Page heading / body team names
      if (bodyHas1) score += 3;
      if (bodyHas2) score += 3;

      // Match date check (e.g. "2026-05-29" -> "29 may 2026" or "may 29")
      if (m.date) {
        const [yr, mo, dy] = m.date.split("-");
        const mName = MONTHS[parseInt(mo, 10) - 1];
        const dayNum = String(parseInt(dy, 10));
        if (
          bodyText.includes(m.date) ||
          bodyText.includes(`${dayNum} ${mName} ${yr}`) ||
          bodyText.includes(`${mName} ${dayNum}, ${yr}`) ||
          bodyText.includes(`${dayNum} ${mName}`)
        ) {
          score += 12;
        }
      }

      // Venue keyword match
      const venueShort = (m.venue || "").split(",")[0].toLowerCase().trim();
      if (venueShort.length > 6 && bodyText.includes(venueShort)) {
        score += 4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });

    return bestScore >= 12 ? bestIdx : 0;
  }

  let matchIdx = detectMatchIndex();
  let match = allMatches[matchIdx];
  let rankings = match ? match.captainRankings : [];
  let rankMap = new Map(rankings.map((r) => [r.playerId, r]));
  let squadSet = new Set((match ? match.squad : []).map((s) => s.player));
  const playerNames = Object.keys(bundle.players);
  const aliases = bundle.aliases || {};

  function contestTeamKey(name) {
    const text = String(name || "").trim();
    const abbreviations = ["GT", "RCB", "RR", "SRH", "PBKS", "DC", "KKR", "MI", "CSK", "LSG"];
    return abbreviations.includes(text.toUpperCase()) ? text.toUpperCase() : teamAbbr(text);
  }

  function readContestMetadata() {
    const raw = document.documentElement?.dataset?.ucContestMetadata;
    if (!raw) return null;
    try {
      const imported = JSON.parse(raw);
      if (imported?.formatVersion !== 1 || !imported.rules || !Array.isArray(imported.players)) {
        return { error: "Imported contest metadata has an unsupported format." };
      }
      const { creditCap, maxPlayersPerTeam, roles } = imported.rules;
      if (!Number.isFinite(creditCap) || creditCap <= 0 ||
          !Number.isInteger(maxPlayersPerTeam) || maxPlayersPerTeam < 1 || maxPlayersPerTeam > 11 ||
          !roles || typeof roles !== "object") {
        return { error: "Imported contest rules are invalid. Re-import the contest file." };
      }
      const validRoles = ["WK", "BAT", "AR", "BWL"];
      const roleLimits = {};
      for (const role of validRoles) {
        const limit = roles[role];
        if (!Number.isInteger(limit?.min) || !Number.isInteger(limit?.max) ||
            limit.min < 0 || limit.max < limit.min || limit.max > 11) {
          return { error: `Imported ${role} limits are invalid. Re-import the contest file.` };
        }
        roleLimits[role] = { min: limit.min, max: limit.max };
      }
      const playersByKey = new Map();
      for (const player of imported.players) {
        if (!player?.name || !player?.team || !validRoles.includes(player.role) ||
            !Number.isFinite(player.credits) || player.credits <= 0 || player.credits > creditCap) {
          return { error: "Imported player roles or credits are invalid. Re-import the contest file." };
        }
        const key = `${contestTeamKey(player.team)}::${String(player.name).trim().replace(/\s+/g, " ").toLowerCase()}`;
        if (playersByKey.has(key)) return { error: "Imported contest data contains duplicate players." };
        playersByKey.set(key, player);
      }
      return { rules: { creditCap, maxPlayersPerTeam, roles: roleLimits }, playersByKey };
    } catch (error) {
      console.warn("[Umpire's Call] Could not read contest metadata:", error);
      return { error: "Imported contest metadata could not be read. Re-import the contest file." };
    }
  }

  function metadataForPlayer(metadata, player) {
    if (!metadata || metadata.error) return null;
    const key = `${contestTeamKey(player.team)}::${String(player.player).trim().replace(/\s+/g, " ").toLowerCase()}`;
    return metadata.playersByKey.get(key) || null;
  }

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function notifyLineupChange() {
    window.dispatchEvent(new Event("umpires-call:lineup-change"));
  }

  function resolvePlayerName(rawText) {
    const txt = (rawText || "").trim();
    if (!txt || txt.length > 55) return null;
    if (bundle.players[txt]) return txt;
    if (aliases[txt] && bundle.players[aliases[txt]]) return aliases[txt];
    for (const [full, shortName] of Object.entries(aliases)) {
      if (txt.includes(full) && bundle.players[shortName]) return shortName;
    }
    const direct = playerNames.find((n) => txt === n || txt.includes(n));
    if (direct) return direct;
    const parts = txt.split(/\s+/);
    if (parts.length >= 2) {
      const firstInit = parts[0][0].toUpperCase();
      const last = parts[parts.length - 1];
      return playerNames.find((n) => {
        const np = n.split(/\s+/);
        return np.length >= 2 && np[np.length - 1] === last && np[0][0].toUpperCase() === firstInit;
      }) || null;
    }
    return null;
  }

  function playerAvatarSvg(name, team) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    const skins = ["#f1c27d", "#e0ac69", "#c68642", "#f6d2b5"];
    const hairs = ["#1f1b18", "#3b2f2f", "#2c221e", "#4a3728"];
    const skin = skins[h % skins.length];
    const hair = hairs[(h >> 2) % hairs.length];
    const hasBeard = (h % 3) !== 0;
    const hasCap = (h % 4) === 1;
    const t = (team || "").toLowerCase();
    const jersey = t.includes("gujarat") ? "#1b2845" : t.includes("bengaluru") ? "#8b1e24" : "#353534";
    const trim = t.includes("gujarat") ? "#f4932a" : t.includes("bengaluru") ? "#f5b700" : "#6faae2";
    return `
      <svg viewBox="0 0 64 64" width="100%" height="100%" style="border-radius:50%;display:block">
        <path d="M10 64 C10 47, 54 47, 54 64 Z" fill="${jersey}" />
        <path d="M24 50 L32 57 L40 50" fill="none" stroke="${trim}" stroke-width="2.5" stroke-linecap="round" />
        <rect x="27" y="39" width="10" height="9" rx="4" fill="${skin}" />
        <circle cx="32" cy="28" r="13" fill="${skin}" />
        ${hasCap
          ? `<path d="M18 25 C18 14, 46 14, 46 25 Z" fill="${jersey}" /><path d="M17 24 L49 24" stroke="${trim}" stroke-width="3" stroke-linecap="round" />`
          : `<path d="M19 25 C19 13, 45 13, 45 25 C41 20, 23 20, 19 25 Z" fill="${hair}" />`
        }
        <circle cx="27" cy="28" r="1.6" fill="#232624" />
        <circle cx="37" cy="28" r="1.6" fill="#232624" />
        ${hasBeard ? `<path d="M21 31 C21 41, 43 41, 43 31 C40 35, 24 35, 21 31 Z" fill="${hair}" opacity="0.88" />` : ``}
        <path d="M28 34 Q32 37 36 34" fill="none" stroke="#8d5524" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    `;
  }

  const TEAM_ABBR = {
    "Gujarat Titans": "GT",
    "Royal Challengers Bengaluru": "RCB",
    "Royal Challengers Bangalore": "RCB",
    "Rajasthan Royals": "RR",
    "Sunrisers Hyderabad": "SRH",
    "Delhi Capitals": "DC",
    "Kolkata Knight Riders": "KKR",
    "Mumbai Indians": "MI",
    "Chennai Super Kings": "CSK",
    "Punjab Kings": "PBKS",
    "Lucknow Super Giants": "LSG",
  };
  function teamAbbr(name) {
    return TEAM_ABBR[name] || (name || "").split(" ").map((w) => w[0]).join("");
  }

  function teamRingColor(team) {
    const t = (team || "").toLowerCase();
    if (t.includes("gujarat")) return "#1b2845";
    if (t.includes("bengaluru")) return "#a61c2e";
    if (t.includes("rajasthan")) return "#e6007e";
    if (t.includes("chennai")) return "#f5b700";
    if (t.includes("hyderabad")) return "#f26522";
    if (t.includes("mumbai")) return "#004ba0";
    if (t.includes("kolkata")) return "#3a225d";
    if (t.includes("delhi")) return "#0078bc";
    if (t.includes("punjab")) return "#d71920";
    if (t.includes("lucknow")) return "#00a6d6";
    return "#f4932a";
  }

  function playerAvatarHtml(name, team) {
    const path = PLAYER_PHOTOS[name];
    if (path) {
      const src = path.startsWith("http") ? path : chrome.runtime.getURL(path);
      const svg = playerAvatarSvg(name, team);
      return `<div class="uc-av-wrap" style="position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;background:#f4f6f9;"><div class="uc-av-fallback" style="display:none;width:100%;height:100%;">${svg}</div><img class="uc-av-img" src="${src}" alt="${name}" style="width:100%;height:100%;object-fit:cover;object-position:top center;border-radius:50%;display:block;" /></div>`;
    }
    return playerAvatarSvg(name, team);
  }

  function findMatchups(playerId, limit = 2) {
    const out = [];
    for (const [key, val] of Object.entries(bundle.matchups || {})) {
      const [bat, bowl] = key.split("||");
      if (bat === playerId && (squadSet.size === 0 || squadSet.has(bowl))) {
        out.push({ opponent: bowl, ...val });
      } else if (bowl === playerId && (squadSet.size === 0 || squadSet.has(bat))) {
        out.push({ opponent: bat, ...val });
      }
    }
    return out.sort((a, b) => b.balls - a.balls).slice(0, limit);
  }

  function setMatchIndex(idx) {
    matchIdx = Math.max(0, Math.min(allMatches.length - 1, idx));
    match = allMatches[matchIdx];
    rankings = match ? match.captainRankings : [];
    rankMap = new Map(rankings.map((r) => [r.playerId, r]));
    squadSet = new Set((match ? match.squad : []).map((s) => s.player));
    activeTab = match?.verdict?.defaultTab || "cap";
    selectedPlayer = match?.verdict?.compareTarget || null;
    autoPickStatus = "";
    matchOpenedAt = performance.now();
    lockedInSec = null;
    const gtList = document.getElementById("gt-list");
    const rcbList = document.getElementById("rcb-list");
    if (gtList && rcbList && match) {
      const contestMetadata = readContestMetadata();
      const renderTeam = (teamName, container) => {
        const players = match.squad.filter((s) => s.team === teamName);
        container.innerHTML = players.map((s) => {
          const importedPlayer = metadataForPlayer(contestMetadata, s);
          const role = importedPlayer?.role || s.role;
          const credits = importedPlayer ? String(importedPlayer.credits) : "";
          const missingRequiredCredit = contestMetadata?.rules && !importedPlayer;
          return `<div class="player-item" data-role="${role}" data-team="${s.team}" data-player-name="${s.player}" data-credits="${credits}"><div class="p-left"><div class="avatar">${initials(s.player)}</div><span class="player-name">${s.player}</span></div><div class="p-left"><span class="role-tag">${role}</span><span class="credit-tag"${credits ? "" : " hidden"}>${credits ? Number(credits).toFixed(1) : ""}</span><button class="pick-btn" type="button" aria-pressed="false"${missingRequiredCredit ? " disabled title=\"Import credits for this player before selecting\"": ""}>+ Pick</button></div></div>`;
        }).join("");
      };
      const bannerTeams = document.querySelector(".match-teams");
      const bannerMeta = document.querySelector(".match-meta");
      if (bannerTeams) bannerTeams.textContent = `${match.team1} vs ${match.team2}`;
      if (bannerMeta) bannerMeta.textContent = `${match.venue} · ${match.date}`;
      const teamCards = document.querySelectorAll(".team-card");
      [match.team1, match.team2].forEach((teamName, index) => {
        const card = teamCards[index];
        if (!card) return;
        card.dataset.team = teamName;
        const identity = card.querySelector(".team-identity");
        if (identity) {
          const mark = identity.querySelector(".team-mark") || document.createElement("span");
          mark.className = "team-mark";
          mark.setAttribute("aria-hidden", "true");
          mark.textContent = teamAbbr(teamName);
          identity.replaceChildren(mark, document.createTextNode(` ${teamName}`));
        }
        const teamSize = card.querySelector(".team-size");
        if (teamSize) {
          const count = teamSize.querySelector("[data-team-count]") || document.createElement("span");
          count.dataset.teamCount = teamName;
          count.textContent = "0";
          const squadSize = match.squad.filter((player) => player.team === teamName).length;
          teamSize.replaceChildren(count, document.createTextNode(` / ${squadSize} players`));
        }
      });
      renderTeam(match.team1, gtList);
      renderTeam(match.team2, rcbList);
      document.querySelectorAll(".pick-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const row = btn.closest(".player-item");
          const selectedCount = document.querySelectorAll(".player-item.selected").length;
          if (!row.classList.contains("selected") && selectedCount >= 11) return;
          row.classList.toggle("selected");
          btn.textContent = row.classList.contains("selected") ? "Picked" : "+ Pick";
          btn.setAttribute("aria-pressed", String(row.classList.contains("selected")));
          const sc = document.getElementById("sel-count");
          if (sc) sc.textContent = document.querySelectorAll(".player-item.selected").length;
          notifyLineupChange();
        });
      });
      const sc = document.getElementById("sel-count");
      if (sc) sc.textContent = "0";
      window.dispatchEvent(new Event("umpires-call:roster-rendered"));
      notifyLineupChange();
    }
    clearInlinePills();
    injectInlinePills();
  }

  // Auto-switch match when navigating inside SPAs (e.g. iplt20.com / cricinfo / cricbuzz)
  let lastUrl = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      const detected = detectMatchIndex();
      if (detected !== matchIdx) {
        setMatchIndex(detected);
        renderDock();
      }
    }
  }, 1200);

  // Also clear old inline pills when switching matches so pills update immediately
  function clearInlinePills() {
    document.querySelectorAll(".uc-inline-pill").forEach((p) => p.remove());
    document.querySelectorAll("[data-uc-injected]").forEach((el) => delete el.dataset.ucInjected);
  }
  const inlineStyle = document.createElement("style");
  inlineStyle.textContent = `
    .uc-inline-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 8px;
      padding: 2px 8px;
      border-radius: 999px;
      font-family: "Inter", system-ui, sans-serif;
      font-size: 10px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      vertical-align: middle;
    }
    .uc-pill-c { background: #f4932a; color: #ffffff; }
    .uc-pill-vc { background: #6faae2; color: #ffffff; }
    .uc-pill-high { background: #eef9ee; color: #2b7a2b; }
    .uc-pill-medium { background: #fff5eb; color: #b9640b; }
    .uc-pill-low { background: #fef2f2; color: #b91c1c; }
    .uc-conf-dot { width: 5px; height: 5px; border-radius: 50%; display: inline-block; }
    .uc-dot-high { background: #5bc65b; }
    .uc-dot-medium { background: #f4932a; }
    .uc-dot-low { background: #ef4444; }
    .uc-pill-c .uc-conf-dot, .uc-pill-vc .uc-conf-dot { background: #ffffff; }
  `;
  document.head.appendChild(inlineStyle);

  function injectInlinePills() {
    const nameEls = document.querySelectorAll(".player-name, a[href*='cricketers'], a[href*='profiles'], a[href*='/players/']");
    nameEls.forEach((el) => {
      if (el.dataset.ucInjected) return;
      const matched = resolvePlayerName(el.textContent);
      if (!matched) return;
      const pk = rankMap.get(matched) || bundle.players[matched];
      if (!pk) return;

      el.dataset.ucInjected = matched;
      const pill = document.createElement("span");
      const rank = pk.rank || 99;
      let cls = `uc-pill-${pk.confidence}`;
      let prefix = "";
      if (rank === 1) {
        cls = "uc-pill-c";
        prefix = "2x C · ";
      } else if (rank === 2) {
        cls = "uc-pill-vc";
        prefix = "1.5x VC · ";
      }
      pill.className = `uc-inline-pill ${cls}`;
      pill.innerHTML = `<span class="uc-conf-dot uc-dot-${pk.confidence}"></span>${prefix}${pk.expectedPoints}`;
      el.insertAdjacentElement("afterend", pill);
    });
  }
  injectInlinePills();
  const observer = new MutationObserver(() => injectInlinePills());
  observer.observe(document.body, { childList: true, subtree: true });

  // 2. Closed Shadow DOM — Clean Hover Card + Airy 3-Tab Co-Pilot
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.pointerEvents = "none";
  host.style.zIndex = "2147483647";
  document.body.appendChild(host);

  const testPage = window.location.hostname === "127.0.0.1" &&
    new URLSearchParams(window.location.search).get("uc-e2e") === "1";
  const shadow = host.attachShadow({ mode: testPage ? "open" : "closed" });
  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; }
    .popover {
      position: fixed;
      width: 296px;
      background: #ffffff;
      color: #353534;
      border: 1px solid #e6ebf1;
      border-top: 3px solid #f4932a;
      border-radius: 12px;
      padding: 13px 14px;
      box-shadow: 0 20px 44px rgba(30, 41, 59, 0.14);
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.14s ease, transform 0.14s ease;
    }
    .popover.visible { opacity: 1; transform: translateY(0); }
    .pop-hdr { display: flex; justify-content: space-between; align-items: flex-start; }
    .pop-name { font-size: 14px; font-weight: 800; color: #353534; }
    .pop-meta { font-size: 10px; color: #7a8086; margin-top: 2px; }
    .pop-big { font-size: 19px; font-weight: 800; color: #f4932a; text-align: right; line-height: 1; }
    .pop-range { font-size: 10px; color: #7a8086; text-align: right; margin-top: 3px; }
    .bar-wrap { position: relative; height: 5px; background: #eef2f6; border-radius: 4px; margin: 9px 0 10px; }
    .bar-range { position: absolute; height: 100%; background: linear-gradient(90deg, #6faae2, #5bc65b); border-radius: 4px; }
    .bar-point { position: absolute; width: 7px; height: 11px; top: -3px; background: #f4932a; border: 2px solid #ffffff; border-radius: 3px; transform: translateX(-50%); }
    .mu-mini { border-top: 1px solid #f1f5f9; padding-top: 8px; font-size: 10.5px; }
    .mu-line { display: flex; justify-content: space-between; padding: 3px 0; color: #353534; }
    .badge { padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; text-transform: uppercase; }
    .high { background: #eef9ee; color: #2b7a2b; }
    .medium { background: #fff5eb; color: #b9640b; }
    .low { background: #fef2f2; color: #b91c1c; }
    .phase-tag { font-size: 8.5px; font-weight: 800; background: #eef2f6; color: #64748b; padding: 1px 5px; border-radius: 3px; margin-left: 3px; }

    /* Minimal Luxury Dock */
    .dock {
      position: fixed;
      bottom: 18px;
      right: 18px;
      width: 332px;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      background: #ffffff;
      color: #353534;
      border: 1px solid #e6ebf1;
      border-radius: 16px;
      box-shadow: 0 22px 50px rgba(30, 41, 59, 0.14);
      overflow: auto;
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: auto;
    }
    .dock.dragging { transition: none; }
    .hdr {
      display: flex; justify-content: space-between; align-items: center;
      padding: 11px 14px; border-bottom: 1px solid #f1f5f9;
      cursor: grab; touch-action: none; user-select: none;
    }
    .dock.dragging .hdr { cursor: grabbing; }
    .brand { display: flex; align-items: center; gap: 7px; font-weight: 800; font-size: 12px; letter-spacing: 0.3px; }
    .logo-dot { width: 9px; height: 9px; border-radius: 50%; background: #f4932a; }
    .hdr-right { display: flex; align-items: center; gap: 6px; cursor: default; }
    .match-sel {
      border: 1px solid #e2e8f0; border-radius: 999px; padding: 3px 8px;
      font-size: 10px; font-weight: 700; color: #353534; background: #f8fafc; max-width: 145px;
    }
    .min-btn {
      background: #f8fafc; color: #7a8086; border: 1px solid #e2e8f0;
      border-radius: 999px; width: 24px; height: 24px; cursor: pointer; font-size: 12px; font-weight: 700;
      display: flex; align-items: center; justify-content: center;
    }
    .min-btn:hover { color: #f4932a; border-color: #f4932a; }

    .hero { text-align: center; padding: 13px 15px 12px; }
    .verdict-card {
      margin: 0 auto 12px;
      padding: 10px 12px;
      border-radius: 12px;
      text-align: left;
      background: #1f2421;
      color: #ffffff;
      box-shadow: 0 10px 24px rgba(31, 36, 33, 0.18);
      position: relative;
      overflow: hidden;
    }
    .verdict-card::before {
      content: "";
      position: absolute;
      left: 0; top: 0; bottom: 0;
      width: 4px;
    }
    .verdict-card.clear_lock::before { background: #5bc65b; }
    .verdict-card.slight_edge::before { background: #f4932a; }
    .verdict-card.coin_flip::before { background: #6faae2; }
    .v-top {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 6px;
    }
    .v-pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 8px; border-radius: 999px;
      font-size: 9px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase;
    }
    .v-pill.clear_lock { background: #5bc65b; color: #0e2412; }
    .v-pill.slight_edge { background: #f4932a; color: #ffffff; }
    .v-pill.coin_flip { background: #6faae2; color: #0f253a; }
    .v-edge {
      font-size: 11px; font-weight: 800; color: #f8fafc;
      font-variant-numeric: tabular-nums;
    }
    .v-headline { font-size: 13px; font-weight: 800; color: #ffffff; line-height: 1.25; letter-spacing: -0.2px; }
    .v-bar {
      display: flex; height: 5px; border-radius: 999px; overflow: hidden;
      background: rgba(255, 255, 255, 0.14); margin: 7px 0 6px; gap: 2px;
    }
    .v-bar-1 { background: #f4932a; border-radius: 999px; }
    .verdict-card.clear_lock .v-bar-1 { background: #5bc65b; }
    .v-bar-2 { background: #6faae2; border-radius: 999px; opacity: 0.85; }
    .v-foot {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 9.5px; color: #cbd5e1;
    }
    .pair { display: flex; justify-content: center; gap: 28px; margin-bottom: 12px; }
    .av-wrap { text-align: center; }
    .av {
      width: 52px; height: 52px; border-radius: 50%; margin: 0 auto 6px;
      position: relative; box-shadow: 0 8px 18px rgba(30,41,59,0.12);
    }
    .av-tag {
      position: absolute; bottom: -3px; right: -5px; background: #353534; color: #fff;
      font-size: 8.5px; font-weight: 800; padding: 2px 6px; border-radius: 999px; border: 2px solid #fff;
    }
    .av-tag.c { background: #f4932a; }
    .av-tag.vc { background: #6faae2; }
    .av-name { font-size: 12px; font-weight: 800; color: #353534; }
    .av-pts { font-size: 10.5px; color: #7a8086; margin-top: 1px; }

    .brief-pill {
      display: inline-flex; align-items: center; gap: 6px;
      background: #f8fafc; border: 1px solid #edf0f4; border-radius: 999px;
      padding: 5px 12px; font-size: 10.5px; font-weight: 700; color: #525860; cursor: pointer;
    }
    .brief-pill:hover { border-color: #f4932a; color: #f4932a; }
    .brief-pill.primary {
      background: #f4932a; border-color: #f4932a; color: #ffffff;
    }
    .brief-pill.primary:hover { background: #e0821f; color: #ffffff; }
    .v-jump {
      background: none; border: none; padding: 0; font-size: 9.5px; font-weight: 800;
      color: #f4932a; text-decoration: none; cursor: pointer;
    }
    .v-jump:hover { text-decoration: underline; }

    .orange-strip {
      background: #f4932a;
      color: #ffffff;
      padding: 9px 14px;
      display: flex;
      justify-content: space-around;
      align-items: center;
      text-align: center;
    }
    .os-item strong { display: block; font-size: 13px; font-weight: 800; line-height: 1.1; }
    .os-item span { font-size: 9px; opacity: 0.9; font-weight: 600; }

    .tabs { display: flex; justify-content: center; gap: 6px; padding: 10px 14px 4px; }
    .tab {
      padding: 5px 12px; border-radius: 999px; font-size: 11px; font-weight: 700;
      color: #7a8086; background: #f8fafc; cursor: pointer;
    }
    .tab.active { background: #353534; color: #ffffff; }
    .flow-track { height: 2px; background: #eef2f6; width: 100%; }
    .flow-fill { height: 100%; background: #f4932a; transition: width 0.2s ease; }

    .body { padding: 8px 16px 14px; max-height: 175px; overflow-y: auto; }
    .pick-line { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 11.5px; }
    .pick-line:last-child { border-bottom: none; }
    .why-select {
      width: 100%; padding: 6px 9px; border-radius: 8px; border: 1px solid #e2e8f0;
      font-size: 11px; font-weight: 600; color: #353534; margin-bottom: 9px; background: #f8fafc;
    }
    .split-why { display: flex; gap: 12px; align-items: center; }
    .donut {
      width: 48px; height: 48px; flex-shrink: 0; border-radius: 50%;
      background: conic-gradient(#f4932a 0deg 235deg, #6faae2 235deg 360deg);
      display: flex; align-items: center; justify-content: center;
    }
    .donut-in {
      width: 34px; height: 34px; border-radius: 50%; background: #fff;
      display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; color: #353534;
    }
    .why-copy { font-size: 11px; color: #525860; line-height: 1.45; }
    .action-btn {
      width: 100%; margin-top: 8px; padding: 7px 10px; border-radius: 8px;
      border: 1px solid #f4932a; background: #fff5eb; color: #b9640b;
      font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .action-btn:hover { background: #f4932a; color: #ffffff; }
    .auto-pick-status {
      margin-top: 8px;
      padding: 7px 9px;
      border: 1px solid #dcebe0;
      border-radius: 7px;
      background: #f1f8f2;
      color: #356846;
      font-size: 10px;
      line-height: 1.4;
    }
    .mode-strip {
      display: inline-flex; background: #f1f5f9; border-radius: 999px;
      padding: 2px; gap: 2px; margin-bottom: 10px;
    }
    .mode-btn {
      border: none; background: transparent; padding: 3px 10px; border-radius: 999px;
      font-size: 9.5px; font-weight: 700; color: #64748b; cursor: pointer;
    }
    .mode-btn.active {
      background: #ffffff; color: #1f2421; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
    }
    .verified-note {
      margin-top: 8px; padding: 6px 8px; border-radius: 7px;
      background: #f8fafc; border: 1px solid #edf0f4;
      font-size: 9.5px; color: #525860; line-height: 1.4;
    }
    .v-check { color: #2b7a2b; font-weight: 800; }
  `;
  shadow.appendChild(style);

  const popover = document.createElement("div");
  popover.className = "popover";
  shadow.appendChild(popover);

  const dock = document.createElement("div");
  dock.className = "dock";
  shadow.appendChild(dock);

  let dockPosition = null;
  let dockWasDragged = false;
  let dragPointerId = null;
  let dragOffset = { x: 0, y: 0 };

  function clampDockPosition(x, y) {
    const min = 8;
    const maxX = Math.max(min, window.innerWidth - dock.offsetWidth - min);
    const maxY = Math.max(min, window.innerHeight - dock.offsetHeight - min);
    return {
      x: Math.min(maxX, Math.max(min, x)),
      y: Math.min(maxY, Math.max(min, y)),
    };
  }

  function applyDockPosition() {
    if (!dockPosition) return;
    dockPosition = clampDockPosition(dockPosition.x, dockPosition.y);
    dock.style.left = `${dockPosition.x}px`;
    dock.style.top = `${dockPosition.y}px`;
    dock.style.right = "auto";
    dock.style.bottom = "auto";
  }

  function saveDockPosition() {
    if (!dockPosition) return;
    chrome.storage.local.set({ dockPosition }, () => {
      if (chrome.runtime.lastError) {
        console.warn("[Umpire's Call] Could not save dock position:", chrome.runtime.lastError.message);
      }
    });
  }

  chrome.storage.local.get("dockPosition", (items) => {
    if (chrome.runtime.lastError) {
      console.warn("[Umpire's Call] Could not restore dock position:", chrome.runtime.lastError.message);
      return;
    }
    const saved = items && items.dockPosition;
    if (
      dragPointerId !== null ||
      dockWasDragged ||
      !saved ||
      !Number.isFinite(saved.x) ||
      !Number.isFinite(saved.y)
    ) {
      return;
    }
    dockPosition = saved;
    applyDockPosition();
  });

  dock.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.target.closest(".hdr") || event.target.closest(".hdr-right")) return;
    const rect = dock.getBoundingClientRect();
    dragPointerId = event.pointerId;
    dragOffset = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    dock.classList.add("dragging");
    dock.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  dock.addEventListener("pointermove", (event) => {
    if (event.pointerId !== dragPointerId) return;
    dockWasDragged = true;
    dockPosition = clampDockPosition(event.clientX - dragOffset.x, event.clientY - dragOffset.y);
    applyDockPosition();
  });

  function finishDockDrag(event) {
    if (event.pointerId !== dragPointerId) return;
    dragPointerId = null;
    dock.classList.remove("dragging");
    saveDockPosition();
  }

  dock.addEventListener("pointerup", finishDockDrag);
  dock.addEventListener("pointercancel", finishDockDrag);
  window.addEventListener("resize", () => {
    if (!dockPosition) return;
    const previousPosition = { ...dockPosition };
    applyDockPosition();
    if (dockPosition.x !== previousPosition.x || dockPosition.y !== previousPosition.y) {
      saveDockPosition();
    }
  });

  let activeTab = match?.verdict?.defaultTab || "cap";
  let selectedPlayer = match?.verdict?.compareTarget || null;
  let riskMode = "balanced";
  let autoPickStatus = "";
  let autoPickInProgress = false;
  let collapsed = false;
  let matchOpenedAt = performance.now();
  let lockedInSec = null;

  function scoreForMode(pk, mode) {
    if (mode === "safe") return pk.low;
    if (mode === "upside") return pk.high;
    return pk.expectedPoints;
  }

  function getRankedForMode() {
    if (riskMode === "balanced") return rankings;
    return [...rankings].sort((a, b) => scoreForMode(b, riskMode) - scoreForMode(a, riskMode));
  }

  function getVerdictForMode(modeRanked) {
    if (riskMode === "balanced" && match?.verdict) return match.verdict;
    if (modeRanked.length < 2) return match?.verdict;
    const top = modeRanked[0];
    const ru = modeRanked[1];
    const topS = scoreForMode(top, riskMode);
    const ruS = scoreForMode(ru, riskMode);
    const edge = Number((topS - ruS).toFixed(1));
    const metricLbl = riskMode === "safe" ? "Floor" : "Ceiling";
    let status = "coin_flip";
    let label = "Close Call";
    let ctaLabel = "Copy 60s Call";
    if (edge >= 6.0 && top.confidence === "high") {
      status = "clear_lock";
      label = "Clear Lock";
      ctaLabel = "Lock & Copy";
    } else if (edge >= 2.5) {
      status = "slight_edge";
      label = "Slight Edge";
    }
    return {
      status,
      label,
      headline: status === "clear_lock" ? `Start ${top.playerId} (2x C)` : `${top.playerId} vs ${ru.playerId}`,
      edgePts: edge,
      confidence: top.confidence,
      reason: `${metricLbl} · ${topS} vs ${ruS} pts`,
      compareTarget: ru.playerId,
      ctaLabel,
    };
  }

  const bt = bundle.backtest?.strategies;
  const btModel = bt?.umpire_model?.meanCaptainPoints ?? 67.64;
  const btSeason = bt?.season_avg?.meanCaptainPoints ?? 62.70;
  const insightReg = bundle.insight?.regressed_pct ?? 92.6;

  function getPickedPlayers() {
    const picked = [];
    document.querySelectorAll(".player-item.selected").forEach((row) => {
      const nm = row.querySelector(".player-name")?.dataset?.ucInjected || resolvePlayerName(row.querySelector(".player-name")?.textContent);
      if (nm && squadSet.has(nm) && (rankMap.has(nm) || bundle.players[nm])) {
        picked.push(rankMap.get(nm) || { playerId: nm, ...bundle.players[nm] });
      }
    });
    return picked.sort((a, b) => scoreForMode(b, riskMode) - scoreForMode(a, riskMode));
  }

  function findOptimalXI() {
    const defaultRoleLimits = {
      WK: { min: 1, max: 4 },
      BAT: { min: 3, max: 6 },
      AR: { min: 1, max: 4 },
      BWL: { min: 3, max: 6 },
    };
    const contestMetadata = readContestMetadata();
    if (contestMetadata?.error) return { error: contestMetadata.error };
    const contestRules = contestMetadata?.rules;
    const roleLimits = contestRules?.roles || defaultRoleLimits;
    const maxPlayersPerTeam = contestRules?.maxPlayersPerTeam || 7;
    const creditCap = contestRules?.creditCap ?? null;
    const roles = Object.keys(roleLimits);
    const squad = match?.squad || [];
    if (creditCap !== null && squad.some((player) => !metadataForPlayer(contestMetadata, player))) {
      return { error: "Imported credits do not cover this full match squad. Import a complete roster for the selected fixture." };
    }
    const candidates = squad
      .map((s) => {
        const ranking = rankMap.get(s.player) || bundle.players[s.player];
        const value = ranking ? Number(scoreForMode(ranking, riskMode)) : NaN;
        const importedPlayer = metadataForPlayer(contestMetadata, s);
        const role = importedPlayer?.role || s.role;
        const credits = importedPlayer?.credits ?? null;
        if (!roles.includes(role) || !Number.isFinite(value)) return null;
        return { playerId: s.player, role, team: s.team, value, credits };
      })
      .filter(Boolean)
      .sort((a, b) => b.value - a.value);

    if (candidates.length < 11) return null;
    const availableRoles = Object.fromEntries(roles.map((role) => [
      role,
      candidates.filter((candidate) => candidate.role === role).length,
    ]));
    const unavailableRoles = contestRules
      ? roles.filter((role) => availableRoles[role] < roleLimits[role].min)
      : [];
    if (unavailableRoles.length) {
      return { error: "Imported roster cannot meet the required minimum for " + unavailableRoles.join(", ") + "." };
    }
    const relaxedRoles = roles.filter((role) => availableRoles[role] < roleLimits[role].min);
    const searchRoleLimits = Object.fromEntries(roles.map((role) => [
      role,
      { ...roleLimits[role], min: Math.min(roleLimits[role].min, availableRoles[role]) },
    ]));

    const suffixRoles = Array(candidates.length + 1);
    const suffixValues = Array.from({ length: candidates.length + 1 }, () => Array(12).fill(-Infinity));
    suffixRoles[candidates.length] = Object.fromEntries(roles.map((role) => [role, 0]));
    suffixValues[candidates.length][0] = 0;
    for (let i = candidates.length - 1; i >= 0; i--) {
      suffixRoles[i] = { ...suffixRoles[i + 1] };
      suffixRoles[i][candidates[i].role] += 1;
      suffixValues[i][0] = 0;
      for (let count = 1; count <= 11; count++) {
        suffixValues[i][count] = Math.max(
          suffixValues[i + 1][count],
          candidates[i].value + suffixValues[i + 1][count - 1],
        );
      }
    }

    const chosen = [];
    const roleCounts = Object.fromEntries(roles.map((role) => [role, 0]));
    const teamCounts = new Map();
    let bestScore = -Infinity;
    let bestPlayers = null;
    let bestCredits = null;

    function search(index, total, captainValue, viceCaptainValue, creditsUsed) {
      const slots = 11 - chosen.length;
      if (slots === 0) {
        if (roles.some((role) => roleCounts[role] < searchRoleLimits[role].min)) return;
        const score = total + captainValue + viceCaptainValue * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestPlayers = chosen.map((player) => player.playerId);
          bestCredits = creditsUsed;
        }
        return;
      }
      if (candidates.length - index < slots) return;

      let roleDeficit = 0;
      for (const role of roles) {
        if (roleCounts[role] + suffixRoles[index][role] < searchRoleLimits[role].min) return;
        roleDeficit += Math.max(0, searchRoleLimits[role].min - roleCounts[role]);
      }
      if (roleDeficit > slots) return;

      let upperCaptain = captainValue;
      let upperViceCaptain = viceCaptainValue;
      for (let i = index; i < Math.min(index + slots, index + 2); i++) {
        const value = candidates[i].value;
        if (value > upperCaptain) {
          upperViceCaptain = upperCaptain;
          upperCaptain = value;
        } else if (value > upperViceCaptain) {
          upperViceCaptain = value;
        }
      }
      const optimisticScore =
        total + suffixValues[index][slots] + upperCaptain + upperViceCaptain * 0.5;
      if (optimisticScore <= bestScore) return;

      const player = candidates[index];
      const teamCount = teamCounts.get(player.team) || 0;
      if (
        roleCounts[player.role] < searchRoleLimits[player.role].max &&
        teamCount < maxPlayersPerTeam &&
        (creditCap === null || creditsUsed + player.credits <= creditCap)
      ) {
        chosen.push(player);
        roleCounts[player.role] += 1;
        teamCounts.set(player.team, teamCount + 1);
        search(
          index + 1,
          total + player.value,
          Math.max(captainValue, player.value),
          Math.max(viceCaptainValue, Math.min(captainValue, player.value)),
          creditsUsed + (player.credits || 0),
        );
        chosen.pop();
        roleCounts[player.role] -= 1;
        if (teamCount === 0) teamCounts.delete(player.team);
        else teamCounts.set(player.team, teamCount);
      }
      search(index + 1, total, captainValue, viceCaptainValue, creditsUsed);
    }

    search(0, 0, -Infinity, -Infinity, 0);
    return bestPlayers ? { playerIds: bestPlayers, relaxedRoles, creditsUsed: bestCredits, creditCap } : null;
  }

  function showPopover(playerId, rect) {
    const p = bundle.players[playerId];
    if (!p) return;
    const pk = rankMap.get(playerId) || p;
    const mus = findMatchups(playerId, 2);
    const leftPct = Math.min(95, Math.max(0, (pk.low / 135) * 100));
    const widthPct = Math.min(100 - leftPct, Math.max(6, ((pk.high - pk.low) / 135) * 100));
    const ptPct = Math.min(98, Math.max(2, (pk.expectedPoints / 135) * 100));

    const actualLine = pk.actualPoints !== undefined
      ? `<div style="font-size:9.5px;color:#2b7a2b;font-weight:700;text-align:right;margin-top:2px">Actual: ${pk.actualPoints} pts</div>`
      : ``;

    popover.innerHTML = `
      <div class="pop-hdr">
        <div>
          <div class="pop-name">${p.id}</div>
          <div class="pop-meta">${p.role} · ${p.team} <span class="badge ${pk.confidence}">${pk.confidence}</span></div>
        </div>
        <div>
          <div class="pop-big">${pk.expectedPoints}</div>
          <div class="pop-range">[${pk.low}–${pk.high} pts]</div>
          ${actualLine}
        </div>
      </div>
      <div class="bar-wrap">
        <div class="bar-range" style="left:${leftPct}%;width:${widthPct}%"></div>
        <div class="bar-point" style="left:${ptPct}%"></div>
      </div>
      <div class="mu-mini">
        ${mus.length ? mus.map(m => `
          <div class="mu-line">
            <span>${m.opponent} <span class="phase-tag">${m.phase || "MID"}</span> (${m.balls}b)</span>
            <span><strong style="color:#f4932a">SR ${m.shrunkSR}</strong> <span class="badge ${m.confidence}">${m.confidence}</span></span>
          </div>
        `).join("") : `<div style="color:#7a8086">No head-to-head sample ≥6 balls in squad.</div>`}
      </div>
    `;

    const popW = 296;
    let left = rect.right + 12;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, rect.left - popW - 12);
    }
    const top = Math.min(window.innerHeight - 190, Math.max(12, rect.top - 8));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.classList.add("visible");
  }

  function hidePopover() {
    popover.classList.remove("visible");
  }

  function renderWhyNot(playerId, modeRanked) {
    const list = modeRanked || rankings;
    if (!list.length) return `<div class="why-copy">No match rankings loaded.</div>`;
    const top = list[0];
    const target = list.find(r => r.playerId === playerId) || list[2] || list[1];
    const modeLbl = riskMode === "safe" ? "floor" : riskMode === "upside" ? "ceiling" : "pts";
    const selectHtml = `
      <select class="why-select" id="why-select">
        ${list.slice(1, 10).map((r, i) => `
          <option value="${r.playerId}" ${target && r.playerId === target.playerId ? "selected" : ""}>
            #1 ${top.playerId} vs #${i + 2} ${r.playerId} (${scoreForMode(r, riskMode)} ${modeLbl})
          </option>
        `).join("")}
      </select>
    `;
    const briefTxt = match?.captainsBrief?.text;
    const groundedNote = briefTxt
      ? `<div class="verified-note"><span class="v-check">✓ Grounded AI</span> — ${briefTxt.split(". ")[0]}.</div>`
      : ``;
    if (!target || target.playerId === top.playerId) {
      return `${selectHtml}<div class="why-copy"><strong>${top.playerId}</strong> leads at <strong>${scoreForMode(top, riskMode)} ${modeLbl}</strong>.</div>${groundedNote}`;
    }
    const gap = (scoreForMode(top, riskMode) - scoreForMode(target, riskMode)).toFixed(1);
    const tDrv = Object.fromEntries(top.drivers.map(d => [d.label, d.value]));
    const mDrv = Object.fromEntries(target.drivers.map(d => [d.label, d.value]));
    const diffs = Object.keys(tDrv)
      .filter(k => Math.abs((tDrv[k] || 0) - (mDrv[k] || 0)) >= 1.0)
      .map(k => `${k}: <strong>${tDrv[k]}</strong> vs ${mDrv[k]}`);
    return `
      ${selectHtml}
      <div class="split-why">
        <div class="donut"><div class="donut-in">-${gap}</div></div>
        <div class="why-copy">
          <strong>${target.playerId}</strong> trails by <strong>${gap} ${modeLbl}</strong>.
          <div style="margin-top:3px;font-size:10px;color:#7a8086">${diffs.length ? diffs.join(" · ") : "Lower composite score"}</div>
        </div>
      </div>
      ${groundedNote}
    `;
  }

  function renderRateMyXI() {
    const picked = getPickedPlayers();
    const autoBtn = `<button class="action-btn" id="auto-pick-btn">⚡ Auto-Pick Optimal XI</button>`;
    const statusHtml = autoPickStatus
      ? `<div class="auto-pick-status" role="status">${autoPickStatus}</div>`
      : "";
    if (picked.length === 0) {
      return `<div class="why-copy">Pick players on the page or auto-fill the highest-scoring valid XI.</div>${statusHtml}${autoBtn}`;
    }
    const modeNote = riskMode === "safe" ? "floor" : riskMode === "upside" ? "ceiling" : "expected";
    const points = (player) => scoreForMode(player, riskMode);
    const baseSum = picked.reduce((acc, player) => acc + points(player), 0);
    const total = (baseSum + points(picked[0]) + (picked[1] ? points(picked[1]) * 0.5 : 0)).toFixed(1);
    return `
      <div class="pick-line"><span><strong>My XI (${picked.length}/11)</strong> <span style="color:#7a8086">(${modeNote})</span></span><strong style="color:#f4932a;font-size:14px">${total} pts</strong></div>
      <div class="pick-line"><span>Best 2x C: <strong>${picked[0].playerId}</strong></span><span>${(points(picked[0]) * 2).toFixed(1)}</span></div>
      ${picked[1] ? `<div class="pick-line"><span>Best 1.5x VC: <strong>${picked[1].playerId}</strong></span><span>${(points(picked[1]) * 1.5).toFixed(1)}</span></div>` : ""}
      ${statusHtml}
      ${autoBtn}
    `;
  }

  function renderDock() {
    const modeRanked = getRankedForMode();
    const top5 = modeRanked.slice(0, 5);
    const cap1 = top5[0];
    const cap2 = top5[1];

    let bodyHtml = "";
    if (activeTab === "cap") {
      bodyHtml = top5.slice(2).map((pk, idx) => `
        <div class="pick-line">
          <span><strong>#${idx + 3} ${pk.playerId}</strong> <span class="badge ${pk.confidence}">${pk.confidence}</span></span>
          <span><strong style="color:#f4932a">${scoreForMode(pk, riskMode)}</strong> <span style="color:#7a8086">[${pk.low}–${pk.high}]</span></span>
        </div>
      `).join("");
    } else if (activeTab === "why") {
      bodyHtml = renderWhyNot(selectedPlayer, modeRanked);
    } else {
      bodyHtml = renderRateMyXI();
    }

    const vp = match?.venueProfile;
    const venueMicro = vp
      ? `<div style="font-size:10px;color:#7a8086;margin-bottom:9px">${match.venue.split(",")[0]} · ${vp.bias} (${vp.batSharePct}% bat · ${Math.round(vp.avgMatchPts)} pts/m)</div>`
      : ``;

    const v = getVerdictForMode(modeRanked);
    const pillText = v?.status === "clear_lock" ? "LOCK IT" : v?.status === "slight_edge" ? "SLIGHT EDGE" : "CLOSE CALL";
    const rightTag = lockedInSec !== null
      ? `✓ Locked in ${lockedInSec}s`
      : (v?.edgePts !== undefined ? `+${v.edgePts} pts edge` : "60s Call");
    const c1Score = cap1 ? scoreForMode(cap1, riskMode) : 1;
    const c2Score = cap2 ? scoreForMode(cap2, riskMode) : 1;
    const c1Share = (cap1 && cap2)
      ? Math.min(78, Math.max(50, Math.round((c1Score / Math.max(1, c1Score + c2Score)) * 100) + Math.min(18, Math.round((v?.edgePts || 0) * 1.1))))
      : 55;
    const c2Share = 100 - c1Share;
    const modeNote = riskMode === "safe" ? "Floor" : riskMode === "upside" ? "Ceiling" : "pts";
    const footRight = (v?.status === "slight_edge" && v.compareTarget)
      ? `<button class="v-jump" id="v-jump-btn">Compare #2 →</button>`
      : (v?.status === "coin_flip" ? `Check Why Not? ↓` : `60s Verdict`);
    const shortHeadline = (cap1 && cap2)
      ? (v?.status === "clear_lock" ? `Start ${cap1.playerId} (2x C)` : `${cap1.playerId} vs ${cap2.playerId}`)
      : (v?.headline || "");
    const verdictHtml = v ? `
      <div class="verdict-card ${v.status}">
        <div class="v-top">
          <span class="v-pill ${v.status}">${pillText}</span>
          <span class="v-edge">${rightTag}</span>
        </div>
        <div class="v-headline">${shortHeadline}</div>
        <div class="v-bar">
          <div class="v-bar-1" style="width:${c1Share}%"></div>
          <div class="v-bar-2" style="width:${c2Share}%"></div>
        </div>
        <div class="v-foot">
          <span>${v.reason || ""}</span>
          <span>${footRight}</span>
        </div>
      </div>
    ` : ``;
    const flowPct = activeTab === "cap" ? 33 : activeTab === "why" ? 66 : 100;
    const isClearLock = v?.status === "clear_lock";
    const ctaText = lockedInSec !== null
      ? `✓ Locked in ${lockedInSec}s`
      : `↗ ${v?.ctaLabel || "Copy 60s Call"}`;

    const iconUrl = chrome.runtime.getURL("assets/brand/umpires-call-icon-32.png");
    dock.innerHTML = `
      <div class="hdr" title="Drag this header to move the panel">
        <div class="brand"><img src="${iconUrl}" alt="" style="width:18px;height:18px;border-radius:4px;display:block" />UMPIRE'S CALL</div>
        <div class="hdr-right">
          <select class="match-sel" id="match-sel">
            ${allMatches.map((m, i) => `<option value="${i}" ${i === matchIdx ? "selected" : ""}>${m.date.slice(5)} · ${teamAbbr(m.team1)} v ${teamAbbr(m.team2)}</option>`).join("")}
          </select>
          <button class="min-btn" id="toggle-btn" title="${collapsed ? "Expand" : "Minimize"}">${collapsed ? "+" : "–"}</button>
        </div>
      </div>
      ${collapsed ? "" : `
        <div class="flow-track"><div class="flow-fill" style="width:${flowPct}%"></div></div>
        <div class="hero">
          ${venueMicro}
          ${verdictHtml}
          <div class="mode-strip" role="group" aria-label="Risk Mode">
            <button class="mode-btn ${riskMode === "safe" ? "active" : ""}" data-mode="safe" title="Small leagues: rank by floor (low bound)">Safe</button>
            <button class="mode-btn ${riskMode === "balanced" ? "active" : ""}" data-mode="balanced" title="Rank by expected points">Balanced</button>
            <button class="mode-btn ${riskMode === "upside" ? "active" : ""}" data-mode="upside" title="Grand League: rank by ceiling (high bound)">Upside</button>
          </div>
          ${cap1 && cap2 ? `
            <div class="pair">
              <div class="av-wrap">
                <div class="av" style="padding:2px;background:${teamRingColor(cap1.team)}">${playerAvatarHtml(cap1.playerId, cap1.team)}<span class="av-tag c">2x C</span></div>
                <div class="av-name">${cap1.playerId}</div>
                <div class="av-pts">${c1Score} ${modeNote}</div>
                ${cap1.actualPoints !== undefined ? `<div style="font-size:9.5px;color:#2b7a2b;font-weight:700" title="Actual fantasy points scored in this completed match">Actual: ${cap1.actualPoints} pts</div>` : ""}
              </div>
              <div class="av-wrap">
                <div class="av" style="padding:2px;background:${teamRingColor(cap2.team)}">${playerAvatarHtml(cap2.playerId, cap2.team)}<span class="av-tag vc">1.5x VC</span></div>
                <div class="av-name">${cap2.playerId}</div>
                <div class="av-pts">${c2Score} ${modeNote}</div>
                ${cap2.actualPoints !== undefined ? `<div style="font-size:9.5px;color:#2b7a2b;font-weight:700" title="Actual fantasy points scored in this completed match">Actual: ${cap2.actualPoints} pts</div>` : ""}
              </div>
            </div>
          ` : ""}
          <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap">
            <button class="brief-pill ${isClearLock ? "primary" : ""}" id="share-card-btn">${ctaText}</button>
          </div>
        </div>
        <div class="orange-strip">
          <div class="os-item" title="Mean #1 captain points across 367 IPL matches (2022–2026), strictly pre-match data (136.58 at 2x)"><strong>${btModel}</strong><span>Our Model</span></div>
          <div class="os-item" title="Naive baseline: picking the player with the highest current-season average before each match"><strong>${btSeason}</strong><span>Season Avg</span></div>
          <div class="os-item" title="92.6% of extreme <12-ball matchups (SR ≥180 or ≤80, n=515) regressed toward the batter's baseline later"><strong>${insightReg}%</strong><span>Trap Rate</span></div>
        </div>
        <div class="tabs">
          <div class="tab ${activeTab === "cap" ? "active" : ""}" data-tab="cap">Picks</div>
          <div class="tab ${activeTab === "why" ? "active" : ""}" data-tab="why">Why Not?</div>
          <div class="tab ${activeTab === "xi" ? "active" : ""}" data-tab="xi">My XI</div>
        </div>
        <div class="body">${bodyHtml}</div>
      `}
    `;

    applyDockPosition();

    shadow.querySelectorAll(".uc-av-img").forEach((img) => {
      img.addEventListener("error", () => {
        const fb = img.parentElement?.querySelector(".uc-av-fallback");
        if (fb) fb.style.display = "block";
        img.remove();
      });
    });
    shadow.getElementById("toggle-btn").addEventListener("click", () => {
      collapsed = !collapsed;
      renderDock();
    });
    shadow.querySelectorAll(".tab").forEach(t => {
      t.addEventListener("click", () => {
        activeTab = t.dataset.tab;
        renderDock();
      });
    });
    shadow.querySelectorAll(".mode-btn").forEach(b => {
      b.addEventListener("click", () => {
        riskMode = b.dataset.mode;
        selectedPlayer = null;
        autoPickStatus = "";
        renderDock();
      });
    });
    const whySel = shadow.getElementById("why-select");
    if (whySel) {
      whySel.addEventListener("change", (e) => {
        selectedPlayer = e.target.value;
        renderDock();
      });
    }
    const matchSel = shadow.getElementById("match-sel");
    if (matchSel) {
      matchSel.addEventListener("change", (e) => {
        setMatchIndex(parseInt(e.target.value, 10) || 0);
        renderDock();
      });
    }
    const autoBtn = shadow.getElementById("auto-pick-btn");
    if (autoBtn) {
      autoBtn.addEventListener("click", () => {
        const optimalXI = findOptimalXI();
        if (optimalXI?.error) {
          autoPickStatus = optimalXI.error;
          renderDock();
          return;
        }
        if (!optimalXI) {
          autoPickStatus = "Could not build a valid XI from this match's squad and projections.";
          renderDock();
          return;
        }

        const rowsByPlayer = new Map();
        document.querySelectorAll(".player-item").forEach((row) => {
          const nameNode = row.querySelector(".player-name");
          const playerId = nameNode?.dataset?.ucInjected || resolvePlayerName(nameNode?.textContent);
          if (!playerId) return;
          if (!rowsByPlayer.has(playerId)) rowsByPlayer.set(playerId, []);
          rowsByPlayer.get(playerId).push(row);
        });

        const matchRows = [];
        for (const squadPlayer of match?.squad || []) {
          const rows = rowsByPlayer.get(squadPlayer.player) || [];
          for (const row of rows) {
            if (!matchRows.includes(row)) matchRows.push(row);
          }
        }
        if (matchRows.length < (match?.squad || []).length) {
          autoPickStatus = "This page does not show the full match squad, so a valid XI cannot be applied here.";
          renderDock();
          return;
        }
        const selectedRows = new Set();
        for (const playerId of optimalXI.playerIds) {
          const row = (rowsByPlayer.get(playerId) || []).find((candidate) =>
            matchRows.includes(candidate) && candidate.querySelector(".pick-btn") && !candidate.querySelector(".pick-btn").disabled
          );
          if (!row) {
            autoPickStatus = "This page does not expose compatible pick buttons for the optimal XI. Try the demo roster.";
            renderDock();
            return;
          }
          selectedRows.add(row);
        }

        const canToggleAll = matchRows.every((row) => {
          const button = row.querySelector(".pick-btn");
          return button && !button.disabled;
        });
        if (!canToggleAll) {
          autoPickStatus = "This page does not expose compatible pick buttons for the full squad. Try the demo roster.";
          renderDock();
          return;
        }

        autoPickInProgress = true;
        try {
          matchRows.forEach((row) => {
            if (row.classList.contains("selected") && !selectedRows.has(row)) {
              row.querySelector(".pick-btn").click();
            }
          });
          matchRows.forEach((row) => {
            if (!row.classList.contains("selected") && selectedRows.has(row)) {
              row.querySelector(".pick-btn").click();
            }
          });
        } finally {
          autoPickInProgress = false;
        }

        const appliedCount = Array.from(selectedRows).filter((row) => row.classList.contains("selected")).length;
        if (appliedCount !== 11) {
          autoPickStatus = "The page did not confirm all 11 picks. Check the match roster and try again.";
        } else if (optimalXI.relaxedRoles.length) {
          autoPickStatus = `Picked 11 using ${riskMode} projections. Role minimum relaxed: ${optimalXI.relaxedRoles.join(", ")} unavailable in squad data.`;
        } else {
          const creditNote = optimalXI.creditCap === null
            ? ""
            : ` Credits: ${optimalXI.creditsUsed.toFixed(1)} / ${optimalXI.creditCap}.`;
          autoPickStatus = `Picked 11 using ${riskMode} projections and contest limits.${creditNote}`;
        }
        renderDock();
      });
    }
    const vJumpBtn = shadow.getElementById("v-jump-btn");
    if (vJumpBtn) {
      vJumpBtn.addEventListener("click", () => {
        selectedPlayer = match?.verdict?.compareTarget || null;
        activeTab = "why";
        renderDock();
      });
    }
    const shareBtn = shadow.getElementById("share-card-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", async () => {
        if (!match || !cap1 || !cap2) return;
        const vLine = match.verdict ? `Verdict (${match.verdict.label}): ${match.verdict.headline}\n` : "";
        const card = [
          `🏏 Umpire's Call — ${match.team1} vs ${match.team2} (${match.date})`,
          `${vLine}👑 2x C: ${cap1.playerId} — ${cap1.expectedPoints} pts [${cap1.low}–${cap1.high}]`,
          `🥈 1.5x VC: ${cap2.playerId} — ${cap2.expectedPoints} pts [${cap2.low}–${cap2.high}]`,
          `📊 Backtest: ${btModel} vs ${btSeason} Season Avg · ${insightReg}% Trap Rate`,
        ].join("\n");
        const elapsed = Math.max(1, Math.round((performance.now() - matchOpenedAt) / 1000));
        try {
          await navigator.clipboard.writeText(card);
          lockedInSec = elapsed;
          renderDock();
        } catch {
          shareBtn.textContent = "Copy blocked";
        }
      });
    }
  }

  renderDock();
  window.addEventListener("umpires-call:contest-metadata-changed", () => {
    if (activeTab === "xi") {
      autoPickStatus = "";
      renderDock();
    }
  });

  document.addEventListener("click", (e) => {
    if (autoPickInProgress) return;
    if (e.target.closest && e.target.closest(".player-item")) {
      setTimeout(() => {
        if (activeTab === "xi") {
          autoPickStatus = "";
          renderDock();
        }
      }, 20);
    }
  }, true);

  let activeHover = null;
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el) return;
    const row = el.closest && el.closest(".player-item");
    const nameNode = row ? row.querySelector(".player-name") : el;
    const matched = (nameNode && nameNode.dataset && nameNode.dataset.ucInjected) || resolvePlayerName(nameNode && nameNode.textContent);
    if (matched) {
      activeHover = matched;
      selectedPlayer = matched;
      const anchor = (row || el).getBoundingClientRect();
      showPopover(matched, anchor);
      if (activeTab === "why") renderDock();
    } else if (activeHover && !el.closest(".player-item")) {
      activeHover = null;
      hidePopover();
    }
  });
})();
