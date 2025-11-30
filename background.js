// background.js - Service Worker

chrome.runtime.onInstalled.addListener((details) => {
  console.log('[AutoReply] Extension installed:', details.reason);
  
  if (details.reason === 'install') {
    // Set default config
    chrome.storage.local.set({
      autoReplyConfig: {
        triggers: ['new call', 'call available', 'one for', 'one call', 'extension needed'],
        replyMessage: 'Extension:1234',
        checkInterval: 1000,
        enabled: false,
        safeMode: true,
        cooldownMs: 5000 // 5 second cooldown (was 30 seconds)
      }
    });
  }
});

// Update badge when status changes
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'UPDATE_BADGE') {
    if (message.enabled) {
      chrome.action.setBadgeText({ text: 'ON' });
      chrome.action.setBadgeBackgroundColor({ color: '#4CAF50' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
  return true;
});

// Keep service worker alive
const keepAlive = () => {
  setInterval(() => {
    chrome.runtime.getPlatformInfo(() => {});
  }, 25000);
};
keepAlive();