/* Umpire's Call Content Script — Closed Shadow DOM Overlay */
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
  host.style.bottom = "16px";
  host.style.right = "16px";
  host.style.zIndex = "2147483647";
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    .panel {
      font-family: system-ui, -apple-system, sans-serif;
      width: 340px;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid #38bdf8;
      border-radius: 10px;
      box-shadow: 0 12px 28px rgba(0,0,0,0.45);
      overflow: hidden;
      font-size: 12px;
    }
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 12px;
      background: #1e293b;
      border-bottom: 1px solid #334155;
      font-weight: 700;
      color: #38bdf8;
    }
    .body { padding: 10px 12px; max-height: 360px; overflow-y: auto; }
    .row {
      display: flex;
      justify-content: space-between;
      padding: 5px 0;
      border-bottom: 1px solid #1e293b;
    }
    .badge {
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
    }
    .high { background: #065f46; color: #6ee7b7; }
    .medium { background: #78350f; color: #fcd34d; }
    .low { background: #7f1d1d; color: #fca5a5; }
    .btn {
      background: #334155;
      color: #f8fafc;
      border: none;
      border-radius: 4px;
      padding: 2px 8px;
      cursor: pointer;
      font-size: 11px;
    }
    .tooltip {
      margin-top: 8px;
      padding: 8px;
      background: #1e293b;
      border-left: 3px solid #38bdf8;
      border-radius: 4px;
    }
  `;
  shadow.appendChild(style);

  const panel = document.createElement("div");
  panel.className = "panel";
  shadow.appendChild(panel);

  const match = bundle.sampleMatches && bundle.sampleMatches[0];
  const top3 = match ? match.captainRankings.slice(0, 3) : [];

  function renderDefault(hoverPlayer) {
    let hoverHtml = `<div class="tooltip">Hover any player name on the page to inspect shrunk form &amp; uncertainty.</div>`;
    if (hoverPlayer && bundle.players[hoverPlayer]) {
      const p = bundle.players[hoverPlayer];
      hoverHtml = `
        <div class="tooltip">
          <div><strong>${p.id}</strong> (${p.role} · ${p.team})</div>
          <div>Expected: <strong>${p.expectedPoints} pts</strong> [${p.low}–${p.high}] <span class="badge ${p.confidence}">${p.confidence}</span></div>
          <div style="color:#94a3b8;font-size:11px;margin-top:3px">
            ${p.drivers.map(d => `${d.label}: ${d.value}`).join(" · ")}
          </div>
        </div>
      `;
    }

    panel.innerHTML = `
      <div class="hdr">
        <span>Umpire's Call Co-Pilot</span>
        <button class="btn" id="toggle-btn">Hide</button>
      </div>
      <div class="body" id="uc-body">
        <div style="color:#94a3b8;margin-bottom:6px">${match ? `${match.team1} vs ${match.team2} (${match.date})` : "Top Picks"}</div>
        ${top3.map((p, i) => `
          <div class="row">
            <span><strong>#${i + 1} ${p.playerId}</strong> <span class="badge ${p.confidence}">${p.confidence}</span></span>
            <span><strong>${p.expectedPoints}</strong> <span style="color:#94a3b8">[${p.low}-${p.high}]</span></span>
          </div>
        `).join("")}
        ${hoverHtml}
      </div>
    `;
    const btn = shadow.getElementById("toggle-btn");
    const body = shadow.getElementById("uc-body");
    btn.addEventListener("click", () => {
      const hidden = body.style.display === "none";
      body.style.display = hidden ? "block" : "none";
      btn.textContent = hidden ? "Hide" : "Show";
    });
  }

  renderDefault(null);

  // Detect player names on page hover (check target and parent row)
  const playerNames = Object.keys(bundle.players);
  let lastMatched = null;
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el) return;
    const candidates = [el.textContent, el.parentElement && el.parentElement.textContent];
    for (const raw of candidates) {
      if (!raw) continue;
      const txt = raw.trim();
      if (txt.length === 0 || txt.length > 60) continue;
      const matched = playerNames.find((name) => txt === name || txt.includes(name));
      if (matched) {
        if (matched !== lastMatched) {
          lastMatched = matched;
          renderDefault(matched);
        }
        return;
      }
    }
  });
})();
