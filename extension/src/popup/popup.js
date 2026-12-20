(async () => {
  const url = chrome.runtime.getURL("data/copilot_bundle.json");
  const res = await fetch(url);
  const bundle = await res.json();

  document.getElementById("meta").textContent =
    `${bundle.playerCount} active players · ${bundle.matchupCount} matchups · Ruleset ${bundle.rulesetVersion}`;

  const m = bundle.sampleMatches && bundle.sampleMatches[0];
  const matchCard = document.getElementById("match-card");
  if (m) {
    const top5 = m.captainRankings.slice(0, 5);
    matchCard.innerHTML = `
      <div class="match-title">${m.team1} vs ${m.team2}</div>
      <div class="venue">${m.date} · ${m.venue}</div>
      ${top5.map((p, idx) => `
        <div class="pick-row">
          <div>
            <strong>#${idx + 1} ${p.playerId}</strong>
            <div style="font-size:10px;color:#7a8086">${p.team} · [${p.low}–${p.high} pts]</div>
          </div>
          <div style="text-align:right">
            <strong style="color:#f4932a">${p.expectedPoints} pts</strong>
            <div><span class="badge conf-${p.confidence}">${p.confidence}</span></div>
          </div>
        </div>
      `).join("")}
    `;
  }

  const bt = bundle.backtest;
  const btCard = document.getElementById("backtest-card");
  if (bt && bt.strategies) {
    const s = bt.strategies;
    btCard.innerHTML = `
      <div class="match-title">Leakage-Free Backtest (${bt.matches_evaluated} matches, 2022–2026)</div>
      <div class="bt-grid">
        <div class="bt-stat">
          <div>Umpire's Call</div>
          <div class="bt-val">${s.umpire_model.meanCaptainPoints} pts</div>
          <div style="color:#7a8086">Top-3 Hit: ${s.umpire_model.top3HitRatePct}%</div>
        </div>
        <div class="bt-stat">
          <div>Season Avg Baseline</div>
          <div class="bt-val" style="color:#6faae2">${s.season_avg.meanCaptainPoints} pts</div>
          <div style="color:#7a8086">Random: ${s.random.meanCaptainPoints} pts</div>
        </div>
      </div>
    `;
  }
})();
