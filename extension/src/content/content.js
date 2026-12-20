/* Umpire's Call Content Script — Pitch-Emerald Closed Shadow DOM Co-Pilot */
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

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.position = "fixed";
  host.style.bottom = "18px";
  host.style.right = "18px";
  host.style.zIndex = "2147483647";
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; }
    .panel {
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      width: 368px;
      background: #0b1310;
      color: #ecfdf5;
      border: 1px solid #1f3b2f;
      border-radius: 12px;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
      overflow: hidden;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 14px;
      background: linear-gradient(90deg, #10211a 0%, #162c23 100%);
      border-bottom: 1px solid #1f3b2f;
    }
    .brand { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 13px; letter-spacing: 0.2px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #10b981; box-shadow: 0 0 8px #10b981; }
    .btn {
      background: #182e25;
      color: #a7f3d0;
      border: 1px solid #26483a;
      border-radius: 6px;
      padding: 3px 9px;
      cursor: pointer;
      font-size: 11px;
      font-weight: 600;
    }
    .btn:hover { background: #213e32; }
    .subbar {
      padding: 6px 14px;
      background: #0e1915;
      border-bottom: 1px solid #182c23;
      font-size: 11px;
      color: #9ca3af;
      display: flex;
      justify-content: space-between;
    }
    .tabs {
      display: flex;
      border-bottom: 1px solid #182c23;
      background: #0e1915;
    }
    .tab {
      flex: 1;
      text-align: center;
      padding: 7px 0;
      font-size: 11px;
      font-weight: 600;
      color: #6ee7b7;
      opacity: 0.55;
      cursor: pointer;
      border-bottom: 2px solid transparent;
    }
    .tab.active { opacity: 1; border-bottom-color: #f5b700; color: #fef3c7; }
    .body { padding: 10px 14px 12px; max-height: 390px; overflow-y: auto; }
    .pick {
      padding: 7px 0;
      border-bottom: 1px solid #15261f;
    }
    .pick:last-child { border-bottom: none; }
    .pick-top { display: flex; justify-content: space-between; align-items: center; }
    .rank-tag {
      display: inline-block;
      min-width: 22px;
      text-align: center;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 800;
      margin-right: 6px;
    }
    .tag-c { background: #f5b700; color: #111827; }
    .tag-vc { background: #d1d5db; color: #111827; }
    .tag-other { background: #182e25; color: #a7f3d0; }
    .badge {
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-left: 4px;
    }
    .high { background: #064e3b; color: #6ee7b7; }
    .medium { background: #78350f; color: #fde68a; }
    .low { background: #7f1d1d; color: #fecaca; }
    .bar-wrap {
      position: relative;
      height: 5px;
      background: #162921;
      border-radius: 3px;
      margin-top: 5px;
    }
    .bar-range {
      position: absolute;
      height: 100%;
      background: #10b981;
      opacity: 0.45;
      border-radius: 3px;
    }
    .bar-point {
      position: absolute;
      width: 6px;
      height: 9px;
      top: -2px;
      background: #f5b700;
      border-radius: 2px;
      transform: translateX(-50%);
    }
    .inspector {
      margin-top: 10px;
      padding: 10px;
      background: #11201a;
      border: 1px solid #224234;
      border-left: 3px solid #f5b700;
      border-radius: 6px;
    }
    .drv-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 10px;
      margin-top: 6px;
      font-size: 11px;
      color: #d1fae5;
    }
    .mu-row {
      display: flex;
      justify-content: space-between;
      padding: 5px 0;
      border-bottom: 1px solid #15261f;
      font-size: 11px;
    }
    .mu-row:last-child { border-bottom: none; }
    .why-box {
      line-height: 1.45;
      font-size: 12px;
      color: #d1fae5;
      background: #11201a;
      padding: 10px;
      border-radius: 6px;
      border: 1px solid #224234;
    }
  `;
  shadow.appendChild(style);

  const panel = document.createElement("div");
  panel.className = "panel";
  shadow.appendChild(panel);

  const match = bundle.sampleMatches && bundle.sampleMatches[0];
  const rankings = match ? match.captainRankings : [];
  const top5 = rankings.slice(0, 5);
  let activeTab = "cap";
  let hoveredPlayer = null;
  let collapsed = false;

  function findMatchupsForPlayer(playerId) {
    const out = [];
    const squadSet = new Set((match ? match.squad : []).map(s => s.player));
    for (const [key, val] of Object.entries(bundle.matchups || {})) {
      const [bat, bowl] = key.split("||");
      if (bat === playerId && (squadSet.size === 0 || squadSet.has(bowl))) {
        out.push({ opponent: bowl, role: "vs bowler", ...val });
      } else if (bowl === playerId && (squadSet.size === 0 || squadSet.has(bat))) {
        out.push({ opponent: bat, role: "vs batter", ...val });
      }
    }
    return out.sort((a, b) => b.balls - a.balls).slice(0, 5);
  }

  function renderWhyNot(playerId) {
    if (!rankings.length) return `<div class="why-box">No match rankings loaded.</div>`;
    const top = rankings[0];
    const target = rankings.find(r => r.playerId === playerId) || rankings[2];
    if (!target) return `<div class="why-box">Hover any squad player to compare against #1 ${top.playerId}.</div>`;
    if (target.playerId === top.playerId) {
      return `<div class="why-box"><strong>${top.playerId}</strong> is our <strong>#1 Captain (2x)</strong> pick at <strong>${top.expectedPoints} pts</strong> [${top.low}–${top.high}].</div>`;
    }
    const gap = (top.expectedPoints - target.expectedPoints).toFixed(1);
    const tDrv = Object.fromEntries(top.drivers.map(d => [d.label, d.value]));
    const mDrv = Object.fromEntries(target.drivers.map(d => [d.label, d.value]));
    const diffs = Object.keys(tDrv)
      .filter(k => Math.abs((tDrv[k] || 0) - (mDrv[k] || 0)) >= 1.0)
      .map(k => `${k}: <strong>${tDrv[k]}</strong> vs ${mDrv[k]}`);
    return `
      <div class="why-box">
        <div><strong>Why ${top.playerId} over ${target.playerId}?</strong></div>
        <div style="margin-top:5px">
          ${target.playerId} ranks <strong>#${target.rank}</strong> (${target.expectedPoints} pts, [${target.low}–${target.high}]),
          <strong>${gap} pts</strong> behind #1 ${top.playerId} (${top.expectedPoints} pts).
        </div>
        <div style="margin-top:6px;color:#a7f3d0;font-size:11px">
          Key gaps: ${diffs.length ? diffs.join(" · ") : "slightly lower composite score"}
        </div>
      </div>
    `;
  }

  function render() {
    const p = hoveredPlayer ? bundle.players[hoveredPlayer] : null;
    let tabContent = "";

    if (activeTab === "cap") {
      tabContent = top5.map((pk, idx) => {
        const tag = idx === 0 ? `<span class="rank-tag tag-c">2x C</span>` :
                    idx === 1 ? `<span class="rank-tag tag-vc">1.5x VC</span>` :
                    `<span class="rank-tag tag-other">#${idx + 1}</span>`;
        const leftPct = Math.min(95, Math.max(0, (pk.low / 135) * 100));
        const widthPct = Math.min(100 - leftPct, Math.max(6, ((pk.high - pk.low) / 135) * 100));
        const ptPct = Math.min(98, Math.max(2, (pk.expectedPoints / 135) * 100));
        return `
          <div class="pick">
            <div class="pick-top">
              <span>${tag}<strong>${pk.playerId}</strong><span class="badge ${pk.confidence}">${pk.confidence}</span></span>
              <span><strong>${pk.expectedPoints}</strong> <span style="color:#9ca3af;font-size:11px">[${pk.low}–${pk.high}]</span></span>
            </div>
            <div class="bar-wrap">
              <div class="bar-range" style="left:${leftPct}%;width:${widthPct}%"></div>
              <div class="bar-point" style="left:${ptPct}%"></div>
            </div>
          </div>
        `;
      }).join("");
    } else if (activeTab === "mu") {
      const targetId = hoveredPlayer || (top5[0] && top5[0].playerId);
      const mus = targetId ? findMatchupsForPlayer(targetId) : [];
      tabContent = `
        <div style="font-size:11px;color:#9ca3af;margin-bottom:6px">Shrunk H2H for <strong style="color:#ecfdf5">${targetId || "—"}</strong></div>
        ${mus.length ? mus.map(m => `
          <div class="mu-row">
            <div>
              <strong>${m.opponent}</strong> <span style="color:#9ca3af">(${m.balls}b, ${m.runs}r, ${m.dismissals}w)</span>
              <span class="badge ${m.confidence}">${m.confidence}</span>
            </div>
            <div style="text-align:right">
              <strong>SR ${m.shrunkSR}</strong> <span style="color:#9ca3af;font-size:10px">(raw ${m.rawSR})</span>
            </div>
          </div>
        `).join("") : `<div style="color:#9ca3af;padding:8px 0">Not enough H2H balls in this match squad.</div>`}
      `;
    } else {
      tabContent = renderWhyNot(hoveredPlayer);
    }

    const inspectorHtml = p ? `
      <div class="inspector">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span><strong>${p.id}</strong> <span style="color:#9ca3af">(${p.role} · ${p.team})</span></span>
          <span><strong>${p.expectedPoints} pts</strong> <span class="badge ${p.confidence}">${p.confidence}</span></span>
        </div>
        <div class="drv-grid">
          ${p.drivers.map(d => `<div>${d.label}: <strong>${d.value}</strong></div>`).join("")}
        </div>
      </div>
    ` : `
      <div class="inspector" style="border-left-color:#10b981;color:#9ca3af">
        Hover any player on the page to inspect shrunk form, range &amp; head-to-head confidence.
      </div>
    `;

    panel.innerHTML = `
      <div class="hdr">
        <div class="brand"><span class="dot"></span><span>Umpire's Call</span></div>
        <button class="btn" id="toggle-btn">${collapsed ? "Show" : "Hide"}</button>
      </div>
      ${collapsed ? "" : `
        <div class="subbar">
          <span>${match ? `${match.team1} vs ${match.team2}` : "Co-Pilot"}</span>
          <span>${match ? match.date : ""}</span>
        </div>
        <div class="tabs">
          <div class="tab ${activeTab === "cap" ? "active" : ""}" data-tab="cap">Captaincy</div>
          <div class="tab ${activeTab === "mu" ? "active" : ""}" data-tab="mu">Matchups</div>
          <div class="tab ${activeTab === "why" ? "active" : ""}" data-tab="why">Why Not?</div>
        </div>
        <div class="body">
          ${tabContent}
          ${inspectorHtml}
        </div>
      `}
    `;

    shadow.getElementById("toggle-btn").addEventListener("click", () => {
      collapsed = !collapsed;
      render();
    });
    shadow.querySelectorAll(".tab").forEach(t => {
      t.addEventListener("click", () => {
        activeTab = t.dataset.tab;
        render();
      });
    });
  }

  render();

  const playerNames = Object.keys(bundle.players);
  let lastMatched = null;
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el) return;
    const row = el.closest && el.closest(".player-item");
    const candidates = [
      row && row.querySelector(".player-name") && row.querySelector(".player-name").textContent,
      el.textContent,
      el.parentElement && el.parentElement.textContent,
    ];
    for (const raw of candidates) {
      if (!raw) continue;
      const txt = raw.trim();
      if (txt.length === 0 || txt.length > 60) continue;
      const matched = playerNames.find((name) => txt === name || txt.includes(name));
      if (matched) {
        if (matched !== lastMatched) {
          lastMatched = matched;
          hoveredPlayer = matched;
          render();
        }
        return;
      }
    }
  });
})();
