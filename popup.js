// popup.js - Popup UI Controller

class PopupController {
  constructor() {
    this.config = {
      triggers: ['new call', 'call available', 'one for', 'one call', 'extension needed'],
      replyMessage: 'Extension:1234',
      checkInterval: 1000,
      enabled: false,
      safeMode: true,
      cooldownMs: 30000
    };
    
    this.connected = false;
    this.init();
  }

  async init() {
    await this.loadConfig();
    this.bindEvents();
    this.render();
    await this.checkConnection();
  }

  async loadConfig() {
    try {
      const result = await chrome.storage.local.get('autoReplyConfig');
      if (result.autoReplyConfig) {
        this.config = { ...this.config, ...result.autoReplyConfig };
      }
    } catch (e) {
      console.error('Load config error:', e);
    }
  }

  async saveConfig() {
    try {
      await chrome.storage.local.set({ autoReplyConfig: this.config });
      await this.sendToContent({ type: 'UPDATE_CONFIG', config: this.config });
      this.showMessage('Settings saved!');
    } catch (e) {
      console.error('Save config error:', e);
    }
  }

  async checkConnection() {
    const connEl = document.getElementById('connection');
    const connDot = connEl.querySelector('.conn-dot');
    const connText = connEl.querySelector('.conn-text');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab || !tab.url) {
        connEl.className = 'connection error';
        connText.textContent = 'No active tab';
        return;
      }

      const isGoogleChat = tab.url.includes('mail.google.com/chat') || 
                           tab.url.includes('chat.google.com');

      if (!isGoogleChat) {
        connEl.className = 'connection error';
        connText.textContent = 'Open Google Chat first';
        return;
      }

      // Try to communicate with content script
      const response = await this.sendToContent({ type: 'GET_STATUS' });
      
      if (response) {
        this.connected = true;
        this.config = { ...this.config, ...response.config };
        
        connEl.className = 'connection connected';
        connText.textContent = response.ready ? 'Connected to Google Chat' : 'Loading...';
        
        this.render();
      } else {
        connEl.className = 'connection error';
        connText.textContent = 'Refresh the page';
      }

    } catch (e) {
      console.log('Connection check failed:', e);
      connEl.className = 'connection error';
      connText.textContent = 'Refresh the page and reopen';
    }
  }

  async sendToContent(message) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id) {
        return await chrome.tabs.sendMessage(tab.id, message);
      }
    } catch (e) {
      console.log('Send failed:', e.message);
      return null;
    }
  }

  bindEvents() {
    // Toggle button
    document.getElementById('toggleBtn').addEventListener('click', () => this.toggle());

    // Save button
    document.getElementById('saveBtn').addEventListener('click', () => this.saveAll());

    // Test button
    document.getElementById('testBtn').addEventListener('click', () => this.runTest());

    // Clear button
    document.getElementById('clearBtn').addEventListener('click', () => this.clearHistory());

    // Add trigger
    document.getElementById('addTriggerBtn').addEventListener('click', () => {
      document.getElementById('triggerForm').classList.add('show');
      document.getElementById('newTrigger').focus();
    });

    document.getElementById('cancelTrigger').addEventListener('click', () => {
      document.getElementById('triggerForm').classList.remove('show');
      document.getElementById('newTrigger').value = '';
    });

    document.getElementById('saveTrigger').addEventListener('click', () => this.addTrigger());

    document.getElementById('newTrigger').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.addTrigger();
    });
  }

  render() {
    // Status
    const status = document.getElementById('status');
    const statusText = status.querySelector('.status-text');
    
    if (this.config.enabled) {
      status.classList.add('active');
      statusText.textContent = 'ON';
    } else {
      status.classList.remove('active');
      statusText.textContent = 'OFF';
    }

    // Toggle button
    const toggleBtn = document.getElementById('toggleBtn');
    const toggleText = toggleBtn.querySelector('.toggle-text');
    
    if (this.config.enabled) {
      toggleBtn.classList.add('active');
      toggleText.textContent = 'Stop Monitoring';
    } else {
      toggleBtn.classList.remove('active');
      toggleText.textContent = 'Start Monitoring';
    }

    // Form fields
    document.getElementById('replyMessage').value = this.config.replyMessage;
    document.getElementById('checkInterval').value = this.config.checkInterval;
    document.getElementById('cooldown').value = Math.floor(this.config.cooldownMs / 1000);
    document.getElementById('safeMode').checked = this.config.safeMode;

    // Triggers list
    this.renderTriggers();
  }

  renderTriggers() {
    const list = document.getElementById('triggerList');
    list.innerHTML = '';

    this.config.triggers.forEach((trigger, index) => {
      const item = document.createElement('div');
      item.className = 'list-item';
      item.innerHTML = `
        <span>${this.escapeHtml(trigger)}</span>
        <button class="delete" data-index="${index}">×</button>
      `;
      list.appendChild(item);
    });

    // Bind delete buttons
    list.querySelectorAll('.delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const index = parseInt(e.target.dataset.index);
        this.deleteTrigger(index);
      });
    });
  }

  async toggle() {
    this.config.enabled = !this.config.enabled;
    
    // Save and sync
    await chrome.storage.local.set({ autoReplyConfig: this.config });
    await this.sendToContent({ type: 'TOGGLE' });
    
    // Update badge
    chrome.runtime.sendMessage({ 
      type: 'UPDATE_BADGE', 
      enabled: this.config.enabled 
    });
    
    this.render();
    this.showMessage(this.config.enabled ? 'Monitoring started!' : 'Monitoring stopped');
  }

  saveAll() {
    this.config.replyMessage = document.getElementById('replyMessage').value;
    this.config.checkInterval = parseInt(document.getElementById('checkInterval').value) || 1000;
    this.config.cooldownMs = (parseInt(document.getElementById('cooldown').value) || 30) * 1000;
    this.config.safeMode = document.getElementById('safeMode').checked;
    
    this.saveConfig();
  }

  addTrigger() {
    const input = document.getElementById('newTrigger');
    const value = input.value.trim().toLowerCase();
    
    if (value && !this.config.triggers.includes(value)) {
      this.config.triggers.push(value);
      this.renderTriggers();
      input.value = '';
      document.getElementById('triggerForm').classList.remove('show');
    }
  }

  deleteTrigger(index) {
    this.config.triggers.splice(index, 1);
    this.renderTriggers();
  }

  async runTest() {
    const debug = document.getElementById('debug');
    debug.classList.add('show');
    debug.textContent = 'Running test scan...\n';

    try {
      const response = await this.sendToContent({ type: 'TEST_SCAN' });
      
      if (response && response.results) {
        debug.textContent += `Found ${response.results.length} messages:\n`;
        response.results.forEach((msg, i) => {
          debug.textContent += `[${i}] ${msg.text}\n`;
        });
      } else {
        debug.textContent += 'No response - make sure Google Chat is open\n';
      }
    } catch (e) {
      debug.textContent += 'Error: ' + e.message + '\n';
    }
  }

  async clearHistory() {
    await this.sendToContent({ type: 'CLEAR_HISTORY' });
    this.showMessage('History cleared!');
  }

  showMessage(msg) {
    const debug = document.getElementById('debug');
    debug.classList.add('show');
    debug.textContent = msg;
    
    setTimeout(() => {
      debug.classList.remove('show');
    }, 2000);
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Initialize when DOM ready
document.addEventListener('DOMContentLoaded', () => {
  new PopupController();
});
