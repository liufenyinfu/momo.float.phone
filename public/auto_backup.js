// 自动按时长提醒备份与本地落盘脚本
(function () {
  const CHECK_INTERVAL = 60 * 1000;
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
      if (!data) return;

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
      console.error('导出失败', e);
    }
  }

  setInterval(() => {
    let accumulated = parseInt(localStorage.getItem('accumulated_usage_time') || '0', 10);
    accumulated += CHECK_INTERVAL;
    localStorage.setItem('accumulated_usage_time', accumulated.toString());

    if (accumulated >= THREE_HOURS_MS) {
      const ok = confirm('已累计使用超过 3 小时，是否立即导出完整备份到手机？');
      if (ok) {
        exportBackupFile();
      }
      localStorage.setItem('accumulated_usage_time', '0');
    }
  }, CHECK_INTERVAL);
})();