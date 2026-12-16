/* ==========================================================================
   add.js —— 仅「新增打卡」页（index.html）特有的脚本：
   实时时钟、选择/压缩图片、EXIF 时间显示、提交打卡（API / 离线模式）
   ========================================================================== */

// ========== 本页状态 ==========
let currentFileData = null;
let currentPhotoTime = null;

// ========== Clock ==========
function startClock() {
    function update() {
        const now = new Date();
        const timeStr = now.toLocaleTimeString('zh-TW', { hour12: false });
        const dateStr = now.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
        document.getElementById('current-time').textContent = timeStr;
        document.getElementById('current-date').textContent = dateStr;
    }
    update();
    setInterval(update, 1000);
}

// ========== Add Record ==========
function initAddRecord() {
    const fileInput = document.getElementById('file-input');
    const previewImg = document.getElementById('preview-img');
    const removeBtn = document.getElementById('remove-btn');
    const uploadArea = document.getElementById('upload-area');
    const submitBtn = document.getElementById('submit-btn');
    const optCamera = document.getElementById('opt-camera');
    const optGallery = document.getElementById('opt-gallery');

    // Camera option
    optCamera.addEventListener('click', () => {
        fileInput.setAttribute('capture', 'environment');
        fileInput.click();
    });

    // Gallery option
    optGallery.addEventListener('click', () => {
        fileInput.removeAttribute('capture');
        fileInput.click();
    });

    // File selected
    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file || !file.type.startsWith('image/')) return;

        showLoading('處理圖片中...');

        try {
            // Read EXIF data
            const arrayBuffer = await file.arrayBuffer();
            const exifTime = parseEXIFDateTime(arrayBuffer);

            // Compress image
            const result = await compressImage(file, COMPRESSION_RATE);

            currentFileData = {
                name: file.name,
                type: file.type,
                contents: result.base64
            };

            // Show preview
            previewImg.src = result.previewUrl;
            previewImg.style.display = 'block';
            removeBtn.style.display = 'flex';
            uploadArea.classList.add('has-image');
            submitBtn.disabled = false;

            // Show EXIF time if available
            const photoTimeInfo = document.getElementById('photo-time-info');
            if (exifTime) {
                currentPhotoTime = exifTime;
                document.getElementById('photo-exif-time').textContent = exifTime;
                photoTimeInfo.classList.add('show');
            } else {
                // Fallback to file modified time
                const fileTime = new Date(file.lastModified).toLocaleString('zh-TW', {
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                });
                currentPhotoTime = fileTime;
                document.getElementById('photo-exif-time').textContent = fileTime + ' (檔案修改時間)';
                photoTimeInfo.classList.add('show');
            }

            showToast('圖片已壓縮 ✓', 'success');
        } catch (err) {
            console.error(err);
            showToast('圖片處理失敗: ' + err.message, 'error');
        }

        hideLoading();
    });

    // Remove image
    removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        resetUploadArea();
    });

    // Submit
    submitBtn.addEventListener('click', () => {
        if (!currentFileData) {
            showToast('請先選擇圖片', 'error');
            return;
        }

        // Use photo time if available, otherwise current time
        const timestamp = currentPhotoTime || getCurrentTimestamp();

        if (STORAGE_MODE === 'local') {
            submitLocalRecord(currentFileData, timestamp);
            return;
        }

        if (!API_URL) {
            showToast('請先到設定頁面輸入 API 網址', 'error');
            return;
        }
        submitRecord(currentFileData, timestamp);
    });

    // Ripple effect on submit button
    submitBtn.addEventListener('click', function(e) {
        const ripple = document.createElement('span');
        ripple.classList.add('btn-ripple');
        const rect = this.getBoundingClientRect();
        ripple.style.left = (e.clientX - rect.left) + 'px';
        ripple.style.top = (e.clientY - rect.top) + 'px';
        ripple.style.width = ripple.style.height = Math.max(rect.width, rect.height) + 'px';
        this.appendChild(ripple);
        setTimeout(() => ripple.remove(), 600);
    });
}

function resetUploadArea() {
    const previewImg = document.getElementById('preview-img');
    const removeBtn = document.getElementById('remove-btn');
    const uploadArea = document.getElementById('upload-area');
    const submitBtn = document.getElementById('submit-btn');
    const photoTimeInfo = document.getElementById('photo-time-info');

    previewImg.style.display = 'none';
    previewImg.src = '';
    removeBtn.style.display = 'none';
    uploadArea.classList.remove('has-image');
    submitBtn.disabled = true;
    photoTimeInfo.classList.remove('show');
    currentFileData = null;
    currentPhotoTime = null;
    document.getElementById('file-input').value = '';
}

// ========== 提交到 API ==========
function submitRecord(fileData, timestamp) {
    showLoading('上傳中...');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_URL, true);
    xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');

    const params = `name=${encodeURIComponent(fileData.name)}&type=${encodeURIComponent(fileData.type)}&contents=${encodeURIComponent(fileData.contents)}&timestamp=${encodeURIComponent(timestamp)}`;

    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
            hideLoading();
            if (xhr.status === 200) {
                showToast('上傳成功 ✅', 'success');
                resetUploadArea();
            } else {
                showToast('上傳失敗 (' + xhr.status + ')', 'error');
            }
        }
    };

    xhr.onerror = function() {
        hideLoading();
        showToast('網路錯誤，請檢查連線', 'error');
    };

    xhr.send(params);
}

// ========== 提交到浏览器内置数据库（离线模式） ==========
async function submitLocalRecord(fileData, timestamp) {
    showLoading('儲存中...');

    try {
        await idbPutRecord({
            name: fileData.name,
            type: 'image/jpeg',
            image: 'data:image/jpeg;base64,' + fileData.contents,
            time: timestamp,
            createdAt: Date.now()
        });
        hideLoading();
        showToast('已儲存到本機 ✅', 'success');
        resetUploadArea();
    } catch (err) {
        hideLoading();
        showToast('儲存失敗: ' + err.message, 'error');
    }
}

// ========== Initialization ==========
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    startClock();
    initAddRecord();
});
