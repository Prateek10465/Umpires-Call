(async () => {
  const url = chrome.runtime.getURL("data/copilot_bundle.json");
  const res = await fetch(url);
  const bundle = await res.json();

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

  document.getElementById("meta").textContent = `${bundle.playerCount} players · ${bundle.matchupCount} H2H`;

  const matches = bundle.sampleMatches || [];
  const matchSel = document.getElementById("match-sel");
  matchSel.innerHTML = matches.map((m, i) =>
    `<option value="${i}">${m.date} · ${m.team1.split(" ").map(w=>w[0]).join("")} vs ${m.team2.split(" ").map(w=>w[0]).join("")}</option>`
  ).join("");

  function renderMatch(idx) {
    const m = matches[idx];
    if (!m) return;
    const ranks = m.captainRankings;
    const c1 = ranks[0];
    const c2 = ranks[1];

    document.getElementById("hero-sec").innerHTML = `
      <div class="hero-title">Captaincy Explained</div>
      <div class="hero-sub">${m.team1} vs ${m.team2}</div>
      ${c1 && c2 ? `
        <div class="pair">
          <div class="av-wrap">
            <div class="av av-c">${playerAvatarHtml(c1.playerId, c1.team)}<span class="av-tag">2x C</span></div>
            <div class="av-name">${c1.playerId}</div>
            <div class="av-pts">${c1.expectedPoints} pts [${c1.low}–${c1.high}]</div>
          </div>
          <div class="av-wrap">
            <div class="av av-vc">${playerAvatarHtml(c2.playerId, c2.team)}<span class="av-tag">1.5x VC</span></div>
            <div class="av-name">${c2.playerId}</div>
            <div class="av-pts">${c2.expectedPoints} pts [${c2.low}–${c2.high}]</div>
          </div>
        </div>
      ` : ""}
    `;

    document.getElementById("list-sec").innerHTML = ranks.slice(2, 6).map((p, i) => `
      <div class="pick-row">
        <span><strong>#${i + 3} ${p.playerId}</strong> <span class="badge conf-${p.confidence}">${p.confidence}</span></span>
        <span><strong style="color:#f4932a">${p.expectedPoints} pts</strong> <span style="color:#7a8086">[${p.low}–${p.high}]</span></span>
      </div>
    `).join("");
  }

  renderMatch(0);
  matchSel.addEventListener("change", (e) => renderMatch(parseInt(e.target.value, 10) || 0));

  const bt = bundle.backtest;
  if (bt && bt.strategies) {
    const s = bt.strategies;
    document.getElementById("backtest-band").innerHTML = `
      <div class="band-title">Leakage-Free Backtest (${bt.matches_evaluated} Matches)</div>
      <div class="band-kpis">
        <div class="bkpi"><strong>${s.umpire_model.meanCaptainPoints}</strong><span>Umpire's Call</span></div>
        <div class="bkpi"><strong>${s.season_avg.meanCaptainPoints}</strong><span>Season Avg</span></div>
        <div class="bkpi"><strong>${s.random.meanCaptainPoints}</strong><span>Random</span></div>
      </div>
    `;
  }
})();
