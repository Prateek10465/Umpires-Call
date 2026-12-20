/* Umpire's Call Content Script — Editorial Card Dock + Inline Pills + Floating Popover */
(async () => {
  const HOST_ID = "umpires-call-shadow-host";
  if (document.getElementById(HOST_ID)) return;

  let bundle = null;
  try {
    const url = chrome.runtime.getURL("data/copilot_bundle.json");
    const res = await fetch(url);
    bundle = await res.json();
  } catch (err) {
    console.warn("[Umpire's Call] Could not load bundle:", err);
    return;
  }

  const allMatches = bundle.sampleMatches || [];
  let matchIdx = 0;
  let match = allMatches[matchIdx];
  let rankings = match ? match.captainRankings : [];
  let rankMap = new Map(rankings.map((r) => [r.playerId, r]));
  let squadSet = new Set((match ? match.squad : []).map((s) => s.player));
  const playerNames = Object.keys(bundle.players);

  function setMatchIndex(idx) {
    matchIdx = Math.max(0, Math.min(allMatches.length - 1, idx));
    match = allMatches[matchIdx];
    rankings = match ? match.captainRankings : [];
    rankMap = new Map(rankings.map((r) => [r.playerId, r]));
    squadSet = new Set((match ? match.squad : []).map((s) => s.player));
    selectedPlayer = null;
    // Sync mock page squads if present
    const gtList = document.getElementById("gt-list");
    const rcbList = document.getElementById("rcb-list");
    if (gtList && rcbList && match) {
      const renderTeam = (teamName, container) => {
        const players = match.squad.filter((s) => s.team === teamName);
        container.innerHTML = players.map((s) => {
          const av = initials(s.player);
          return `<div class="player-item" data-role="${s.role}"><div class="p-left"><div class="avatar">${av}</div><span class="player-name">${s.player}</span></div><div class="p-left"><span class="role-tag">${s.role}</span><button class="sel-btn">+ Pick</button></div></div>`;
        }).join("");
      };
      const bannerTeams = document.querySelector(".match-teams");
      const bannerMeta = document.querySelector(".match-meta");
      if (bannerTeams) bannerTeams.textContent = `${match.team1} vs ${match.team2}`;
      if (bannerMeta) bannerMeta.textContent = `${match.venue} · ${match.date}`;
      const hdrs = document.querySelectorAll(".team-hdr span:first-child");
      if (hdrs[0]) hdrs[0].textContent = match.team1;
      if (hdrs[1]) hdrs[1].textContent = match.team2;
      renderTeam(match.team1, gtList);
      renderTeam(match.team2, rcbList);
      // Re-bind pick buttons
      document.querySelectorAll(".sel-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const row = btn.closest(".player-item");
          const selectedCount = document.querySelectorAll(".player-item.selected").length;
          if (!row.classList.contains("selected") && selectedCount >= 11) return;
          row.classList.toggle("selected");
          btn.textContent = row.classList.contains("selected") ? "Picked" : "+ Pick";
          const sc = document.getElementById("sel-count");
          if (sc) sc.textContent = document.querySelectorAll(".player-item.selected").length;
        });
      });
      const sc = document.getElementById("sel-count");
      if (sc) sc.textContent = "0";
      injectInlinePills();
    }
  }

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  const PLAYER_PHOTOS = {
    "B Sai Sudharsan": "https://documents.iplt20.com/ipl/IPLHeadshot2025/976.png",
    "Shubman Gill": "https://documents.iplt20.com/ipl/IPLHeadshot2025/62.png",
    "V Kohli": "https://documents.iplt20.com/ipl/IPLHeadshot2025/2.png",
    "K Rabada": "assets/players/kagiso_rabada.jpg",
    "JC Buttler": "assets/players/jos_buttler.jpg",
    "Rashid Khan": "assets/players/rashid_khan.jpg",
    "JR Hazlewood": "assets/players/josh_hazlewood.jpg",
  };

  const aliases = bundle.aliases || {};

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
    // Fallback: match "FirstName LastName" against "F LastName" or "FM LastName"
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

  function playerAvatarHtml(name, team) {
    const path = PLAYER_PHOTOS[name];
    const svg = playerAvatarSvg(name, team);
    if (path) {
      const src = path.startsWith("http") ? path : chrome.runtime.getURL(path);
      return `<div style="position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;">${svg}<img src="${src}" alt="${name}" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top center;border-radius:50%;display:block;" /></div>`;
    }
    return svg;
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
        ${hasBeard
          ? `<path d="M21 31 C21 41, 43 41, 43 31 C40 35, 24 35, 21 31 Z" fill="${hair}" opacity="0.88" />`
          : ``
        }
        <path d="M28 34 Q32 37 36 34" fill="none" stroke="#8d5524" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    `;
  }

  function findMatchups(playerId, limit = 3) {
    const out = [];
    for (const [key, val] of Object.entries(bundle.matchups || {})) {
      const [bat, bowl] = key.split("||");
      if (bat === playerId && (squadSet.size === 0 || squadSet.has(bowl))) {
        out.push({ opponent: bowl, dir: "bat", ...val });
      } else if (bowl === playerId && (squadSet.size === 0 || squadSet.has(bat))) {
        out.push({ opponent: bat, dir: "bowl", ...val });
      }
    }
    return out.sort((a, b) => b.balls - a.balls).slice(0, limit);
  }

  // 1. Inline Pills on the host page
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
      cursor: pointer;
    }
    .uc-pill-c { background: #f4932a; color: #ffffff; box-shadow: 0 2px 8px rgba(244, 147, 42, 0.3); }
    .uc-pill-vc { background: #6faae2; color: #ffffff; }
    .uc-pill-high { background: #eef9ee; color: #2b7a2b; border: 1px solid #bfe8bf; }
    .uc-pill-medium { background: #fff5eb; color: #b9640b; border: 1px solid #fbd2a4; }
    .uc-pill-low { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .uc-conf-dot { width: 5px; height: 5px; border-radius: 50%; display: inline-block; }
    .uc-dot-high { background: #5bc65b; }
    .uc-dot-medium { background: #f4932a; }
    .uc-dot-low { background: #ef4444; }
    .uc-pill-c .uc-conf-dot, .uc-pill-vc .uc-conf-dot { background: #ffffff; }
  `;
  document.head.appendChild(inlineStyle);

  function injectInlinePills() {
    const nameEls = document.querySelectorAll(".player-name, a[href*='cricketers'], a[href*='profiles']");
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
      pill.innerHTML = `<span class="uc-conf-dot uc-dot-${pk.confidence}"></span>${prefix}${pk.expectedPoints} pts`;
      el.insertAdjacentElement("afterend", pill);
    });
  }
  injectInlinePills();
  const observer = new MutationObserver(() => injectInlinePills());
  observer.observe(document.body, { childList: true, subtree: true });

  // 2. Closed Shadow DOM — Editorial Extension Card + Floating Popover
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.pointerEvents = "none";
  host.style.zIndex = "2147483647";
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; }
    .popover {
      position: fixed;
      width: 312px;
      background: #ffffff;
      color: #353534;
      border: 1px solid #e6ebf1;
      border-top: 4px solid #f4932a;
      border-radius: 14px;
      padding: 13px 14px;
      box-shadow: 0 22px 48px rgba(30, 41, 59, 0.16);
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.14s ease, transform 0.14s ease;
    }
    .popover.visible { opacity: 1; transform: translateY(0); }
    .pop-hdr { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px; }
    .pop-name { font-size: 14px; font-weight: 800; color: #353534; }
    .pop-meta { font-size: 10px; color: #7a8086; margin-top: 2px; }
    .pop-pts { text-align: right; }
    .pop-big { font-size: 20px; font-weight: 800; color: #f4932a; line-height: 1; }
    .pop-range { font-size: 10px; color: #7a8086; margin-top: 3px; }
    .bar-wrap { position: relative; height: 6px; background: #eef2f6; border-radius: 4px; margin: 8px 0 9px; }
    .bar-range { position: absolute; height: 100%; background: linear-gradient(90deg, #6faae2, #5bc65b); border-radius: 4px; }
    .bar-point { position: absolute; width: 8px; height: 12px; top: -3px; background: #f4932a; border: 2px solid #ffffff; border-radius: 3px; transform: translateX(-50%); }
    .drv-row {
      display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px;
      font-size: 10.5px; color: #525860; padding: 7px 9px;
      background: #f8fafc; border: 1px solid #edf0f4; border-radius: 8px;
    }
    .mu-mini { margin-top: 8px; border-top: 1px solid #edf0f4; padding-top: 7px; font-size: 10.5px; }
    .mu-line { display: flex; justify-content: space-between; padding: 2.5px 0; color: #353534; }
    .badge { padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; text-transform: uppercase; }
    .high { background: #eef9ee; color: #2b7a2b; }
    .medium { background: #fff5eb; color: #b9640b; }
    .low { background: #fef2f2; color: #b91c1c; }

    /* Editorial Browser-Card Extension Dock */
    .dock {
      position: fixed;
      bottom: 18px;
      right: 18px;
      width: 356px;
      background: #ffffff;
      color: #353534;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      box-shadow: 0 24px 54px rgba(30, 41, 59, 0.18), 0 4px 12px rgba(30, 41, 59, 0.05);
      overflow: hidden;
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: auto;
    }
    .chrome-top {
      background: #e9eff5;
      padding: 7px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .dots { display: flex; gap: 5px; }
    .dots span { width: 7px; height: 7px; border-radius: 50%; background: #c2cdd9; }
    .btn {
      background: #ffffff; color: #353534; border: 1px solid #d5dde6;
      border-radius: 999px; padding: 2px 9px; cursor: pointer; font-size: 10px; font-weight: 700;
    }
    .btn:hover { border-color: #f4932a; color: #f4932a; }
    .nav-strip {
      display: flex; justify-content: space-between; align-items: center;
      padding: 8px 14px; border-bottom: 1px solid #f1f5f9; font-size: 11px;
    }
    .brand { display: flex; align-items: center; gap: 6px; font-weight: 800; color: #353534; }
    .logo-sq { width: 12px; height: 12px; border-radius: 3px; background: #f4932a; display: inline-block; }

    /* Centered Hero inside Extension */
    .hero-sec { text-align: center; padding: 14px 14px 12px; }
    .hero-title { font-size: 15px; font-weight: 800; color: #353534; margin: 0 0 2px; }
    .hero-sub { font-size: 10.5px; color: #7a8086; margin: 0 0 12px; }
    .pair { display: flex; justify-content: center; gap: 22px; margin-bottom: 10px; }
    .av-wrap { text-align: center; }
    .av {
      width: 48px; height: 48px; border-radius: 50%; margin: 0 auto 4px;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-weight: 800; font-size: 14px; position: relative;
    }
    .av-c { background: linear-gradient(135deg, #f4932a, #f5b700); box-shadow: 0 6px 14px rgba(244,147,42,0.32); }
    .av-vc { background: linear-gradient(135deg, #6faae2, #4b8bc8); box-shadow: 0 6px 14px rgba(111,170,226,0.28); }
    .av-tag {
      position: absolute; bottom: -3px; right: -4px; background: #353534; color: #fff;
      font-size: 8px; font-weight: 800; padding: 2px 5px; border-radius: 999px; border: 1.5px solid #fff;
    }
    .av-name { font-size: 11px; font-weight: 700; color: #353534; }
    .av-pts { font-size: 10px; color: #7a8086; }

    .tabs { display: flex; justify-content: center; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
    .tab {
      padding: 4px 9px; border-radius: 999px; font-size: 10px; font-weight: 700;
      color: #7a8086; background: #f4f6f9; cursor: pointer;
    }
    .tab.active { background: #353534; color: #ffffff; }
    .phase-tag {
      display: inline-block; padding: 1px 5px; border-radius: 3px; font-size: 8.5px;
      font-weight: 800; background: #eef2f6; color: #475569; margin-left: 3px;
    }
    .why-select {
      width: 100%; padding: 5px 8px; border-radius: 6px; border: 1px solid #d5dde6;
      font-size: 11px; font-weight: 600; color: #353534; margin-bottom: 8px; background: #f8fafc;
    }
    .xi-summary {
      display: flex; justify-content: space-between; align-items: center;
      padding: 7px 10px; background: #f8fafc; border: 1px solid #edf0f4; border-radius: 8px; margin-bottom: 7px;
    }
    .xi-warn { font-size: 10px; color: #b9640b; background: #fff5eb; padding: 5px 8px; border-radius: 6px; margin-top: 6px; }
    .action-btn {
      width: 100%; margin-top: 7px; padding: 6px 10px; border-radius: 7px;
      border: 1px solid #f4932a; background: #fff5eb; color: #b9640b;
      font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .action-btn:hover { background: #f4932a; color: #ffffff; }
    .brief-card {
      background: #f8fafc; border: 1px solid #edf0f4; border-left: 3px solid #5bc65b;
      border-radius: 8px; padding: 9px 10px; font-size: 11px; line-height: 1.45; color: #353534;
    }
    .grounded-tag {
      display: inline-block; font-size: 9px; font-weight: 800; color: #2b7a2b;
      background: #eef9ee; padding: 1px 6px; border-radius: 4px; margin-bottom: 5px;
    }

    /* Full-Bleed Orange Proof Band inside Extension */
    .orange-band {
      background: linear-gradient(180deg, #f4932a 0%, #f59d30 100%);
      color: #ffffff;
      padding: 12px 14px;
      text-align: center;
    }
    .band-title { font-size: 11px; font-weight: 800; margin-bottom: 6px; }
    .band-kpis { display: flex; justify-content: center; gap: 10px; }
    .bkpi {
      background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.3);
      border-radius: 8px; padding: 5px 10px; flex: 1;
    }
    .bkpi strong { display: block; font-size: 13px; font-weight: 800; }
    .bkpi span { font-size: 9px; opacity: 0.9; }

    /* Bottom Clean White Detail Section */
    .detail-sec { padding: 11px 14px 13px; background: #ffffff; max-height: 185px; overflow-y: auto; }
    .pick-line { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; border-bottom: 1px solid #f1f5f9; font-size: 11px; }
    .pick-line:last-child { border-bottom: none; }
    .split-why { display: flex; gap: 12px; align-items: center; }
    .donut {
      width: 54px; height: 54px; flex-shrink: 0; border-radius: 50%;
      background: conic-gradient(#f4932a 0deg 235deg, #6faae2 235deg 360deg);
      display: flex; align-items: center; justify-content: center;
    }
    .donut-in {
      width: 38px; height: 38px; border-radius: 50%; background: #fff;
      display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; color: #353534;
    }
    .why-copy { font-size: 11px; color: #525860; line-height: 1.45; }
  `;
  shadow.appendChild(style);

  const popover = document.createElement("div");
  popover.className = "popover";
  shadow.appendChild(popover);

  const dock = document.createElement("div");
  dock.className = "dock";
  shadow.appendChild(dock);

  let activeTab = "cap";
  let selectedPlayer = null;
  let collapsed = false;

  const bt = bundle.backtest?.strategies;
  const btModel = bt?.umpire_model?.meanCaptainPoints ?? 67.64;
  const btSeason = bt?.season_avg?.meanCaptainPoints ?? 62.70;
  const btRand = bt?.random?.meanCaptainPoints ?? 53.45;
  const btHit = bt?.umpire_model?.top3HitRatePct ?? 20.16;
  const insightReg = bundle.insight?.regressed_pct ?? 92.6;

  function getPickedPlayers() {
    const picked = [];
    document.querySelectorAll(".player-item.selected").forEach((row) => {
      const nm = row.querySelector(".player-name")?.dataset?.ucInjected || row.querySelector(".player-name")?.textContent?.trim();
      if (nm && (rankMap.has(nm) || bundle.players[nm])) {
        picked.push(rankMap.get(nm) || { playerId: nm, ...bundle.players[nm] });
      }
    });
    return picked.sort((a, b) => b.expectedPoints - a.expectedPoints);
  }

  function showPopover(playerId, rect) {
    const p = bundle.players[playerId];
    if (!p) return;
    const pk = rankMap.get(playerId) || p;
    const mus = findMatchups(playerId, 3);
    const leftPct = Math.min(95, Math.max(0, (pk.low / 135) * 100));
    const widthPct = Math.min(100 - leftPct, Math.max(6, ((pk.high - pk.low) / 135) * 100));
    const ptPct = Math.min(98, Math.max(2, (pk.expectedPoints / 135) * 100));

    popover.innerHTML = `
      <div class="pop-hdr">
        <div>
          <div class="pop-name">${p.id}</div>
          <div class="pop-meta">${p.role} · ${p.team} · <span class="badge ${pk.confidence}">${pk.confidence}</span></div>
        </div>
        <div class="pop-pts">
          <div class="pop-big">${pk.expectedPoints}</div>
          <div class="pop-range">[${pk.low}–${pk.high} pts]</div>
        </div>
      </div>
      <div class="bar-wrap">
        <div class="bar-range" style="left:${leftPct}%;width:${widthPct}%"></div>
        <div class="bar-point" style="left:${ptPct}%"></div>
      </div>
      <div class="drv-row">
        ${pk.drivers.map(d => `<div>${d.label}: <strong style="color:#353534">${d.value}</strong></div>`).join("")}
      </div>
      <div class="mu-mini">
        <div style="color:#7a8086;margin-bottom:3px;font-weight:700">Shrunk Matchups vs Squad</div>
        ${mus.length ? mus.map(m => `
          <div class="mu-line">
            <span>${m.opponent} <span class="phase-tag">${m.phase || "MID"}</span> (${m.balls}b, ${m.dismissals}w)</span>
            <span><strong style="color:#f4932a">SR ${m.shrunkSR}</strong> <span class="badge ${m.confidence}">${m.confidence}</span></span>
          </div>
        `).join("") : `<div style="color:#7a8086">Not enough H2H balls in this match.</div>`}
      </div>
    `;

    const popW = 312;
    let left = rect.right + 12;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, rect.left - popW - 12);
    }
    const top = Math.min(window.innerHeight - 235, Math.max(12, rect.top - 10));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.classList.add("visible");
  }

  function hidePopover() {
    popover.classList.remove("visible");
  }

  function renderWhyNot(playerId) {
    if (!rankings.length) return `<div class="why-copy">No match rankings loaded.</div>`;
    const top = rankings[0];
    const target = rankings.find(r => r.playerId === playerId) || rankings[2] || rankings[1];
    const selectHtml = `
      <select class="why-select" id="why-select">
        ${rankings.slice(1, 12).map(r => `
          <option value="${r.playerId}" ${target && r.playerId === target.playerId ? "selected" : ""}>
            Compare #1 ${top.playerId} vs #${r.rank} ${r.playerId} (${r.expectedPoints} pts)
          </option>
        `).join("")}
      </select>
    `;
    if (!target || target.playerId === top.playerId) {
      return `
        ${selectHtml}
        <div class="split-why">
          <div class="donut"><div class="donut-in">${btHit}%</div></div>
          <div class="why-copy">
            <strong style="color:#353534">${top.playerId} is #1 Captain (2x)</strong><br/>
            Projected <strong>${top.expectedPoints} pts</strong> [${top.low}–${top.high}].
          </div>
        </div>
      `;
    }
    const gap = (top.expectedPoints - target.expectedPoints).toFixed(1);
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
          <strong style="color:#353534">Why ${top.playerId} over ${target.playerId}?</strong><br/>
          ${target.playerId} (#${target.rank}, ${target.expectedPoints} pts) trails by <strong>${gap} pts</strong>.
          <div style="margin-top:3px;font-size:10px;color:#7a8086">${diffs.length ? diffs.join(" · ") : "Lower composite score"}</div>
        </div>
      </div>
    `;
  }

  function renderRateMyXI() {
    const picked = getPickedPlayers();
    const autoBtn = `<button class="action-btn" id="auto-pick-btn">⚡ Auto-Pick Optimal XI</button>`;
    if (picked.length === 0) {
      return `<div class="why-copy">Click <strong>+ Pick</strong> on players on the page to build your XI, or auto-fill the highest projected XI.</div>${autoBtn}`;
    }
    const baseSum = picked.reduce((acc, p) => acc + p.expectedPoints, 0);
    const cBonus = picked[0] ? picked[0].expectedPoints : 0;
    const vcBonus = picked[1] ? picked[1].expectedPoints * 0.5 : 0;
    const totalWithMult = (baseSum + cBonus + vcBonus).toFixed(1);

    const roleCounts = { WK: 0, BAT: 0, AR: 0, BWL: 0 };
    picked.forEach(p => {
      const r = bundle.players[p.playerId]?.role || "BAT";
      roleCounts[r] = (roleCounts[r] || 0) + 1;
    });
    const warns = [];
    if (picked.length >= 6 && roleCounts.WK === 0) warns.push("No WK picked yet");
    if (picked.length >= 6 && roleCounts.BWL < 2) warns.push("Light on pure bowlers (<2 BWL)");

    return `
      <div class="xi-summary">
        <div>
          <strong style="color:#353534">My XI (${picked.length}/11)</strong>
          <div style="font-size:10px;color:#7a8086">WK:${roleCounts.WK} · BAT:${roleCounts.BAT} · AR:${roleCounts.AR} · BWL:${roleCounts.BWL}</div>
        </div>
        <div style="text-align:right">
          <strong style="font-size:15px;color:#f4932a">${totalWithMult}</strong>
          <div style="font-size:9.5px;color:#7a8086">w/ 2x C + 1.5x VC</div>
        </div>
      </div>
      <div class="pick-line"><span><strong>Best 2x C:</strong> ${picked[0].playerId}</span><strong style="color:#f4932a">${(picked[0].expectedPoints * 2).toFixed(1)} pts</strong></div>
      ${picked[1] ? `<div class="pick-line"><span><strong>Best 1.5x VC:</strong> ${picked[1].playerId}</span><strong style="color:#6faae2">${(picked[1].expectedPoints * 1.5).toFixed(1)} pts</strong></div>` : ""}
      ${warns.length ? `<div class="xi-warn">${warns.join(" · ")}</div>` : ""}
      ${picked.length < 11 ? autoBtn : ""}
    `;
  }

  function renderBrief() {
    const brief = match?.captainsBrief;
    const text = brief?.text || "No Captain's Brief available for this match.";
    return `
      <div class="brief-card">
        <div class="grounded-tag">✓ All Numbers Grounded in Engine</div>
        <div>${text}</div>
      </div>
      <button class="action-btn" id="speak-brief-btn">▶ Hear Captain's Brief</button>
    `;
  }

  function renderDock() {
    const top5 = rankings.slice(0, 5);
    const cap1 = top5[0];
    const cap2 = top5[1];
    let detailHtml = "";

    if (activeTab === "cap") {
      detailHtml = top5.slice(2).map((pk, idx) => `
        <div class="pick-line">
          <span><strong>#${idx + 3} ${pk.playerId}</strong> <span class="badge ${pk.confidence}">${pk.confidence}</span></span>
          <span><strong style="color:#f4932a">${pk.expectedPoints}</strong> <span style="color:#7a8086">[${pk.low}–${pk.high}]</span></span>
        </div>
      `).join("");
    } else if (activeTab === "mu") {
      const targetId = selectedPlayer || (cap1 && cap1.playerId);
      const mus = targetId ? findMatchups(targetId, 4) : [];
      detailHtml = `
        <div style="font-size:10.5px;color:#7a8086;margin-bottom:4px">Shrunk H2H for <strong style="color:#353534">${targetId}</strong></div>
        ${mus.length ? mus.map(m => `
          <div class="pick-line">
            <span><strong>${m.opponent}</strong> <span class="phase-tag">${m.phase || "MID"}</span> <span style="color:#7a8086">(${m.balls}b, ${m.dismissals}w)</span></span>
            <span><strong style="color:#f4932a">SR ${m.shrunkSR}</strong> <span class="badge ${m.confidence}">${m.confidence}</span></span>
          </div>
        `).join("") : `<div style="color:#7a8086">Not enough H2H balls in this squad.</div>`}
      `;
    } else if (activeTab === "xi") {
      detailHtml = renderRateMyXI();
    } else if (activeTab === "brief") {
      detailHtml = renderBrief();
    } else {
      detailHtml = renderWhyNot(selectedPlayer);
    }

    dock.innerHTML = `
      <div class="chrome-top">
        <div class="dots"><span></span><span></span><span></span></div>
        <button class="btn" id="toggle-btn">${collapsed ? "Expand" : "Minimize"}</button>
      </div>
      <div class="nav-strip">
        <div class="brand"><span class="logo-sq"></span>UMPIRE'S CALL</div>
        <select id="match-sel" style="border:1px solid #d5dde6;border-radius:6px;padding:2px 6px;font-size:10px;font-weight:600;color:#353534;background:#f8fafc;max-width:175px;">
          ${allMatches.map((m, i) => `<option value="${i}" ${i === matchIdx ? "selected" : ""}>${m.date} · ${m.team1.split(" ").map(w=>w[0]).join("")} vs ${m.team2.split(" ").map(w=>w[0]).join("")}</option>`).join("")}
        </select>
      </div>
      ${collapsed ? "" : `
        <div class="hero-sec">
          <div class="hero-title">Captaincy Explained</div>
          <div class="hero-sub">${match ? `${match.team1} vs ${match.team2}` : "Match Co-Pilot"}</div>
          ${cap1 && cap2 ? `
            <div class="pair">
              <div class="av-wrap">
                <div class="av av-c">${playerAvatarHtml(cap1.playerId, cap1.team)}<span class="av-tag">2x C</span></div>
                <div class="av-name">${cap1.playerId}</div>
                <div class="av-pts">${cap1.expectedPoints} pts [${cap1.low}–${cap1.high}]</div>
              </div>
              <div class="av-wrap">
                <div class="av av-vc">${playerAvatarHtml(cap2.playerId, cap2.team)}<span class="av-tag">1.5x VC</span></div>
                <div class="av-name">${cap2.playerId}</div>
                <div class="av-pts">${cap2.expectedPoints} pts [${cap2.low}–${cap2.high}]</div>
              </div>
            </div>
          ` : ""}
          <div class="tabs">
            <div class="tab ${activeTab === "cap" ? "active" : ""}" data-tab="cap">Picks</div>
            <div class="tab ${activeTab === "mu" ? "active" : ""}" data-tab="mu">Matchups</div>
            <div class="tab ${activeTab === "why" ? "active" : ""}" data-tab="why">Why Not?</div>
            <div class="tab ${activeTab === "xi" ? "active" : ""}" data-tab="xi">My XI</div>
            <div class="tab ${activeTab === "brief" ? "active" : ""}" data-tab="brief">Brief</div>
          </div>
        </div>
        <div class="orange-band">
          <div class="band-title">Backtest (367 Matches) · ${insightReg}% Small-Sample Regression</div>
          <div class="band-kpis">
            <div class="bkpi"><strong>${btModel}</strong><span>Umpire's Call</span></div>
            <div class="bkpi"><strong>${btSeason}</strong><span>Season Avg</span></div>
            <div class="bkpi"><strong>${btRand}</strong><span>Random</span></div>
          </div>
        </div>
        <div class="detail-sec">${detailHtml}</div>
      `}
    `;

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
        const top11Ids = new Set(rankings.slice(0, 11).map(r => r.playerId));
        document.querySelectorAll(".player-item").forEach(row => {
          const nm = row.querySelector(".player-name")?.dataset?.ucInjected || row.querySelector(".player-name")?.textContent?.trim();
          const btn = row.querySelector(".sel-btn");
          if (nm && top11Ids.has(nm)) {
            row.classList.add("selected");
            if (btn) btn.textContent = "Picked";
          } else {
            row.classList.remove("selected");
            if (btn) btn.textContent = "+ Pick";
          }
        });
        const sc = document.getElementById("sel-count");
        if (sc) sc.textContent = document.querySelectorAll(".player-item.selected").length;
        renderDock();
      });
    }
    const speakBtn = shadow.getElementById("speak-brief-btn");
    if (speakBtn) {
      speakBtn.addEventListener("click", () => {
        const txt = match?.captainsBrief?.text;
        if (!txt || !window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(txt);
        utter.rate = 1.03;
        window.speechSynthesis.speak(utter);
      });
    }
  }

  renderDock();

  // Re-render Rate My XI when user clicks + Pick on the host page
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest(".player-item")) {
      setTimeout(() => {
        if (activeTab === "xi") renderDock();
      }, 20);
    }
  });

  let activeHover = null;
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el) return;
    const row = el.closest && el.closest(".player-item");
    const nameNode = row ? row.querySelector(".player-name") : el;
    const injected = nameNode && nameNode.dataset && nameNode.dataset.ucInjected;
    let matched = injected;
    if (!matched) {
      matched = resolvePlayerName(nameNode && nameNode.textContent);
    }
    if (matched) {
      activeHover = matched;
      selectedPlayer = matched;
      const anchor = (row || el).getBoundingClientRect();
      showPopover(matched, anchor);
      if (activeTab !== "cap") renderDock();
    } else if (activeHover && !el.closest(".player-item")) {
      activeHover = null;
      hidePopover();
    }
  });
})();
