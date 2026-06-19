/* ==============================
   消息收集箱 - 核心逻辑
   ============================== */

// ---- IndexedDB ----
const DB_NAME = 'msg_collector';
const DB_VERSION = 1;
const STORE_NAME = 'messages';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const store = e.target.result.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      store.createIndex('timestamp', 'timestamp', { unique: false });
      store.createIndex('synced', 'synced', { unique: false });
    };
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}

async function addMessage(msg) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).add(msg);
    tx.oncomplete = () => resolve();
    tx.onerror = e => reject(e.target.error);
  });
}

async function getAllMessages() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = e => reject(e.target.error);
  });
}

async function getRecentMessages(limit) {
  const all = await getAllMessages();
  all.sort((a, b) => b.timestamp - a.timestamp);
  return all.slice(0, limit || 20);
}

async function searchMessages(query) {
  const all = await getAllMessages();
  all.sort((a, b) => b.timestamp - a.timestamp);
  if (!query) return all;
  const q = query.toLowerCase();
  return all.filter(m =>
    (m.content && m.content.toLowerCase().includes(q)) ||
    (m.source && m.source.toLowerCase().includes(q))
  );
}

async function deleteMessage(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = e => reject(e.target.error);
  });
}

async function clearAllMessages() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = e => reject(e.target.error);
  });
}

async function getStats() {
  const all = await getAllMessages();
  const total = all.length;
  const synced = all.filter(m => m.synced).length;
  const earliest = total > 0 ? Math.min(...all.map(m => m.timestamp)) : null;
  return { total, synced, earliest };
}

// ---- 日期格式化 ----
function formatTime(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function formatDate(ts) {
  const d = new Date(ts);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today - 86400000);
  const dateOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (dateOnly.getTime() === today.getTime()) return '今天';
  if (dateOnly.getTime() === yesterday.getTime()) return '昨天';
  const pad = n => String(n).padStart(2, '0');
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function formatDateTime(ts) {
  return formatDate(ts) + ' ' + formatTime(ts);
}

function groupByDate(messages) {
  const groups = {};
  for (const m of messages) {
    const key = formatDate(m.timestamp);
    if (!groups[key]) groups[key] = [];
    groups[key].push(m);
  }
  return groups;
}

// ---- API 连接器（占位 — 后续接入金山文档/腾讯文档） ----
const apiConnector = {
  _config: {
    endpoint: '',
    apiKey: '',
  },

  init() {
    try {
      const saved = localStorage.getItem('api_config');
      if (saved) Object.assign(this._config, JSON.parse(saved));
    } catch(e) { /* ignore */ }
  },

  getConfig() {
    return { ...this._config };
  },

  saveConfig(config) {
    Object.assign(this._config, config);
    localStorage.setItem('api_config', JSON.stringify(this._config));
  },

  // ---- TODO: 提供 API 信息后实现以下方法 ----
  async testConnection() {
    if (!this._config.endpoint) {
      return { ok: false, error: '请先填写 API 端点地址' };
    }
    // TODO: 替换为真实的 API 测试逻辑
    return { ok: false, error: 'API 尚未对接 — 请提供金山文档/腾讯文档的 API 信息后实现' };
  },

  async syncMessage(msg) {
    // TODO: 将单条消息写入云端文档
    throw new Error('API 未对接');
  },

  async syncAll() {
    // TODO: 将本地所有消息批量同步到云端
    throw new Error('API 未对接');
  },

  isConfigured() {
    return !!(this._config.endpoint && this._config.apiKey);
  }
};

// ---- 导出 ----
async function exportCSV() {
  const messages = await getAllMessages();
  if (messages.length === 0) { alert('暂无消息可导出'); return; }
  const BOM = '\uFEFF';
  let csv = BOM + '时间,来源,内容,已同步\n';
  messages.sort((a, b) => a.timestamp - b.timestamp);
  for (const m of messages) {
    const time = formatDateTime(m.timestamp);
    const source = (m.source || '').replace(/"/g, '""');
    const content = (m.content || '').replace(/"/g, '""');
    csv += '"' + time + '","' + source + '","' + content + '","' + (m.synced ? '是' : '否') + '"\n';
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, '消息导出_' + new Date().toISOString().slice(0,10) + '.csv');
}

async function exportExcel() {
  const messages = await getAllMessages();
  if (messages.length === 0) { alert('暂无消息可导出'); return; }
  messages.sort((a, b) => a.timestamp - b.timestamp);
  const data = messages.map(m => ({
    '时间': formatDateTime(m.timestamp),
    '来源': m.source || '',
    '内容': m.content || '',
    '已同步': m.synced ? '是' : '否',
  }));
  if (typeof XLSX !== 'undefined') {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, '消息');
    const wbBytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    downloadBlob(new Blob([wbBytes], { type: 'application/octet-stream' }), '消息导出_' + new Date().toISOString().slice(0,10) + '.xlsx');
  } else {
    alert('Excel 导出库未加载，将使用 CSV 格式导出');
    await exportCSV();
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---- 应用 UI ----
const app = {
  currentView: 'inbox',

  async init() {
    apiConnector.init();
    this.showView('inbox');
    this.renderInbox();
    this.updateStats();
  },

  showView(name) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
    document.getElementById('view-' + name).classList.add('active');
    const tab = document.querySelector('.tab-btn[data-view="' + name + '"]');
    if (tab) tab.classList.add('active');
    this.currentView = name;
    if (name === 'history') {
      this.renderHistory('');
    }
    if (name === 'settings') {
      this.showApiConfig();
    }
  },

  async renderInbox() {
    const list = document.getElementById('inbox-list');
    const msgs = await getRecentMessages(20);
    if (msgs.length === 0) {
      list.innerHTML = '<div class="empty-state">' +
        '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' +
        '<p>暂无消息</p>' +
        '<p class="hint">在上方输入框粘贴消息后保存</p></div>';
      return;
    }
    list.innerHTML = msgs.map(m =>
      '<div class="msg-item" data-id="' + m.id + '">' +
        '<div class="msg-time">' + formatDateTime(m.timestamp) + '</div>' +
        (m.source ? '<div class="msg-source">' + escHtml(m.source) + '</div>' : '') +
        '<div class="msg-content">' + escHtml(m.content) + '</div>' +
        '<div class="msg-actions">' +
          (m.synced
            ? '<span class="badge badge-ok">已同步</span>'
            : '<span class="badge badge-pending">未同步</span>') +
          '<button class="btn-icon" onclick="app.deleteMsg(' + m.id + ')" title="删除">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>'
    ).join('');
  },

  async saveMessage() {
    const input = document.getElementById('msg-input');
    const source = document.getElementById('msg-source');
    const content = input.value.trim();
    if (!content) { alert('请输入消息内容'); return; }
    const msg = {
      content: content,
      source: source.value.trim() || '',
      timestamp: Date.now(),
      synced: false,
    };
    await addMessage(msg);
    input.value = '';
    await this.renderInbox();
    this.updateStats();
  },

  async deleteMsg(id) {
    if (!confirm('确定删除这条消息？')) return;
    await deleteMessage(id);
    await this.renderInbox();
    this.updateStats();
  },

  async renderHistory(query) {
    query = query || '';
    document.getElementById('history-search').value = query;
    const list = document.getElementById('history-list');
    const msgs = await searchMessages(query);
    if (msgs.length === 0) {
      list.innerHTML = '<div class="empty-state">' +
        '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>' +
        '<p>' + (query ? '未找到匹配的消息' : '暂无历史消息') + '</p></div>';
      return;
    }
    const groups = groupByDate(msgs);
    let html = '';
    for (const [date, items] of Object.entries(groups)) {
      html += '<div class="date-group"><div class="date-label">' + date + '</div>';
      html += items.map(m =>
        '<div class="msg-item" data-id="' + m.id + '">' +
          '<div class="msg-time">' + formatTime(m.timestamp) + '</div>' +
          (m.source ? '<div class="msg-source">' + escHtml(m.source) + '</div>' : '') +
          '<div class="msg-content">' + escHtml(m.content) + '</div>' +
          '<div class="msg-actions">' +
            (m.synced
              ? '<span class="badge badge-ok">已同步</span>'
              : '<span class="badge badge-pending">未同步</span>') +
            '<button class="btn-icon" onclick="app.deleteMsg(' + m.id + ')" title="删除">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>'
      ).join('');
      html += '</div>';
    }
    list.innerHTML = html;
  },

  async updateStats() {
    const stats = await getStats();
    document.getElementById('stat-total').textContent = stats.total;
    document.getElementById('stat-synced').textContent = stats.synced;
    if (stats.earliest) {
      document.getElementById('stat-earliest').textContent = formatDateTime(stats.earliest);
    }
    const headEl = document.getElementById('header-count');
    if (headEl) headEl.textContent = stats.total + ' 条';
  },

  async handleExportExcel() {
    await exportExcel();
  },

  async handleExportCSV() {
    await exportCSV();
  },

  async handleClearAll() {
    if (!confirm('确定要清空所有消息吗？此操作不可撤销。')) return;
    if (!confirm('再次确认：清空所有消息？')) return;
    await clearAllMessages();
    await this.renderInbox();
    await this.renderHistory('');
    this.updateStats();
    alert('所有消息已清空');
  },

  handleSaveApiConfig() {
    const endpoint = document.getElementById('api-endpoint').value.trim();
    const apiKey = document.getElementById('api-key').value.trim();
    apiConnector.saveConfig({ endpoint, apiKey });
    alert('API 配置已保存');
  },

  async handleTestApi() {
    const result = await apiConnector.testConnection();
    if (result.ok) {
      alert('连接测试成功！');
    } else {
      alert('连接测试失败：' + result.error);
    }
  },

  showApiConfig() {
    const config = apiConnector.getConfig();
    document.getElementById('api-endpoint').value = config.endpoint || '';
    document.getElementById('api-key').value = config.apiKey || '';
  },
};

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---- 启动 ----
document.addEventListener('DOMContentLoaded', function() { app.init(); });

// 输入框快捷键：Ctrl+Enter 或 Cmd+Enter 保存
document.addEventListener('keydown', function(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (document.getElementById('view-inbox').classList.contains('active')) {
      e.preventDefault();
      app.saveMessage();
    }
  }
});

// 历史搜索防抖
let searchTimer = null;
document.addEventListener('input', function(e) {
  if (e.target.id === 'history-search') {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function() {
      app.renderHistory(e.target.value);
    }, 300);
  }
});
