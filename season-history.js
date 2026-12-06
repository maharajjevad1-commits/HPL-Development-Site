/* Phase 1: read-only historical seasons. No archive view may write to the shared league. */
(function () {
  'use strict';
  const app = window.HPL;
  if (!app || !app.cloud) return;
  const nav = document.querySelector('.navbar');
  if (!nav) return;
  const container = document.createElement('span');
  container.className = 'hpl-season-picker';
  container.innerHTML = '<label for="hpl-season-select">Season</label> <select id="hpl-season-select" aria-label="Select HPL season"><option value="current">Current season</option></select> <span id="hpl-archive-indicator" class="hpl-archive-indicator" hidden>ARCHIVE · VIEW ONLY</span>';
  const spacer = nav.querySelector('.nav-spacer');
  if (spacer) nav.insertBefore(container, spacer);
  else nav.appendChild(container);
  const select = container.querySelector('select');
  const marker = container.querySelector('#hpl-archive-indicator');
  const adminButton = document.getElementById('admin-toggle');
  const panel = document.getElementById('admin-panel');
  const originalRender = app.render.bind(app);
  const originalSave = app.save.bind(app);
  let currentData = null;
  let archiveName = null;
  app.archiveMode = false;
  // Prevent all normal league writes while showing an archival snapshot.
  app.save = async function () {
    if (app.archiveMode) { app.toast('This is a read-only historical season. Return to the current season to edit.'); return false; }
    return originalSave();
  };
  app.render = function () {
    originalRender();
    if (app.archiveMode) {
      marker.hidden = false;
      if (adminButton) adminButton.classList.add('hidden');
      if (panel) panel.classList.add('hidden');
    } else {
      marker.hidden = true;
      if (adminButton) adminButton.classList.remove('hidden');
    }
  };
  async function refresh () {
    if (!app.cloudReady || app.archiveMode) return;
    currentData = structuredClone(app.data);
    const { data, error } = await app.cloud.from('hpl_season_archives')
      .select('season_id,season_name,archived_at').order('archived_at', {ascending:false});
    if (error) { console.warn('Season archive unavailable:', error.message); return; }
    const previousValue = select.value;
    select.replaceChildren();
    const current = document.createElement('option');
    current.value = 'current';
    current.textContent = (currentData.season || 'Current season') + ' (current)';
    select.appendChild(current);
    (data || []).forEach(row => {
      const option = document.createElement('option');
      option.value = row.season_id;
      option.textContent = row.season_name + ' (archive)';
      select.appendChild(option);
    });
    select.value = previousValue && [...select.options].some(o=>o.value===previousValue)?previousValue:'current';
  }
  
  async function goCurrent () {
    select.disabled = true;

    const wasArchived = app.archiveMode;
    const savedArchive = wasArchived ? structuredClone(app.data) : null;
    const savedName = archiveName;
    const savedOption = [...select.options].find(
      option => option.textContent === savedName + ' (archive)'
    );

    try {
      app.archiveMode = false;
      archiveName = null;

      if (currentData) {
        app.data = structuredClone(currentData);
      }

      const ok = await app.loadCloud();

      if (!ok) {
        throw new Error('Could not reload the current season');
      }

      select.value = 'current';
      await refresh();
      app.render();

    } catch (e) {
      if (wasArchived) {
        app.archiveMode = true;
        archiveName = savedName;
        app.data = savedArchive;

        if (savedOption) {
          select.value = savedOption.value;
        }
      }

      app.render();
      app.toast('Could not return to current season: ' + e.message);

    } finally {
      select.disabled = false;
    }
  }

  select.addEventListener('change', async () => {
    const id = select.value;
    if (id === 'current') { await goCurrent(); return; }
    if (app.isAdmin) { app.toast('Please sign out of Admin Mode before viewing an archive.'); select.value = 'current'; return; }
    select.disabled = true;
    try {
      if (!app.archiveMode) currentData = structuredClone(app.data);
      const { data, error } = await app.cloud.from('hpl_season_archives')
        .select('snapshot,season_name').eq('season_id', id).single();
      if (error) throw error;
      if (!data?.snapshot || !app.validateBackup(data.snapshot)) throw Error('The selected archive is incomplete');
      archiveName = data.season_name;
      app.archiveMode = true;
      app.data = structuredClone(data.snapshot);
      app.active = 'table';
      app.selectedTeam = null;
      app.seasonMode = 'season';
      app.render();
      app.toast('Viewing historical season: ' + archiveName);
    } catch (e) {
      app.toast('Could not open season archive: ' + (e.message||e));
      select.value = 'current';
    } finally { select.disabled = false; }
  });
  window.HPLSeasonHistory = {refresh};
  Promise.resolve(app.ready).then(ok => { if (ok) refresh(); });
  // Refresh the archived season dropdown after admin login (which calls loadCloud).
  const load = app.loadCloud.bind(app);
  app.loadCloud = async function () {
    if (app.archiveMode) return false;
    const ok = await load();
    if (ok) refresh();
    return ok;
  };
})();
