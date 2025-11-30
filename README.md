# Google Chat Auto Reply Extension v1.0

Monitors Google Workspace Chat for trigger phrases and automatically fills reply messages.

## Installation

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the `google-chat-auto-reply` folder
5. The extension icon will appear in your toolbar

## Usage

1. Open Google Chat (mail.google.com/chat or chat.google.com)
2. Click the extension icon
3. Make sure it shows "Connected to Google Chat"
4. Configure your settings:
   - **Reply Message**: What to auto-type when trigger is found
   - **Triggers**: Phrases to watch for (e.g., "new call")
   - **Safe Mode**: If ON, fills message but you click Send manually
5. Click **Start Monitoring**

## How It Works

1. Extension monitors all visible text in Google Chat
2. When a trigger phrase is detected (e.g., "new call")
3. It automatically fills the reply input with your message
4. If Safe Mode is OFF, it also clicks the Send button

## Settings

| Setting | Description | Default |
|---------|-------------|---------|
| Reply Message | Text to auto-fill | `Extension:1234` |
| Check Interval | Scan frequency (ms) | `1000` |
| Cooldown | Time between replies (sec) | `30` |
| Safe Mode | Manual send button click | `ON` |

## Default Triggers

- `new call`
- `call available`
- `one for`
- `one call`
- `extension needed`


### Extension not connecting?
- Make sure you're on Google Chat (mail.google.com/chat)
- Refresh the page and wait for it to fully load
- Click the extension icon again

### Not detecting messages?
- Open console (F12) and run `gchatAutoReply.debug()`
- Check if messages are being found
- Make sure the trigger phrase matches exactly

### Not filling input?
- Click inside the chat input box first
- Run `gchatAutoReply.testReply()` in console
- Check console for error messages


