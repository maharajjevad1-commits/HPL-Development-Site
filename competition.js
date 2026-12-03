/* HPL Competition Settings v1 — optional group format. Single League stays on its original implementation. */
(function(){
'use strict';
const app=window.HPL;
const esc=app.escape;
const initial=()=>({format:'single',overs:15,locked:false,groupAssignments:{},economyMinimum:5,economyAwardMinimum:8});
app.competition=()=>Object.assign(initial(),app.data.competition||{});
app.groupFor=(id)=>app.competition().groupAssignments?.[id]||'';
app.groupStageFixture=(f)=> (!f.phase||f.phase==='league') && (!f.season||f.season===app.data.season);
app.groupCounts=()=>({A:app.data.teams.filter(t=>app.groupFor(t.id)==='A').length,B:app.data.teams.filter(t=>app.groupFor(t.id)==='B').length});
const groupRows=(key)=>app.standings().filter(r=>app.groupFor(r.team.id)===key);
const priorTable=app.renderTable;
app.renderTable=function(){
  const cfg=app.competition();
  if(cfg.format!=='groups') return priorTable(); // Preserve the existing Single League display and points deductions.
  const counts=app.groupCounts();
  const pending=app.data.teams.filter(t=>!['A','B'].includes(app.groupFor(t.id)));
  const head=app.head('THE RACE TO THE PLAYOFFS','Group standings','Group A and Group B · Top two from each group qualify for the semifinals. Points deductions and NRR work as in Single League.');
  const tbl=(letter)=>{
    const rows=groupRows(letter);
    return `<section class="panel league-table-panel"><div class="row-space"><h3>Group ${letter}</h3><span class="pill">${rows.length} teams · Top 2 qualify</span></div><div class="table-scroll"><table class="tbl"><thead><tr><th>#</th><th>TEAM</th><th>P</th><th>W</th><th>L</th><th>D</th><th>DED</th><th>NRR</th><th>PTS</th><th>FORM</th><th>STATUS</th></tr></thead><tbody>${rows.map((r,i)=>`<tr class="${i<2?'qualify':''}"><td class="rank">${i+1}</td><td><div class="team-flex">${app.teamBadge(r.team,'mini')}<button class="player-open" data-action="team" data-id="${esc(r.team.id)}">${esc(r.team.name)}</button></div></td><td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${r.ded}</td><td>${r.p?(r.nrr>=0?'+':'')+r.nrr.toFixed(3):'—'}</td><td><b>${r.pts}</b></td><td>${app.formPills(r.team.id)}</td><td>${i<2?'<span class="qualified">TOP 2</span>':'—'}</td></tr>`).join('')}</tbody></table></div><p class="footnote">Win = 2 points · Tie = 1 · Loss = 0 · DED = existing team points deductions · NRR = net run rate.</p></section>`;
  };
  return head+(pending.length?`<div class="notice info">${pending.length} team(s) have not been assigned to a group. Ask an admin to assign them.</div>`:'')+tbl('A')+tbl('B');
};
const priorHome=app.renderHome;
app.renderHome=function(){
  const out=priorHome();
  if(app.competition().format!=='groups')return out;
  const rows=app.standings();
  const replace=/<h3>🏆 League leaders<\/h3>[\s\S]*?<p class="footnote">Top 4 highlighted for semifinal qualification\.<\/p>/;
  const lines=key=>{
    const top=rows.filter(r=>app.groupFor(r.team.id)===key).slice(0,2);
    return `<div style="margin:12px 0"><b>Group ${key}</b>${top.map((r,i)=>`<div class="roster-line"><b class="rank" style="width:21px">${i+1}</b>${app.teamBadge(r.team,'mini')}<div style="flex:1;font-weight:750">${esc(r.team.name)}</div><b>${r.pts} pts</b></div>`).join('')}</div>`;
  };
  return out.replace(replace,`<h3>🏆 Group leaders</h3><button class="btn small" data-go="table">Full tables</button>${lines('A')}${lines('B')}<p class="footnote">Top two from each group qualify for semifinals.</p>`);
};
})();
