/* Umpire's Call Content Script — Median Cut Editorial Palette (#f4f5ef / #f59d30 / #548871 / #9fc7df / #8c61ff) */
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

  const match = bundle.sampleMatches && bundle.sampleMatches[0];
  const rankings = match ? match.captainRankings : [];
  const rankMap = new Map(rankings.map((r) => [r.playerId, r]));
  const squadSet = new Set((match ? match.squad : []).map((s) => s.player));
  const playerNames = Object.keys(bundle.players);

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

  // 1. Inline Pills using Median Cut palette
  const inlineStyle = document.createElement("style");
  inlineStyle.textContent = `
    .uc-inline-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-left: 8px;
      padding: 2px 9px;
      border-radius: 999px;
      font-family: "Inter", system-ui, sans-serif;
      font-size: 10px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.2px;
      vertical-align: middle;
      cursor: pointer;
      transition: transform 0.12s ease;
    }
    .uc-inline-pill:hover { transform: scale(1.04); }
    .uc-pill-c {
      background: #f59d30;
      color: #ffffff;
      box-shadow: 0 2px 8px rgba(245, 157, 48, 0.35);
    }
    .uc-pill-vc {
      background: #9fc7df;
      color: #1f2421;
    }
    .uc-pill-high {
      background: rgba(84, 136, 113, 0.14);
      color: #3a6452;
      border: 1px solid rgba(84, 136, 113, 0.32);
    }
    .uc-pill-medium {
      background: rgba(245, 157, 48, 0.14);
      color: #b4690e;
      border: 1px solid rgba(245, 157, 48, 0.35);
    }
    .uc-pill-low {
      background: rgba(140, 97, 255, 0.12);
      color: #6338d6;
      border: 1px solid rgba(140, 97, 255, 0.3);
    }
    .uc-conf-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
    .uc-dot-high { background: #548871; }
    .uc-dot-medium { background: #f59d30; }
    .uc-dot-low { background: #8c61ff; }
    .uc-pill-c .uc-conf-dot { background: #ffffff; }
    .uc-pill-vc .uc-conf-dot { background: #1f2421; }
  `;
  document.head.appendChild(inlineStyle);

  function injectInlinePills() {
    const nameEls = document.querySelectorAll(".player-name, a[href*='cricketers'], a[href*='profiles']");
    nameEls.forEach((el) => {
      if (el.dataset.ucInjected) return;
      const txt = (el.textContent || "").trim();
      const matched = playerNames.find((n) => txt === n || txt.includes(n));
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

  // 2. Closed Shadow DOM — Median Cut Popover + Dock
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
      width: 318px;
      background: #f4f5ef;
      color: #232624;
      border: 1px solid #d5d8cc;
      border-top: 4px solid #f59d30;
      border-radius: 12px;
      padding: 13px 14px;
      box-shadow: 0 20px 44px rgba(35, 38, 36, 0.22);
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
    .pop-name { font-size: 14px; font-weight: 800; color: #232624; letter-spacing: -0.2px; }
    .pop-meta { font-size: 10px; color: #666b68; margin-top: 2px; }
    .pop-pts { text-align: right; }
    .pop-big { font-size: 20px; font-weight: 800; color: #548871; line-height: 1; }
    .pop-range { font-size: 10px; color: #666b68; margin-top: 3px; }
    .bar-wrap { position: relative; height: 6px; background: #e2e4da; border-radius: 4px; margin: 8px 0 9px; }
    .bar-range { position: absolute; height: 100%; background: linear-gradient(90deg, #9fc7df, #548871); border-radius: 4px; }
    .bar-point { position: absolute; width: 7px; height: 11px; top: -2.5px; background: #f59d30; border: 1px solid #ffffff; border-radius: 2px; transform: translateX(-50%); }
    .drv-row {
      display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px;
      font-size: 10.5px; color: #444845; padding: 7px 9px;
      background: #ffffff; border: 1px solid #e2e4da; border-radius: 7px;
    }
    .mu-mini { margin-top: 8px; border-top: 1px solid #e2e4da; padding-top: 7px; font-size: 10.5px; }
    .mu-line { display: flex; justify-content: space-between; padding: 2.5px 0; color: #353534; }
    .badge {
      padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 700;
      text-transform: uppercase; letter-spacing: 0.3px;
    }
    .high { background: rgba(84, 136, 113, 0.16); color: #3a6452; }
    .medium { background: rgba(245, 157, 48, 0.18); color: #b4690e; }
    .low { background: rgba(140, 97, 255, 0.15); color: #6338d6; }

    /* Bottom-right Dock */
    .dock {
      position: fixed;
      bottom: 18px;
      right: 18px;
      width: 368px;
      background: #f4f5ef;
      color: #232624;
      border: 1px solid #d5d8cc;
      border-radius: 13px;
      box-shadow: 0 20px 44px rgba(35, 38, 36, 0.22);
      overflow: hidden;
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: auto;
    }
    .hdr {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 14px;
      background: #353534;
      color: #f4f5ef;
      border-bottom: 2px solid #f59d30;
    }
    .brand { display: flex; align-items: center; gap: 7px; font-weight: 800; font-size: 13px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #548871; box-shadow: 0 0 0 2px rgba(84,136,113,0.35); }
    .proof-chip {
      font-size: 10px; font-weight: 700; color: #232624;
      background: #9fc7df;
      padding: 2px 8px; border-radius: 999px;
    }
    .btn {
      background: rgba(255,255,255,0.12); color: #f4f5ef; border: 1px solid rgba(255,255,255,0.2);
      border-radius: 6px; padding: 3px 9px; cursor: pointer; font-size: 11px; font-weight: 700;
    }
    .btn:hover { background: #f59d30; border-color: #f59d30; color: #ffffff; }
    .tabs { display: flex; border-bottom: 1px solid #e2e4da; background: #ffffff; }
    .tab {
      flex: 1; text-align: center; padding: 8px 0; font-size: 11px; font-weight: 700;
      color: #666b68; cursor: pointer; border-bottom: 2px solid transparent;
    }
    .tab.active { color: #548871; border-bottom-color: #548871; background: #f9faf6; }
    .body { padding: 10px 14px 12px; max-height: 320px; overflow-y: auto; }
    .pick { padding: 7px 0; border-bottom: 1px solid #e2e4da; }
    .pick:last-child { border-bottom: none; }
    .pick-top { display: flex; justify-content: space-between; align-items: center; }
    .rank-tag {
      display: inline-block; min-width: 24px; text-align: center; padding: 2px 6px;
      border-radius: 5px; font-size: 10px; font-weight: 800; margin-right: 6px;
    }
    .tag-c { background: #f59d30; color: #ffffff; }
    .tag-vc { background: #9fc7df; color: #1f2421; }
    .tag-other { background: #e2e4da; color: #353534; }
    .why-box {
      line-height: 1.5; font-size: 11.5px; color: #353534;
      background: #ffffff; padding: 10px 11px; border-radius: 8px;
      border: 1px solid #e2e4da; border-left: 3px solid #8c61ff;
    }
  `;
  shadow.appendChild(style);

  const popover = document.createElement("div");
  popover.className = "popover";
  shadow.appendChild(popover);

  const dock = document.createElement("div");
  dock.className = "dock";
  shadow.appendChild(dock);

  const top5 = rankings.slice(0, 5);
  let activeTab = "cap";
  let selectedPlayer = null;
  let collapsed = false;

  const btModel = bundle.backtest?.strategies?.umpire_model?.meanCaptainPoints;
  const btRand = bundle.backtest?.strategies?.random?.meanCaptainPoints;
  const btLift = btModel && btRand ? `+${(btModel - btRand).toFixed(1)} vs Random` : "Backtested";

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
        ${pk.drivers.map(d => `<div>${d.label}: <strong style="color:#232624">${d.value}</strong></div>`).join("")}
      </div>
      <div class="mu-mini">
        <div style="color:#666b68;margin-bottom:3px;font-weight:700">Shrunk Matchups vs Squad</div>
        ${mus.length ? mus.map(m => `
          <div class="mu-line">
            <span>${m.opponent} (${m.balls}b, ${m.dismissals}w)</span>
            <span><strong style="color:#548871">SR ${m.shrunkSR}</strong> <span class="badge ${m.confidence}">${m.confidence}</span></span>
          </div>
        `).join("") : `<div style="color:#666b68">Not enough H2H balls in this match.</div>`}
      </div>
    `;

    const popW = 318;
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
    if (!rankings.length) return `<div class="why-box">No match rankings loaded.</div>`;
    const top = rankings[0];
    const target = rankings.find(r => r.playerId === playerId) || rankings[2];
    if (!target) return `<div class="why-box">Hover any player to compare against #1 ${top.playerId}.</div>`;
    if (target.playerId === top.playerId) {
      return `<div class="why-box"><strong style="color:#548871">${top.playerId}</strong> is our <strong>#1 Captain (2x)</strong> at <strong>${top.expectedPoints} pts</strong> [${top.low}–${top.high}].</div>`;
    }
    const gap = (top.expectedPoints - target.expectedPoints).toFixed(1);
    const tDrv = Object.fromEntries(top.drivers.map(d => [d.label, d.value]));
    const mDrv = Object.fromEntries(target.drivers.map(d => [d.label, d.value]));
    const diffs = Object.keys(tDrv)
      .filter(k => Math.abs((tDrv[k] || 0) - (mDrv[k] || 0)) >= 1.0)
      .map(k => `${k}: <strong>${tDrv[k]}</strong> vs ${mDrv[k]}`);
    return `
      <div class="why-box">
        <div><strong style="color:#8c61ff">Why ${top.playerId} over ${target.playerId}?</strong></div>
        <div style="margin-top:4px">
          ${target.playerId} ranks <strong>#${target.rank}</strong> (${target.expectedPoints} pts),
          <strong>${gap} pts</strong> behind #1 ${top.playerId} (${top.expectedPoints} pts).
        </div>
        <div style="margin-top:6px;color:#666b68;font-size:10.5px">
          ${diffs.length ? diffs.join(" · ") : "Slightly lower composite score"}
        </div>
      </div>
    `;
  }

  function renderDock() {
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
              <span>${tag}<strong>${pk.playerId}</strong> <span class="badge ${pk.confidence}">${pk.confidence}</span></span>
              <span><strong style="color:#548871">${pk.expectedPoints}</strong> <span style="color:#666b68;font-size:10.5px">[${pk.low}–${pk.high}]</span></span>
            </div>
            <div class="bar-wrap" style="margin:5px 0 0;height:4px">
              <div class="bar-range" style="left:${leftPct}%;width:${widthPct}%"></div>
              <div class="bar-point" style="left:${ptPct}%;height:8px"></div>
            </div>
          </div>
        `;
      }).join("");
    } else if (activeTab === "mu") {
      const targetId = selectedPlayer || (top5[0] && top5[0].playerId);
      const mus = targetId ? findMatchups(targetId, 5) : [];
      tabContent = `
        <div style="font-size:11px;color:#666b68;margin-bottom:5px">Shrunk H2H for <strong style="color:#232624">${targetId}</strong></div>
        ${mus.length ? mus.map(m => `
          <div class="pick" style="display:flex;justify-content:space-between;font-size:11px">
            <span><strong>${m.opponent}</strong> <span style="color:#666b68">(${m.balls}b, ${m.dismissals}w)</span></span>
            <span><strong style="color:#548871">SR ${m.shrunkSR}</strong> <span class="badge ${m.confidence}">${m.confidence}</span></span>
          </div>
        `).join("") : `<div style="color:#666b68">Not enough H2H balls in this squad.</div>`}
      `;
    } else {
      tabContent = renderWhyNot(selectedPlayer);
    }

    dock.innerHTML = `
      <div class="hdr">
        <div class="brand"><span class="dot"></span><span>Umpire's Call</span><span class="proof-chip">${btLift}</span></div>
        <button class="btn" id="toggle-btn">${collapsed ? "Open" : "Hide"}</button>
      </div>
      ${collapsed ? "" : `
        <div class="tabs">
          <div class="tab ${activeTab === "cap" ? "active" : ""}" data-tab="cap">Captaincy</div>
          <div class="tab ${activeTab === "mu" ? "active" : ""}" data-tab="mu">Matchups</div>
          <div class="tab ${activeTab === "why" ? "active" : ""}" data-tab="why">Why Not?</div>
        </div>
        <div class="body">${tabContent}</div>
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
  }

  renderDock();

  let activeHover = null;
  document.addEventListener("mouseover", (e) => {
    const el = e.target;
    if (!el) return;
    const row = el.closest && el.closest(".player-item");
    const nameNode = row ? row.querySelector(".player-name") : el;
    const injected = nameNode && nameNode.dataset && nameNode.dataset.ucInjected;
    let matched = injected;
    if (!matched) {
      const txt = (nameNode && nameNode.textContent || "").trim();
      if (txt.length > 0 && txt.length <= 50) {
        matched = playerNames.find((n) => txt === n || txt.includes(n));
      }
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
