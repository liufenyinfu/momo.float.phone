// iOS拟态悬浮球（长条贴边/圆角方套圆）+ 在线时长 + 自动/手动导出本地
(function () {
  const CHECK_INTERVAL = 1000;
  const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

  async function dumpAllDatabases() {
    if (!indexedDB.databases) return null;
    const dbs = await indexedDB.databases();
    const result = {};
    for (const info of dbs) {
      result[info.name] = await dumpSingleDB(info.name);
    }
    return result;
  }

  function dumpSingleDB(dbName) {
    return new Promise((resolve) => {
      const req = indexedDB.open(dbName);
      req.onsuccess = async () => {
        const db = req.result;
        const stores = Array.from(db.objectStoreNames);
        const data = {};
        for (const store of stores) {
          data[store] = await new Promise((res) => {
            const tx = db.transaction(store, 'readonly');
            const getAll = tx.objectStore(store).getAll();
            getAll.onsuccess = () => res(getAll.result);
            getAll.onerror = () => res([]);
          });
        }
        db.close();
        resolve(data);
      };
      req.onerror = () => resolve(null);
    });
  }

  async function exportBackupFile() {
    try {
      const data = await dumpAllDatabases();
      if (!data) {
        alert('未获取到数据库内容');
        return;
      }
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const timeStr = new Date().toISOString().replace(/[:.]/g, '-');
      a.href = url;
      a.download = `App_Backup_${timeStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert('导出失败，详细信息见控制台');
      console.error(e);
    }
  }

  let isPageActive = document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => {
    isPageActive = document.visibilityState === 'visible';
  });

  setInterval(() => {
    if (!isPageActive) return;
    let accumulated = parseInt(localStorage.getItem('accumulated_active_ms') || '0', 10);
    accumulated += CHECK_INTERVAL;
    localStorage.setItem('accumulated_active_ms', accumulated.toString());

    if (accumulated >= THREE_HOURS_MS) {
      if (confirm('已累计连续在线超过 3 小时，是否立即导出完整备份到手机？')) {
        exportBackupFile();
      }
      localStorage.setItem('accumulated_active_ms', '0');
    }
  }, CHECK_INTERVAL);

  function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${hrs}小时${mins}分${secs}秒`;
  }

  function injectAssistiveTouch() {
    if (document.getElementById('ios-backup-ball')) return;

    const ball = document.createElement('div');
    ball.id = 'ios-backup-ball';
    Object.assign(ball.style, {
      position: 'fixed',
      right: '10px',
      bottom: '160px',
      width: '46px',
      height: '46px',
      borderRadius: '13px',
      background: 'rgba(28, 28, 30, 0.65)',
      backdropFilter: 'blur(16px)',
      webkitBackdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.15)',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.3)',
      zIndex: '999999',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      touchAction: 'none',
      userSelect: 'none',
      cursor: 'grab',
      transition: 'all 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)',
      opacity: '0.85'
    });

    ball.innerHTML = `
      <div style="width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,0.85);box-shadow:0 0 6px rgba(255,255,255,0.4);pointer-events:none;"></div>
    `;

    const menu = document.createElement('div');
    Object.assign(menu.style, {
      position: 'fixed',
      display: 'none',
      zIndex: '1000000',
      width: '210px',
      padding: '14px',
      background: 'rgba(28, 28, 30, 0.85)',
      backdropFilter: 'blur(20px)',
      webkitBackdropFilter: 'blur(20px)',
      border: '1px solid rgba(255, 255, 255, 0.15)',
      borderRadius: '16px',
      boxShadow: '0 12px 32px rgba(0,0,0,0.4)',
      color: '#fff',
      fontSize: '13px',
      boxSizing: 'border-box'
    });

    menu.innerHTML = `
      <div style="font-weight:600;margin-bottom:6px;color:#f0f0f0;">在线时长记录</div>
      <div id="backup-time-display" style="font-size:12px;color:#aaa;margin-bottom:12px;">--</div>
      <button id="backup-btn-export" style="width:100%;height:32px;background:#007AFF;border:none;border-radius:8px;color:#fff;font-size:12px;font-weight:500;cursor:pointer;margin-bottom:8px;">一键导出数据</button>
      <button id="backup-btn-close" style="width:100%;height:28px;background:transparent;border:1px solid rgba(255,255,255,0.2);border-radius:8px;color:#ccc;font-size:11px;cursor:pointer;">关闭面板</button>
    `;

    document.body.appendChild(ball);
    document.body.appendChild(menu);

    let isDragging = false;
    let startX = 0, startY = 0;
    let currentX = window.innerWidth - 54;
    let currentY = window.innerHeight - 200;
    let hasMoved = false;
    let idleTimer = null;
    let isDocked = false;

    function setPos(x, y) {
      x = Math.max(0, Math.min(window.innerWidth - 46, x));
      y = Math.max(40, Math.min(window.innerHeight - 60, y));
      ball.style.left = x + 'px';
      ball.style.top = y + 'px';
      ball.style.right = 'auto';
      ball.style.bottom = 'auto';
      currentX = x;
      currentY = y;
    }

    function dock() {
      if (menu.style.display === 'block') return;
      isDocked = true;
      ball.style.transition = 'all 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
      ball.style.width = '6px';
      ball.style.height = '48px';
      ball.style.borderRadius = '3px';
      ball.innerHTML = '';
      
      const mid = window.innerWidth / 2;
      if (currentX < mid) {
        setPos(0, currentY);
      } else {
        setPos(window.innerWidth - 6, currentY);
      }
      ball.style.opacity = '0.35';
    }

    function undock() {
      isDocked = false;
      ball.style.transition = 'all 0.2s ease';
      ball.style.width = '46px';
      ball.style.height = '46px';
      ball.style.borderRadius = '13px';
      ball.innerHTML = `
        <div style="width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,0.85);box-shadow:0 0 6px rgba(255,255,255,0.4);pointer-events:none;"></div>
      `;
      ball.style.opacity = '0.85';
      resetIdle();
    }

    function resetIdle() {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(dock, 3000);
    }

    function openMenu() {
      undock();
      const ms = parseInt(localStorage.getItem('accumulated_active_ms') || '0', 10);
      menu.querySelector('#backup-time-display').innerText = formatTime(ms);

      let left = currentX - 170;
      let top = currentY - 60;
      left = Math.max(10, Math.min(window.innerWidth - 220, left));
      top = Math.max(50, Math.min(window.innerHeight - 160, top));

      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
      menu.style.display = 'block';
    }

    function onStart(e) {
      isDragging = true;
      hasMoved = false;
      clearTimeout(idleTimer);
      ball.style.transition = 'none';
      ball.style.opacity = '1';
      const t = e.touches ? e.touches[0] : e;
      startX = t.clientX - currentX;
      startY = t.clientY - currentY;
    }

    function onMove(e) {
      if (!isDragging) return;
      const t = e.touches ? e.touches[0] : e;
      const nx = t.clientX - startX;
      const ny = t.clientY - startY;
      if (Math.abs(nx - currentX) > 4 || Math.abs(ny - currentY) > 4) {
        hasMoved = true;
        if (isDocked) undock();
      }
      setPos(nx, ny);
    }

    function onEnd() {
      if (!isDragging) return;
      isDragging = false;
      if (!hasMoved) {
        if (isDocked) {
          undock();
        } else {
          openMenu();
        }
      } else {
        resetIdle();
      }
    }

    ball.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    ball.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);

    menu.querySelector('#backup-btn-export').onclick = () => {
      exportBackupFile();
      menu.style.display = 'none';
      resetIdle();
    };
    menu.querySelector('#backup-btn-close').onclick = () => {
      menu.style.display = 'none';
      resetIdle();
    };

    setPos(currentX, currentY);
    resetIdle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectAssistiveTouch);
  } else {
    injectAssistiveTouch();
  }
})();