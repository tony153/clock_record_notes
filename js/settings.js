/* ==========================================================================
   settings.js —— 仅「设定」页（settings.html）特有的脚本：
   储存模式选择（API / 浏览器内置数据库）、表单回填与保存设定
   ========================================================================== */

let selectedMode = 'api';

function updateModeHint() {
    const hint = document.getElementById('mode-hint');
    if (selectedMode === 'local') {
        hint.textContent = '記錄只儲存於瀏覽器內置資料庫（IndexedDB），無需使用 API';
    } else {
        hint.textContent = '記錄將上傳至下方設定的 API 網址';
    }
}

function renderModeSelection() {
    document.querySelectorAll('.mode-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.mode === selectedMode);
    });
    updateModeHint();
}

function initSettings() {
    loadSettings();
    selectedMode = STORAGE_MODE;

    document.getElementById('api-input').value = API_URL;
    document.getElementById('compression-input').value = COMPRESSION_RATE;
    renderModeSelection();

    document.querySelectorAll('.mode-option').forEach(opt => {
        opt.addEventListener('click', () => {
            selectedMode = opt.dataset.mode;
            renderModeSelection();
        });
    });

    document.getElementById('save-settings-btn').addEventListener('click', () => {
        const newApi = document.getElementById('api-input').value.trim();
        const newCompression = document.getElementById('compression-input').value.trim();

        if (selectedMode === 'api' && !newApi) {
            showToast('請輸入有效的 API 網址', 'error');
            return;
        }
        if (!newCompression || newCompression < 0.1 || newCompression > 1) {
            showToast('壓縮率需介於 0.1 - 1.0', 'error');
            return;
        }

        API_URL = newApi;
        COMPRESSION_RATE = parseFloat(newCompression);
        STORAGE_MODE = selectedMode;
        localStorage.setItem(STORAGE_KEY_API, newApi);
        localStorage.setItem(STORAGE_KEY_COMPRESSION, newCompression);
        localStorage.setItem(STORAGE_KEY_MODE, selectedMode);

        showToast('設定已儲存 ✅', 'success');
    });
}

// ========== 清空離線模式記錄（二次確認後刪除 IndexedDB 資料） ==========
function initClearLocal() {
    document.getElementById('clear-local-btn').addEventListener('click', async () => {
        const confirmed = confirm('確定要清空離線模式記錄嗎？\n瀏覽器內置資料庫中的所有打卡記錄將被刪除，且無法恢復。');
        if (!confirmed) return;
        try {
            showLoading('正在清空...');
            await idbClearAllRecords();
            hideLoading();
            showToast('離線記錄已清空', 'success');
        } catch (err) {
            hideLoading();
            showToast('清空失敗：' + ((err && err.message) ? err.message : '未知錯誤'), 'error');
        }
    });
}

// ========== Initialization ==========
document.addEventListener('DOMContentLoaded', () => {
    initSettings();
    initClearLocal();
});
