(async () => {
  const [res, photoRes] = await Promise.all([
    fetch(chrome.runtime.getURL("data/copilot_bundle.json")),
    fetch(chrome.runtime.getURL("data/player_photos.json")),
  ]);
  const bundle = await res.json();
  const PLAYER_PHOTOS = await photoRes.json();

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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

  const matches = bundle.sampleMatches || [];
  const matchSel = document.getElementById("match-sel");
  matchSel.innerHTML = matches.map((m, i) =>
    `<option value="${i}">${m.date.slice(5)} · ${teamAbbr(m.team1)} v ${teamAbbr(m.team2)}</option>`
  ).join("");

  let matchOpenedAt = performance.now();
  let lockedInSec = null;
  let riskMode = "balanced";

  function scoreForMode(pk, mode) {
    if (mode === "safe") return pk.low;
    if (mode === "upside") return pk.high;
    return pk.expectedPoints;
  }

  function renderMatch(idx) {
    const m = matches[idx];
    if (!m) return;
    const baseRanks = m.captainRankings;
    const ranks = riskMode === "balanced"
      ? baseRanks
      : [...baseRanks].sort((a, b) => scoreForMode(b, riskMode) - scoreForMode(a, riskMode));
    const c1 = ranks[0];
    const c2 = ranks[1];

    const vp = m.venueProfile;
    const venueLine = vp ? ` · ${vp.bias} (${vp.batSharePct}% bat)` : "";
    const baseV = m.verdict;
    const c1Score = c1 ? scoreForMode(c1, riskMode) : 0;
    const c2Score = c2 ? scoreForMode(c2, riskMode) : 0;
    const modeEdge = Number((c1Score - c2Score).toFixed(1));
    const modeNote = riskMode === "safe" ? "Floor" : riskMode === "upside" ? "Ceiling" : "pts";
    const v = (riskMode === "balanced" && baseV) ? baseV : (c1 && c2 ? {
      status: (modeEdge >= 6.0 && c1.confidence === "high") ? "clear_lock" : modeEdge >= 2.5 ? "slight_edge" : "coin_flip",
      label: (modeEdge >= 6.0 && c1.confidence === "high") ? "Clear Lock" : modeEdge >= 2.5 ? "Slight Edge" : "Close Call",
      edgePts: modeEdge,
      reason: `${modeNote} · ${c1Score} vs ${c2Score} pts`,
      ctaLabel: (modeEdge >= 6.0 && c1.confidence === "high") ? "Lock & Copy" : "Copy 60s Call",
    } : baseV);
    const isClearLock = v?.status === "clear_lock";
    const ctaText = lockedInSec !== null
      ? `✓ Locked in ${lockedInSec}s`
      : `↗ ${v?.ctaLabel || "Copy 60s Call"}`;
    const pillText = v?.status === "clear_lock" ? "LOCK IT" : v?.status === "slight_edge" ? "SLIGHT EDGE" : "CLOSE CALL";
    const rightTag = lockedInSec !== null
      ? `✓ Locked in ${lockedInSec}s`
      : (v?.edgePts !== undefined ? `+${v.edgePts} pts edge` : "60s Call");
    const c1Share = (c1 && c2)
      ? Math.min(78, Math.max(50, Math.round((c1Score / Math.max(1, c1Score + c2Score)) * 100) + Math.min(18, Math.round((v?.edgePts || 0) * 1.1))))
      : 55;
    const c2Share = 100 - c1Share;
    const shortHeadline = (c1 && c2)
      ? (v?.status === "clear_lock" ? `Start ${c1.playerId} (2x C)` : `${c1.playerId} vs ${c2.playerId}`)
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
          <span>60s Verdict</span>
        </div>
      </div>
    ` : "";
    document.getElementById("hero-sec").innerHTML = `
      <div class="hero-sub">${m.team1} vs ${m.team2}${venueLine}</div>
      ${verdictHtml}
      <div class="mode-strip" role="group" aria-label="Risk Mode">
        <button class="mode-btn ${riskMode === "safe" ? "active" : ""}" data-mode="safe">Safe</button>
        <button class="mode-btn ${riskMode === "balanced" ? "active" : ""}" data-mode="balanced">Balanced</button>
        <button class="mode-btn ${riskMode === "upside" ? "active" : ""}" data-mode="upside">Upside</button>
      </div>
      ${c1 && c2 ? `
        <div class="pair">
          <div class="av-wrap">
            <div class="av">${playerAvatarHtml(c1.playerId, c1.team)}<span class="av-tag c">2x C</span></div>
            <div class="av-name">${c1.playerId}</div>
            <div class="av-pts">${c1Score} ${modeNote}</div>
          </div>
          <div class="av-wrap">
            <div class="av">${playerAvatarHtml(c2.playerId, c2.team)}<span class="av-tag vc">1.5x VC</span></div>
            <div class="av-name">${c2.playerId}</div>
            <div class="av-pts">${c2Score} ${modeNote}</div>
          </div>
        </div>
        <button class="cta-pill ${isClearLock ? "primary" : ""}" id="popup-copy-btn">${ctaText}</button>
      ` : ""}
    `;

    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.addEventListener("click", () => {
        riskMode = b.dataset.mode;
        renderMatch(idx);
      });
    });

    const copyBtn = document.getElementById("popup-copy-btn");
    if (copyBtn && c1 && c2) {
      copyBtn.addEventListener("click", async () => {
        const s = bundle.backtest?.strategies;
        const vLine = v ? `Verdict (${v.label}): ${v.headline}\n` : "";
        const card = [
          `🏏 Umpire's Call — ${m.team1} vs ${m.team2} (${m.date})`,
          `${vLine}👑 2x C: ${c1.playerId} — ${c1.expectedPoints} pts [${c1.low}–${c1.high}]`,
          `🥈 1.5x VC: ${c2.playerId} — ${c2.expectedPoints} pts [${c2.low}–${c2.high}]`,
          s ? `📊 Backtest: ${s.umpire_model.meanCaptainPoints} vs ${s.season_avg.meanCaptainPoints} Season Avg` : "",
        ].filter(Boolean).join("\n");
        const elapsed = Math.max(1, Math.round((performance.now() - matchOpenedAt) / 1000));
        try {
          await navigator.clipboard.writeText(card);
          lockedInSec = elapsed;
          renderMatch(idx);
        } catch {
          copyBtn.textContent = "Copy blocked";
        }
      });
    }

    document.querySelectorAll(".uc-av-img").forEach((img) => {
      img.addEventListener("error", () => {
        const fb = img.parentElement?.querySelector(".uc-av-fallback");
        if (fb) fb.style.display = "block";
        img.remove();
      });
    });

    document.getElementById("list-sec").innerHTML = ranks.slice(2, 6).map((p, i) => `
      <div class="pick-row">
        <span><strong>#${i + 3} ${p.playerId}</strong> <span class="badge conf-${p.confidence}">${p.confidence}</span></span>
        <span><strong style="color:#f4932a">${scoreForMode(p, riskMode)}</strong> <span style="color:#7a8086">[${p.low}–${p.high}]</span></span>
      </div>
    `).join("");
  }

  renderMatch(0);
  matchSel.addEventListener("change", (e) => {
    matchOpenedAt = performance.now();
    lockedInSec = null;
    renderMatch(parseInt(e.target.value, 10) || 0);
  });

  const bt = bundle.backtest;
  const reg = bundle.insight?.regressed_pct ?? 92.6;
  if (bt && bt.strategies) {
    const s = bt.strategies;
    document.getElementById("backtest-band").innerHTML = `
      <div class="os-item" title="Mean #1 captain points across 367 IPL matches (2022–2026), strictly pre-match data (136.58 at 2x)"><strong>${s.umpire_model.meanCaptainPoints}</strong><span>Our Model</span></div>
      <div class="os-item" title="Naive baseline: highest pre-match current-season average"><strong>${s.season_avg.meanCaptainPoints}</strong><span>Season Avg</span></div>
      <div class="os-item" title="92.6% of extreme <12-ball matchups (SR ≥180 or ≤80, n=515) regressed toward the batter's baseline later"><strong>${reg}%</strong><span>Trap Rate</span></div>
    `;
  }
})();
