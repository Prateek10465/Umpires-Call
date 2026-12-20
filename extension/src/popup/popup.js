(async () => {
  const url = chrome.runtime.getURL("data/copilot_bundle.json");
  const res = await fetch(url);
  const bundle = await res.json();

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  document.getElementById("meta").textContent = `${bundle.playerCount} players · ${bundle.matchupCount} H2H`;

  const m = bundle.sampleMatches && bundle.sampleMatches[0];
  if (m) {
    document.getElementById("match-date").textContent = m.date;
    const ranks = m.captainRankings;
    const c1 = ranks[0];
    const c2 = ranks[1];

    document.getElementById("hero-sec").innerHTML = `
      <div class="hero-title">Captaincy Explained</div>
      <div class="hero-sub">${m.team1} vs ${m.team2}</div>
      ${c1 && c2 ? `
        <div class="pair">
          <div class="av-wrap">
            <div class="av av-c">${initials(c1.playerId)}<span class="av-tag">2x C</span></div>
            <div class="av-name">${c1.playerId}</div>
            <div class="av-pts">${c1.expectedPoints} pts [${c1.low}–${c1.high}]</div>
          </div>
          <div class="av-wrap">
            <div class="av av-vc">${initials(c2.playerId)}<span class="av-tag">1.5x VC</span></div>
            <div class="av-name">${c2.playerId}</div>
            <div class="av-pts">${c2.expectedPoints} pts [${c2.low}–${c2.high}]</div>
          </div>
        </div>
      ` : ""}
    `;

    document.getElementById("list-sec").innerHTML = ranks.slice(2, 6).map((p, idx) => `
      <div class="pick-row">
        <span><strong>#${idx + 3} ${p.playerId}</strong> <span class="badge conf-${p.confidence}">${p.confidence}</span></span>
        <span><strong style="color:#f4932a">${p.expectedPoints} pts</strong> <span style="color:#7a8086">[${p.low}–${p.high}]</span></span>
      </div>
    `).join("");
  }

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
