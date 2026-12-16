/* ==========================================================================
   common.js —— 三个页面共用的脚本：全局设定读写、储存模式（API / 浏览器内置
   IndexedDB）、IndexedDB 封装、EXIF 解析、图片压缩、时间戳、
   Loading/Toast、防双击缩放
   ========================================================================== */

// ========== Global State ==========
let API_URL = '';
let COMPRESSION_RATE = 0.8;
let STORAGE_MODE = 'api';   // 'api' = 使用 API；'local' = 浏览器内置数据库（离线模式）

const STORAGE_KEY_API = 'user_api_url';
const STORAGE_KEY_COMPRESSION = 'image_compression_rate';
const STORAGE_KEY_MODE = 'storage_mode';

// ========== Settings（从 localStorage 读取共用设定） ==========
function loadSettings() {
    const savedApi = localStorage.getItem(STORAGE_KEY_API);
    if (savedApi) API_URL = savedApi;

    const savedCompression = localStorage.getItem(STORAGE_KEY_COMPRESSION);
    if (savedCompression) COMPRESSION_RATE = parseFloat(savedCompression);

    const savedMode = localStorage.getItem(STORAGE_KEY_MODE);
    if (savedMode === 'api' || savedMode === 'local') STORAGE_MODE = savedMode;
}

// ========== IndexedDB（离线模式：浏览器内置数据库） ==========
const IDB_NAME = 'checkin_records_db';
const IDB_STORE = 'records';
const IDB_VERSION = 1;

function openCheckinDB() {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('瀏覽器不支持 IndexedDB'));
            return;
        }
        const request = indexedDB.open(IDB_NAME, IDB_VERSION);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
                db.createObjectStore(IDB_STORE, { keyPath: 'id', autoIncrement: true });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('資料庫被其他頁面鎖定'));
    });
}

function idbPutRecord(record) {
    return openCheckinDB().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.onabort = () => { db.close(); reject(tx.error); };
    }));
}

function idbGetAllRecords() {
    return openCheckinDB().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const request = tx.objectStore(IDB_STORE).getAll();
        request.onsuccess = () => { db.close(); resolve(request.result || []); };
        request.onerror = () => { db.close(); reject(request.error); };
    }));
}

function idbClearAllRecords() {
    return openCheckinDB().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.onabort = () => { db.close(); reject(tx.error); };
    }));
}

// ========== EXIF Parser ==========
function parseEXIFDateTime(arrayBuffer) {
    try {
        const view = new DataView(arrayBuffer);

        // Check JPEG SOI marker
        if (view.getUint16(0) !== 0xFFD8) return null;

        let offset = 2;
        const length = view.byteLength;

        while (offset < length) {
            if (view.getUint16(offset) === 0xFFE1) { // APP1 marker
                const exifBlock = offset + 4;

                // Check "Exif\0\0"
                const exifStr = String.fromCharCode(
                    view.getUint8(exifBlock),
                    view.getUint8(exifBlock + 1),
                    view.getUint8(exifBlock + 2),
                    view.getUint8(exifBlock + 3)
                );
                if (exifStr !== 'Exif') return null;

                const tiffOffset = exifBlock + 6;
                const bigEndian = view.getUint16(tiffOffset) === 0x4D4D;
                const getUint16 = (o) => view.getUint16(o, !bigEndian);
                const getUint32 = (o) => view.getUint32(o, !bigEndian);

                const ifdOffset = tiffOffset + getUint32(tiffOffset + 4);
                const numEntries = getUint16(ifdOffset);

                for (let i = 0; i < numEntries; i++) {
                    const entryOffset = ifdOffset + 2 + (i * 12);
                    const tag = getUint16(entryOffset);

                    // Tag 0x9003 = DateTimeOriginal
                    if (tag === 0x9003) {
                        const valueOffset = getUint32(entryOffset + 8);
                        const strOffset = tiffOffset + valueOffset;
                        let dateStr = '';
                        for (let j = 0; j < 19; j++) {
                            dateStr += String.fromCharCode(view.getUint8(strOffset + j));
                        }
                        // Format: "2025:07:24 10:07:30" -> "2025-07-24 10:07:30"
                        return dateStr.replace(/(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
                    }
                }
                return null;
            }

            // Move to next marker
            const markerLength = view.getUint16(offset + 2);
            offset += 2 + markerLength;
        }
        return null;
    } catch (e) {
        console.warn('EXIF parse error:', e);
        return null;
    }
}

// ========== Image Compression ==========
function compressImage(file, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const MAX_WIDTH = 1024;
                const MAX_HEIGHT = 1024;
                let scale = Math.min(1, MAX_WIDTH / img.width, MAX_HEIGHT / img.height);

                const canvas = document.createElement('canvas');
                canvas.width = img.width * scale;
                canvas.height = img.height * scale;

                const ctx = canvas.getContext('2d');
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                try {
                    const dataUrl = canvas.toDataURL('image/jpeg', quality);
                    const base64 = dataUrl.split(',')[1];
                    resolve({
                        base64: base64,
                        previewUrl: dataUrl,
                        width: canvas.width,
                        height: canvas.height
                    });
                } catch (err) {
                    reject(err);
                }
            };
            img.onerror = () => reject(new Error('圖片載入失敗'));
            img.src = e.target.result;
        };
        reader.onerror = () => reject(new Error('檔案讀取失敗'));
        reader.readAsDataURL(file);
    });
}

// ========== Timestamp ==========
function getCurrentTimestamp() {
    const now = new Date();
    return now.toLocaleDateString('zh-TW') + ' ' + now.toLocaleTimeString('zh-TW', { hour12: false });
}

// ========== Loading & Toast ==========
function showLoading(message = '載入中...') {
    const overlay = document.getElementById('loading-overlay');
    document.getElementById('loading-text').textContent = message;
    overlay.classList.add('show');
}

function hideLoading() {
    document.getElementById('loading-overlay').classList.remove('show');
}

function showToast(message, type = '') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast ' + type;

    // Force reflow
    toast.offsetHeight;
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 2500);
}

// ========== Prevent zoom on double tap ==========
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
        e.preventDefault();
    }
    lastTouchEnd = now;
}, false);
