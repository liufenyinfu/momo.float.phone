// 自动滚动快照备份与iOS拟态自由拖拽悬浮球脚本
(function () {
  const BACKUP_DB = 'App_Auto_Backup';
  const BACKUP_STORE = 'snapshots';
  const MAX_KEEP = 3;
  const MIN_INTERVAL = 12 * 60 * 60 * 1000;

  function openBackupDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(BACKUP_DB, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(BACKUP_STORE)) {
          db.createObjectStore(BACKUP_STORE, { keyPath: 'timestamp' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dumpAllDatabases() {
    if (!indexedDB.databases) return null;
    const dbs = await indexedDB.databases();
    const result = {};

    for (const info of dbs) {
      if (info.name === BACKUP_DB) continue;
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

  async function saveSnapshot() {
    const now = new Date();
    const hour = now.getHours();

    if (hour < 23 && hour >= 7) return;

    const lastTime = parseInt(localStorage.getItem('last_auto_backup_time') || '0', 10);
    if (Date.now() - lastTime < MIN_INTERVAL) return;

    try {
      const data = await dumpAllDatabases();
      if (!data || Object.keys(data).length === 0) return;

      const db = await openBackupDB();
      const tx = db.transaction(BACKUP_STORE, 'readwrite');
      const store = tx.objectStore(BACKUP_STORE);

      store.add({ timestamp: Date.now(), timeStr: now.toLocaleString(), data });

      const getAllKeys = store.getAllKeys();
      getAllKeys.onsuccess = () => {
        const keys = getAllKeys.result;
        if (keys.length > MAX_KEEP) {
          keys.sort((a, b) => a - b);
          const toDelete = keys.slice(0, keys.length - MAX_KEEP);
          toDelete.forEach((k) => store.delete(k));
        }
      };

      localStorage.setItem('last_auto_backup_time', Date.now().toString());
      console.log('[AutoBackup] 备份成功:', now.toLocaleString());
    } catch (e) {
      console.error('[AutoBackup] 备份失败:', e);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveSnapshot();
    }
  });

  async function performRestore() {
    try {
      const db = await openBackupDB();
      const tx = db.transaction(BACKUP_STORE, 'readonly');
      const store = tx.objectStore(BACKUP_STORE);
      const req = store.getAll();

      req.onsuccess = async () => {
        const list = req.result;
        if (!list || list.length === 0) {
          alert('暂无可用历史备份！');
          return;
        }
        list.sort((a, b) => b.timestamp - a.timestamp);
        const latest = list[0];

        const ok = confirm(`检测到最近快照备份：\n${latest.timeStr}\n\n确认用此数据一键回滚并刷新吗？`);
        if (!ok) return;

        for (const [dbName, stores] of Object.entries(latest.data)) {
          const targetReq = indexedDB.open(dbName);
          targetReq.onsuccess = () => {
            const targetDB = targetReq.result;
            for (const [sName, records] of Object.entries(stores)) {
              if (!targetDB.objectStoreNames.contains(sName)) continue;
              const writeTx = targetDB.transaction(sName, 'readwrite');
              const s = writeTx.objectStore(sName);
              s.clear();
              records.forEach((r) => s.add(r));
            }
          };
        }
        alert('恢复成功，页面正在重启...');
        location.reload();
      };
    } catch (e) {
      alert('恢复失败，详细信息见控制台');
      console.error(e);
    }
  }

  function injectFloatingBtn() {
    if (document.getElementById('auto-backup-restore-ball')) return;

    const ball = document.createElement('div');
    ball.id = 'auto-backup-restore-ball';

    const innerDot = document.createElement('div');
    innerDot.style.cssText = `
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.85);
      box-shadow: 0 0 6px rgba(255, 255, 255, 0.4);
      pointer-events: none;
      transition: all 0.2s ease;
    `;
    ball.appendChild(innerDot);

    Object.assign(ball.style, {
      position: 'fixed',
      right: '0px',
      bottom: '180px',
      width: '44px',
      height: '44px',
      borderRadius: '12px',
      background: 'rgba(30, 30, 30, 0.45)',
      backdropFilter: 'blur(16px)',
      webkitBackdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.15)',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
      zIndex: '999999',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      touchAction: 'none',
      userSelect: 'none',
      cursor: 'grab',
      transform: 'translateX(0)',
      transition: 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s'
    });

    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let currentX = window.innerWidth - 50;
    let currentY = window.innerHeight - 200;
    let hasMoved = false;
    let hideTimer = null;
    let isDocked = false;
    let dockSide = 'right';

    function setPos(x, y) {
      x = Math.max(0, Math.min(window.innerWidth - 44, x));
      y = Math.max(40, Math.min(window.innerHeight - 80, y));
      ball.style.left = x + 'px';
      ball.style.top = y + 'px';
      ball.style.right = 'auto';
      ball.style.bottom = 'auto';
      currentX = x;
      currentY = y;
    }

    function dock() {
      const mid = window.innerWidth / 2;
      isDocked = true;
      ball.style.transition = 'all 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
      if (currentX < mid) {
        dockSide = 'left';
        setPos(0, currentY);
        ball.style.transform = 'translateX(-26px)';
        ball.style.borderRadius = '0 10px 10px 0';
      } else {
        dockSide = 'right';
        setPos(window.innerWidth - 44, currentY);
        ball.style.transform = 'translateX(26px)';
        ball.style.borderRadius = '10px 0 0 10px';
      }
      ball.style.opacity = '0.4';
    }

    function undock() {
      isDocked = false;
      ball.style.transition = 'all 0.2s ease';
      ball.style.transform = 'translateX(0)';
      ball.style.opacity = '1';
      ball.style.borderRadius = '12px';
      resetTimer();
    }

    function resetTimer() {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(dock, 2500);
    }

    function onStart(e) {
      isDragging = true;
      hasMoved = false;
      clearTimeout(hideTimer);
      ball.style.transition = 'none';
      ball.style.opacity = '1';
      ball.style.cursor = 'grabbing';

      const touch = e.touches ? e.touches[0] : e;
      startX = touch.clientX - currentX;
      startY = touch.clientY - currentY;
    }

    function onMove(e) {
      if (!isDragging) return;
      const touch = e.touches ? e.touches[0] : e;
      const newX = touch.clientX - startX;
      const newY = touch.clientY - startY;

      if (Math.abs(newX - currentX) > 4 || Math.abs(newY - currentY) > 4) {
        hasMoved = true;
        if (isDocked) undock();
      }

      setPos(newX, newY);
    }

    function onEnd() {
      if (!isDragging) return;
      isDragging = false;
      ball.style.cursor = 'grab';

      if (!hasMoved) {
        if (isDocked) {
          undock();
        } else {
          performRestore();
        }
      } else {
        dock();
      }
    }

    ball.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);

    ball.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);

    document.body.appendChild(ball);
    setPos(currentX, currentY);
    resetTimer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectFloatingBtn);
  } else {
    injectFloatingBtn();
  }
})();
