// 累计3小时自动模拟原生导出
(function () {
  const CHECK_INTERVAL = 1000;
  const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
  
  let isPageActive = document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => {
    isPageActive = document.visibilityState === 'visible';
  });

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function findElementByText(text, selector = '*') {
    const elements = Array.from(document.querySelectorAll(selector));
    return elements.reverse().find((el) => el.textContent && el.textContent.trim() === text && el.offsetParent !== null);
  }

  async function autoNativeExport() {
    try {
      // 1. 点底部齿轮图标（设置）
      const settingIcon = document.querySelector('img[src*="setting"]') || 
                          Array.from(document.querySelectorAll('div, button, img')).find((el) => {
                            const src = el.getAttribute('src') || '';
                            const cls = el.className || '';
                            return src.includes('setting') || (typeof cls === 'string' && cls.includes('setting'));
                          });
      if (settingIcon) {
        settingIcon.click();
      } else {
        const textSetting = findElementByText('设置');
        if (textSetting) textSetting.click();
      }
      await sleep(600);

      // 2. 点数据管理
      const dataManageBtn = findElementByText('数据管理');
      if (dataManageBtn) {
        dataManageBtn.click();
      } else {
        const fuzzy = Array.from(document.querySelectorAll('*')).find((el) => el.textContent && el.textContent.includes('数据管理') && el.children.length === 0);
        if (fuzzy) fuzzy.click();
      }
      await sleep(600);

      // 3. 点导出备份按钮
      const exportBtn = findElementByText('导出备份') || 
                        Array.from(document.querySelectorAll('*')).find((el) => el.textContent && el.textContent.includes('导出备份') && el.children.length === 0);
      if (exportBtn) {
        exportBtn.click();
      }
      await sleep(600);

      // 4. 点弹窗确认导出
      const confirmBtn = findElementByText('确认导出') || 
                         Array.from(document.querySelectorAll('button, div')).find((el) => el.textContent && el.textContent.trim() === '确认导出');
      if (confirmBtn) {
        confirmBtn.click();
      }
    } catch (err) {
      console.error('模拟点击导出流程失败:', err);
    }
  }

  setInterval(() => {
    if (!isPageActive) return;
    let accumulated = parseInt(localStorage.getItem('accumulated_native_backup_ms') || '0', 10);
    accumulated += CHECK_INTERVAL;
    localStorage.setItem('accumulated_native_backup_ms', accumulated.toString());

    if (accumulated >= THREE_HOURS_MS) {
      const ok = confirm('已累计使用超过 3 小时，是否立即自动导出官方备份？');
      if (ok) {
        autoNativeExport();
      }
      localStorage.setItem('accumulated_native_backup_ms', '0');
    }
  }, CHECK_INTERVAL);
})();