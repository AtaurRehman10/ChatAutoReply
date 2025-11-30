(function() {
  'use strict';

  if (window.__gchatAutoReply) return;

  // ===== STATE =====
  let enabled = false;
  let LOCKED = false;
  let lastSendTime = 0;
  
  // Track messages by unique identifier (combining text + position/context)
  const processedMessages = new Map(); // messageId -> timestamp
  const seenTextHashes = new Set();
  
  let config = {
    triggers: ['new call', 'call available', 'one for', 'one call', 'extension needed'],
    replyMessage: 'Extension:1234',
    safeMode: true,
    cooldownMs: 5000 // 5 second cooldown between sends
  };

  let observer = null;
  let lastProcessedTime = 0;
  const PROCESS_DEBOUNCE = 500; // Minimum ms between processing attempts

  // ===== UTILITIES =====
  function hash(str) {
    let h = 0;
    const s = str.toLowerCase().trim();
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) - h) + s.charCodeAt(i);
      h = h & h;
    }
    return Math.abs(h).toString();
  }

  function log(...args) {
    console.log('[AutoReply]', ...args);
  }

  async function loadConfig() {
    try {
      const result = await chrome.storage.local.get('autoReplyConfig');
      if (result.autoReplyConfig) config = { ...config, ...result.autoReplyConfig };
    } catch (e) {}
  }

  async function saveConfig() {
    await chrome.storage.local.set({ autoReplyConfig: config });
  }

  // ===== DOM HELPERS =====
  function findInput() {
    for (const sel of ['[contenteditable="true"][role="textbox"]', '[contenteditable="true"][aria-label*="essage"]', 'div[contenteditable="true"]']) {
      for (const el of document.querySelectorAll(sel)) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 50 && rect.height > 10) return el;
      }
    }
    return null;
  }

  function findSendButton() {
    for (const sel of ['[aria-label="Send message"]', '[aria-label="Send"]']) {
      const btn = document.querySelector(sel);
      if (btn) return btn;
    }
    return null;
  }

  function notify(msg, type = 'info') {
    document.querySelector('.gchat-ar-notify')?.remove();
    const div = document.createElement('div');
    div.className = 'gchat-ar-notify';
    div.style.cssText = `position:fixed;top:20px;right:20px;background:${type==='error'?'#f44336':type==='success'?'#4CAF50':'#333'};color:white;padding:12px 20px;border-radius:6px;font:13px Arial;z-index:999999;`;
    div.textContent = msg;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 3000);
  }

  // ===== GET UNIQUE MESSAGE ID =====
  function getMessageId(element) {
    // Try to find a unique identifier from the DOM
    let el = element;
    while (el && el !== document.body) {
      // Google Chat uses data-message-id or data-id
      const msgId = el.getAttribute('data-message-id') || el.getAttribute('data-id') || el.getAttribute('data-local-id');
      if (msgId) return msgId;
      el = el.parentElement;
    }
    return null;
  }

  // ===== FIND MESSAGE CONTAINER =====
  function findMessageContainer(element) {
    let el = element;
    while (el && el !== document.body) {
      if (el.getAttribute('data-message-id') || el.getAttribute('data-id')) {
        return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  // ===== SEND REPLY =====
  function doSendReply() {
    log('Sending reply...');
    const input = findInput();
    if (!input) {
      notify('No input found', 'error');
      return false;
    }

    try {
      input.focus();
      input.click();
      input.innerHTML = '';
      document.execCommand('insertText', false, config.replyMessage);
      if (!input.innerText.includes(config.replyMessage)) {
        input.innerText = config.replyMessage;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      log('Message filled:', config.replyMessage);

      if (config.safeMode) {
        notify('Message ready - click Send', 'success');
        const btn = findSendButton();
        if (btn) {
          btn.style.outline = '3px solid #4CAF50';
          setTimeout(() => btn.style.outline = '', 5000);
        }
      } else {
        setTimeout(() => {
          const btn = findSendButton();
          if (btn) btn.click();
          else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
          notify('Reply sent!', 'success');
        }, 200);
      }
      return true;
    } catch (e) {
      log('Error:', e);
      return false;
    }
  }

  // ===== CHECK IF TEXT CONTAINS TRIGGER =====
  function containsTrigger(text) {
    const lower = text.toLowerCase();
    for (const trigger of config.triggers) {
      if (lower.includes(trigger.toLowerCase())) {
        return trigger;
      }
    }
    return null;
  }

  // ===== SCAN ALL CURRENT MESSAGES AND MARK AS SEEN =====
  function markExistingMessages() {
    log('Marking existing messages as seen...');
    let count = 0;
    
    // Find all message containers with IDs
    document.querySelectorAll('[data-message-id], [data-id]').forEach(el => {
      const msgId = el.getAttribute('data-message-id') || el.getAttribute('data-id');
      if (msgId) {
        processedMessages.set(msgId, Date.now());
        count++;
      }
      
      // Also hash the text
      const text = el.innerText?.trim();
      if (text && text.length > 0 && text.length < 500) {
        seenTextHashes.add(hash(text));
      }
    });

    // Also scan all divs for trigger text and hash them
    document.querySelectorAll('div').forEach(el => {
      const text = el.innerText?.trim();
      if (text && text.length > 2 && text.length < 200) {
        seenTextHashes.add(hash(text));
      }
    });

    log(`Marked ${count} message IDs, ${seenTextHashes.size} text hashes`);
  }

  // ===== CHECK IF MESSAGE IS NEW =====
  function isNewMessage(element, text) {
    const now = Date.now();
    
    // Method 1: Check by message ID
    const msgId = getMessageId(element);
    if (msgId) {
      if (processedMessages.has(msgId)) {
        return false; // Already processed this message ID
      }
      // Mark as processed
      processedMessages.set(msgId, now);
      log('New message ID:', msgId);
      return true;
    }
    
    // Method 2: If no ID, use text hash + timestamp
    // Only consider it new if we haven't seen this exact text recently
    const textHash = hash(text);
    if (seenTextHashes.has(textHash)) {
      return false;
    }
    
    seenTextHashes.add(textHash);
    return true;
  }

  // ===== PROCESS NEW MESSAGE =====
  function processNewMessage(element, text) {
    if (!enabled || LOCKED) return;
    if (!text || text.length < 3 || text.length > 500) return;
    
    // Skip our own messages
    if (text.includes(config.replyMessage)) return;
    
    // Check for trigger first (before expensive checks)
    const trigger = containsTrigger(text);
    if (!trigger) return;
    
    // Check if this is actually a new message
    if (!isNewMessage(element, text)) {
      return;
    }
    
    // Check cooldown - IMPORTANT: prevents rapid-fire sending
    const now = Date.now();
    if (now - lastSendTime < config.cooldownMs) {
      log('Cooldown active, ignoring trigger. Wait', Math.ceil((config.cooldownMs - (now - lastSendTime)) / 1000), 'seconds');
      return;
    }

    // ===== FOUND NEW TRIGGER =====
    log('=====================================');
    log('NEW MESSAGE WITH TRIGGER:', trigger);
    log('Text:', text.substring(0, 60));
    log('=====================================');

    // Lock and send
    LOCKED = true;
    lastSendTime = now;

    const success = doSendReply();

    if (success) {
      // Stay locked for cooldown period
      setTimeout(() => {
        LOCKED = false;
        log('Ready for next trigger');
      }, config.cooldownMs);
    } else {
      LOCKED = false;
    }
  }

  // ===== MUTATION OBSERVER - DETECT NEW MESSAGES =====
  let pendingMutations = [];
  let processingScheduled = false;
  
  function processPendingMutations() {
    if (!enabled) {
      pendingMutations = [];
      processingScheduled = false;
      return;
    }
    
    const now = Date.now();
    
    // Debounce processing
    if (now - lastProcessedTime < PROCESS_DEBOUNCE) {
      setTimeout(processPendingMutations, PROCESS_DEBOUNCE);
      return;
    }
    
    lastProcessedTime = now;
    const mutations = pendingMutations;
    pendingMutations = [];
    processingScheduled = false;
    
    // Find unique message containers from mutations
    const checkedContainers = new Set();
    
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        
        // Find the message container
        const container = findMessageContainer(node) || node;
        const containerId = container.getAttribute('data-message-id') || 
                           container.getAttribute('data-id') || 
                           container.outerHTML?.substring(0, 100);
        
        if (checkedContainers.has(containerId)) continue;
        checkedContainers.add(containerId);
        
        // Get text from the container
        const text = container.innerText?.trim();
        if (text && text.length > 2 && text.length < 500) {
          processNewMessage(container, text);
        }
      }
    }
  }

  function setupObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver((mutations) => {
      if (!enabled) return;
      
      // Batch mutations for processing
      pendingMutations.push(...mutations);
      
      if (!processingScheduled) {
        processingScheduled = true;
        setTimeout(processPendingMutations, 100);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    log('Observer started');
  }

  // ===== INDICATOR =====
  function createIndicator() {
    document.getElementById('gchat-ar-status')?.remove();
    const div = document.createElement('div');
    div.id = 'gchat-ar-status';
    div.style.cssText = 'position:fixed;bottom:15px;right:15px;background:#333;color:white;padding:8px 14px;border-radius:6px;font:12px Arial;z-index:999999;display:flex;align-items:center;gap:8px;';
    div.innerHTML = '<span class="dot" style="width:8px;height:8px;border-radius:50%;background:#666;"></span><span class="text">Auto Reply: OFF</span>';
    document.body.appendChild(div);
    updateIndicator();
  }

  function updateIndicator() {
    const el = document.getElementById('gchat-ar-status');
    if (!el) return;
    el.querySelector('.dot').style.background = enabled ? '#4CAF50' : '#666';
    el.querySelector('.text').textContent = enabled ? 'Auto Reply: ON' : 'Auto Reply: OFF';
  }

  // ===== START/STOP =====
  function start() {
    log('Starting...');
    
    // Clear and mark existing messages
    processedMessages.clear();
    seenTextHashes.clear();
    markExistingMessages();
    
    enabled = true;
    LOCKED = false;
    lastProcessedTime = Date.now();
    
    setupObserver();
    updateIndicator();
    notify('Monitoring started - waiting for NEW messages');
  }

  function stop() {
    log('Stopping...');
    enabled = false;
    LOCKED = false;
    pendingMutations = [];
    processingScheduled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    updateIndicator();
    notify('Monitoring stopped');
  }

  // ===== MESSAGE HANDLER =====
  chrome.runtime.onMessage.addListener((msg, sender, resp) => {
    switch (msg.type) {
      case 'GET_STATUS':
        resp({ 
          enabled, 
          config, 
          ready: true, 
          locked: LOCKED, 
          seenCount: processedMessages.size,
          hashCount: seenTextHashes.size,
          cooldownRemaining: Math.max(0, config.cooldownMs - (Date.now() - lastSendTime))
        });
        break;
      case 'UPDATE_CONFIG':
        config = { ...config, ...msg.config };
        saveConfig();
        resp({ success: true });
        break;
      case 'TOGGLE':
        enabled ? stop() : start();
        resp({ enabled });
        break;
      case 'CLEAR_HISTORY':
        processedMessages.clear();
        seenTextHashes.clear();
        lastSendTime = 0;
        LOCKED = false;
        resp({ success: true });
        break;
      default:
        resp({ error: 'Unknown' });
    }
    return true;
  });

  // ===== CLEANUP OLD ENTRIES (prevent memory leak) =====
  function cleanupOldEntries() {
    const now = Date.now();
    const maxAge = 30 * 60 * 1000; // 30 minutes
    
    for (const [msgId, timestamp] of processedMessages.entries()) {
      if (now - timestamp > maxAge) {
        processedMessages.delete(msgId);
      }
    }
    
    // Keep text hashes but limit size
    if (seenTextHashes.size > 1000) {
      const arr = Array.from(seenTextHashes);
      seenTextHashes.clear();
      arr.slice(-500).forEach(h => seenTextHashes.add(h));
    }
  }
  
  // Run cleanup every 5 minutes
  setInterval(cleanupOldEntries, 5 * 60 * 1000);

  // ===== INIT =====
  async function init() {
    log('v3.0 Initializing...');
    await loadConfig();
    setTimeout(createIndicator, 2000);
    log('v3.0 Ready - Click extension to start');
  }

  // ===== DEBUG =====
  window.__gchatAutoReply = {
    debug() {
      log('--- Status ---');
      log('Enabled:', enabled);
      log('Locked:', LOCKED);
      log('Processed message IDs:', processedMessages.size);
      log('Seen text hashes:', seenTextHashes.size);
      log('Last send:', lastSendTime ? new Date(lastSendTime).toLocaleTimeString() : 'never');
      log('Cooldown left:', Math.max(0, Math.round((config.cooldownMs - (Date.now() - lastSendTime)) / 1000)), 's');
    },
    reset() {
      processedMessages.clear();
      seenTextHashes.clear();
      lastSendTime = 0;
      LOCKED = false;
      log('Reset complete');
    },
    test() {
      doSendReply();
    },
    getConfig() {
      return config;
    }
  };

  init();

})();
