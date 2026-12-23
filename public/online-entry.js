// The root remains the existing solo game: do not imply cloud saves are multiplayer.
(() => {
  const hud = document.getElementById('online-hud-entry');
  const note = document.getElementById('online-entry-note');
  const create = document.getElementById('online-create-entry');
  if (!hud || !note || !create) return;
  let running = false;
  async function refresh() {
    if (running) return;
    running = true;
    try {
      const response = await fetch('/online/status', {cache:'no-store'});
      if (!response.ok) throw new Error('status');
      const status = await response.json();
      if (typeof status.enabled !== 'boolean') throw new Error('status');
      if (status.enabled) {
        hud.textContent = '친구 월드 (5인) 접속';
        note.textContent = '같은 방 코드와 서로 다른 Google 계정으로 한 공간에서 플레이합니다.';
        create.textContent = '온라인 (5인) 접속';
      } else {
        hud.textContent = '친구 월드 · 서버 OFF';
        note.textContent = '서버 미활성 상태입니다. 솔로에서는 다른 기기의 유저가 보이지 않습니다.';
        create.textContent = '온라인 상태 확인';
      }
    } catch {
      hud.textContent = '친구 월드 · 상태 확인';
      note.textContent = '공유 월드 서버 상태를 확인하지 못했습니다. 온라인 화면에서 다시 확인하세요.';
      create.textContent = '온라인 상태 확인';
    } finally {
      running = false;
    }
  }
  refresh();
  document.addEventListener('visibilitychange', () => {if (!document.hidden) refresh();});
})();
