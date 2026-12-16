/* ==========================================================================
   home.js —— 仅「打卡记录」主页（home.html）特有的脚本：
   记录列表加载与渲染、详情面板（支持 API 模式与浏览器内置数据库离线模式）
   ========================================================================== */

// ========== 本页状态 ==========
let localRecordCache = [];

// ========== Records List ==========
function loadRecords() {
    if (STORAGE_MODE === 'local') {
        loadLocalRecords();
        return;
    }

    if (!API_URL) {
        showToast('請先設定 API 網址', 'error');
        return;
    }

    showLoading('載入記錄中...');

    const xhr = new XMLHttpRequest();
    xhr.open('GET', API_URL + '?action=getRecords', true);

    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
            hideLoading();
            if (xhr.status === 200) {
                try {
                    const records = JSON.parse(xhr.responseText);
                    renderRecords(records, 'api');
                    showToast('載入成功', 'success');
                } catch (err) {
                    showToast('資料格式錯誤', 'error');
                }
            } else {
                showToast('載入失敗 (' + xhr.status + ')', 'error');
            }
        }
    };

    xhr.onerror = function() {
        hideLoading();
        showToast('網路錯誤', 'error');
    };

    xhr.send();
}

// ========== 离线模式：从浏览器内置数据库读取 ==========
async function loadLocalRecords() {
    showLoading('載入記錄中...');

    try {
        const rows = await idbGetAllRecords();
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        localRecordCache = rows;

        const records = rows.map(r => ({ '檔名': r.name, '前端記錄時間': r.time }));
        hideLoading();
        renderRecords(records, 'local');
        showToast('載入成功', 'success');
    } catch (err) {
        hideLoading();
        showToast('讀取本機記錄失敗', 'error');
    }
}

function renderRecords(records, source) {
    const container = document.getElementById('records-container');

    if (!records || records.length === 0) {
        container.innerHTML = `
            <div class="card" style="animation-delay: 0.1s;">
                <div class="empty-state">
                    <div class="empty-icon">📋</div>
                    <div>暫無打卡記錄</div>
                </div>
            </div>
        `;
        return;
    }

    let html = '<div class="card" style="padding: 8px 0; animation-delay: 0.1s;">';
    records.forEach((item, index) => {
        const formattedTime = formatTime(item['前端記錄時間']);
        const viewAction = source === 'local'
            ? 'viewLocalRecord(' + index + ')'
            : "viewRecord('" + item['檔名'] + "', '" + item['前端記錄時間'] + "')";
        html += `
            <div class="record-item" style="animation-delay: ${0.05 + index * 0.05}s;">
                <div class="record-time">${formattedTime}</div>
                <div class="record-actions">
                    <button class="action-btn view-btn" onclick="${viewAction}">查看</button>
                </div>
            </div>
        `;
    });
    html += '</div>';
    container.innerHTML = html;
}

function formatTime(isoString) {
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return isoString;

        const formatter = new Intl.DateTimeFormat('zh-HK', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
            timeZone: 'Asia/Hong_Kong'
        });
        return formatter.format(date).replace(/(\d{4})-(\d{2})-(\d{2})/, '$1/$2/$3');
    } catch (e) {
        return isoString;
    }
}

// ========== Detail Panel ==========
function initDetailPanel() {
    document.getElementById('detail-close').addEventListener('click', closeDetailPanel);
    document.getElementById('detail-panel').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeDetailPanel();
    });
}

function viewRecord(filename, time) {
    if (!API_URL) {
        showToast('請先設定 API 網址', 'error');
        return;
    }

    showLoading('載入圖片...');

    const xhr = new XMLHttpRequest();
    xhr.open('GET', API_URL + '?action=getImage&name=' + encodeURIComponent(filename), true);

    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
            hideLoading();
            if (xhr.status === 200) {
                document.getElementById('detail-image').src = xhr.responseText;
                document.getElementById('detail-time').textContent = formatTime(time);
                document.getElementById('detail-panel').classList.add('show');
            } else {
                showToast('載入圖片失敗', 'error');
            }
        }
    };

    xhr.send();
}

// ========== 离线模式：查看本機圖片 ==========
function viewLocalRecord(index) {
    const rec = localRecordCache[index];
    if (!rec) {
        showToast('記錄不存在', 'error');
        return;
    }
    document.getElementById('detail-image').src = rec.image || '';
    document.getElementById('detail-time').textContent = formatTime(rec.time);
    document.getElementById('detail-panel').classList.add('show');
}

function closeDetailPanel() {
    document.getElementById('detail-panel').classList.remove('show');
    setTimeout(() => {
        document.getElementById('detail-image').src = '';
    }, 300);
}

// ========== Initialization ==========
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    initDetailPanel();

    // Refresh button
    document.getElementById('refresh-btn').addEventListener('click', () => {
        loadRecords();
    });

    // Auto load records when opening the home page
    setTimeout(() => loadRecords(), 300);
});
