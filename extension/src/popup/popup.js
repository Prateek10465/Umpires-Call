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
    "V Suryavanshi": "assets/players/vaibhav_suryavanshi.jpg",
    "JC Archer": "assets/players/jofra_archer.jpg",
    "Ishan Kishan": "assets/players/ishan_kishan.jpg",
    "KL Rahul": "assets/players/kl_rahul.jpg",
    "C Green": "assets/players/cameron_green_cricketer.jpg",
    "SP Narine": "assets/players/sunil_narine.jpg",
    "RD Rickelton": "assets/players/ryan_rickelton.jpg",
    "RG Sharma": "assets/players/rohit_sharma.jpg",
    "SA Yadav": "assets/players/suryakumar_yadav.jpg",
    "HH Pandya": "assets/players/hardik_pandya.jpg",
    "TM Head": "assets/players/travis_head.jpg",
    "PJ Cummins": "assets/players/pat_cummins.jpg",
    "SV Samson": "assets/players/sanju_samson.jpg",
    "YBK Jaiswal": "assets/players/yashasvi_jaiswal.jpg",
  };

  function playerAvatarHtml(name, team) {
    const path = PLAYER_PHOTOS[name];
    const svg = playerAvatarSvg(name, team);
    if (path) {
      const src = path.startsWith("http") ? path : chrome.runtime.getURL(path);
      return `<div style="position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;">${svg}<img class="uc-av-img" src="${src}" alt="${name}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top center;border-radius:50%;display:block;" /></div>`;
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

  const matches = bundle.sampleMatches || [];
  const matchSel = document.getElementById("match-sel");
  matchSel.innerHTML = matches.map((m, i) =>
    `<option value="${i}">${m.date.slice(5)} · ${m.team1.split(" ").map(w=>w[0]).join("")} v ${m.team2.split(" ").map(w=>w[0]).join("")}</option>`
  ).join("");

  function renderMatch(idx) {
    const m = matches[idx];
    if (!m) return;
    const ranks = m.captainRankings;
    const c1 = ranks[0];
    const c2 = ranks[1];

    const vp = m.venueProfile;
    const venueLine = vp ? ` · ${vp.bias} (${vp.batSharePct}% bat)` : "";
    document.getElementById("hero-sec").innerHTML = `
      <div class="hero-sub">${m.team1} vs ${m.team2}${venueLine}</div>
      ${c1 && c2 ? `
        <div class="pair">
          <div class="av-wrap">
            <div class="av">${playerAvatarHtml(c1.playerId, c1.team)}<span class="av-tag c">2x C</span></div>
            <div class="av-name">${c1.playerId}</div>
            <div class="av-pts">${c1.expectedPoints} pts</div>
          </div>
          <div class="av-wrap">
            <div class="av">${playerAvatarHtml(c2.playerId, c2.team)}<span class="av-tag vc">1.5x VC</span></div>
            <div class="av-name">${c2.playerId}</div>
            <div class="av-pts">${c2.expectedPoints} pts</div>
          </div>
        </div>
      ` : ""}
    `;

    document.querySelectorAll(".uc-av-img").forEach((img) => {
      img.addEventListener("error", () => img.remove());
    });

    document.getElementById("list-sec").innerHTML = ranks.slice(2, 6).map((p, i) => `
      <div class="pick-row">
        <span><strong>#${i + 3} ${p.playerId}</strong> <span class="badge conf-${p.confidence}">${p.confidence}</span></span>
        <span><strong style="color:#f4932a">${p.expectedPoints}</strong> <span style="color:#7a8086">[${p.low}–${p.high}]</span></span>
      </div>
    `).join("");
  }

  renderMatch(0);
  matchSel.addEventListener("change", (e) => renderMatch(parseInt(e.target.value, 10) || 0));

  const bt = bundle.backtest;
  const reg = bundle.insight?.regressed_pct ?? 92.6;
  if (bt && bt.strategies) {
    const s = bt.strategies;
    document.getElementById("backtest-band").innerHTML = `
      <div class="os-item"><strong>${s.umpire_model.meanCaptainPoints}</strong><span>Our Model</span></div>
      <div class="os-item"><strong>${s.season_avg.meanCaptainPoints}</strong><span>Season Avg</span></div>
      <div class="os-item"><strong>${reg}%</strong><span>Small-Sample Trap</span></div>
    `;
  }
})();
