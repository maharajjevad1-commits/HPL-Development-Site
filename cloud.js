(function () {
  'use strict';
  const app = window.HPL;
  const status = document.createElement('div');
  status.id = 'connection-status';
  status.setAttribute('role', 'status');
  document.querySelector('main').prepend(status);
  const report = (text, error = false) => {
    status.textContent = text;
    status.classList.toggle('error', error);
  };
  app.cloudReady = false;
  app.isAdmin = false;
  app.saving = false;
  let revision = null;
  let confirmed = structuredClone(app.data);
  function valid(data) {
    return data && typeof data.leagueName === 'string' && typeof data.season === 'string' &&
      ['teams', 'players', 'fixtures', 'news'].every(key => Array.isArray(data[key]));
  }
  app.validateBackup = valid;
  if (!window.supabase) {
    report('Could not load the connection library. Check your internet connection and refresh. Editing is disabled.', true);
    app.save = async () => false;
    app.cloud = null;
    return;
  }
  const client = window.supabase.createClient(window.HPL_CONFIG.url, window.HPL_CONFIG.key);
  app.cloud = client;
  app.uploadImage = async function (blob) {
    if (!blob || !app.isAdmin || !app.cloudReady) throw new Error('Sign in before uploading a photo.');
    const name = `${crypto.randomUUID()}.jpg`;
    const { error } = await client.storage.from('hpl-media').upload(name, blob, {
      contentType: 'image/jpeg', upsert: false
    });
    if (error) throw new Error('Photo upload failed: ' + error.message);
    return client.storage.from('hpl-media').getPublicUrl(name).data.publicUrl;
  };
  // Separate competition data: do NOT change get_league/save_league.
  // The season UUID is resolved from the public seasons table by the active season name.
  let competitionSeasonId = null;
  async function loadCompetitionForSeason(seasonName) {
    const { data: season, error: se } = await client.from('seasons')
      .select('id,name').eq('name', seasonName).maybeSingle();
    if (se) throw se;
    if (!season) throw new Error('No database season matches: ' + seasonName);
    competitionSeasonId = season.id;
    const [{ data: settings, error: ce }, { data: groupRows, error: ge }] = await Promise.all([
      client.from('hpl_competition_settings').select('*').eq('season_id', season.id).maybeSingle(),
      client.from('hpl_team_groups').select('team_id,group_name').eq('season_id', season.id)
    ]);
    if (ce || ge) throw ce || ge;
    const groups = {};
    for (const row of groupRows || []) groups[row.team_id] = row.group_name;
    return {
      format: settings?.format || 'single', overs: settings?.overs_per_innings ?? 20,
      locked: settings?.locked ?? false, groupAssignments: groups,
      economyMinimum: settings?.economy_minimum_overs ?? 5,
      economyAwardMinimum: settings?.economy_award_minimum_overs ?? 8
    };
  }
  // Atomic, admin-checked RPC; no partial saves of group assignments.
  app.saveCompetition = async function (cfg) {
    if (!app.cloudReady || !app.isAdmin || app.saving || !competitionSeasonId) {
      app.toast('Sign in as an administrator and reload official records first.'); return false;
    }
    app.saving = true;
    const panel = document.querySelector('#admin-panel');
    if (panel) panel.inert = true;
    report('Saving competition settings…');
    try {
      const { error } = await client.rpc('save_hpl_competition_settings', {
        p_season_id: competitionSeasonId, p_format: cfg.format,
        p_overs: cfg.overs, p_locked: cfg.locked,
        p_economy_minimum: cfg.economyMinimum,
        p_award_minimum: cfg.economyAwardMinimum,
        p_assignments: cfg.groupAssignments || {}
      });
      if (error) throw error;
      // This is only a temporary in-memory update until the next full load.
      app.data.competition = structuredClone(cfg);
      report('Competition settings saved.');
      return true;
    } catch (error) {
      app.toast('Competition settings not confirmed: ' + (error.message || 'refresh and retry'));
      report('Competition settings were not confirmed. Refresh to check the saved state.', true);
      return false;
    } finally {
      app.saving = false;
      if (panel) panel.inert = false;
    }
  };
  app.loadCloud = async function () {
    if (app.saving) return false;
    report('Loading official league records…');
    try {
      const { data, error } = await client.rpc('get_league');
      if (error) throw error;
      if (!valid(data?.data)) throw new Error('Database setup is incomplete.');
      revision = data.revision;
      // An empty fresh database uses the existing team names and local logo assets.
      app.data = data.data;
      app.data.competition = await loadCompetitionForSeason(app.data.season);
      for (const team of app.data.teams) { if (!team.logo) { const originalTeam=window.HPL_SEED.teams.find(t=>t.name===team.name); if(originalTeam) team.logo=originalTeam.logo; } }
      confirmed = structuredClone(app.data);
      app.cloudReady = true;
      app.render();
      report('Official league records loaded. Refresh to see new results.');
      return true;
    } catch (error) {
      app.cloudReady = false;
      report('Official records unavailable. Showing the initial team setup only; editing is disabled. Please retry by refreshing.', true);
      console.warn('League load failed:', error.message);
      return false;
    }
  };
  app.save = async function () {
    if (!app.cloudReady || !app.isAdmin || app.saving) {
      app.toast('Cannot save. Sign in as admin and load the official records first.');
      return false;
    }
    app.saving = true;
    const panel = document.querySelector('#admin-panel');
    panel.inert = true;
    report('Saving changes… Please keep this page open.');
    try {
      const { data, error } = await client.rpc('save_league', {
        league: app.data,
        expected_revision: revision
      });
      if (error) throw error;
      revision = data;
      confirmed = structuredClone(app.data);
      app.render();
      report('Changes saved to the league database.');
      return true;
    } catch (error) {
      app.data = structuredClone(confirmed);
      app.render();
      // A response can be lost after the server commits. Never retry blindly.
      app.cloudReady = false;
      report('Save was not confirmed. Refresh to load the official records before editing again. Your form is still visible.', true);
      app.toast(error.message?.includes('changed') ? 'Records changed in another session. Refresh before editing again.' : 'Save not confirmed. Refresh before trying again.');
      return false;
    } finally {
      app.saving = false;
      panel.inert = false;
    }
  };
  app.ready = app.loadCloud();
  window.addEventListener('beforeunload', event => {
    if (app.saving) { event.preventDefault(); event.returnValue = ''; }
  });
})();
