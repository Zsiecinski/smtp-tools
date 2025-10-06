# SMTP Tools

A monorepo containing a Chrome Extension and Slack bot for SMTP testing and configuration.

## Components

- **Chrome Extension** (`apps/extension/`): Scrapes SMTP settings from Shopify Admin Evey Email Settings pages and generates ready-to-use Slack `/smtpcheck` commands
- **Slack Bot** (`apps/slack-bot/`): Socket Mode bot that processes `/smtpcheck` commands and provides SMTP testing capabilities
- **Shared Package** (`packages/shared/`): Common utilities for parsing arguments, building commands, and provider configurations

## Features

- **Auto-detection**: Automatically detects SMTP provider from Evey Email Settings page
- **Provider Support**: Brevo, SendGrid, Amazon SES, Mailchimp/Mandrill, and Custom SMTP
- **Smart Defaults**: Pre-fills host, port, TLS settings based on detected provider
- **Security First**: Never stores passwords or API keys persistently
- **One-click Generation**: Generates Slack commands with proper formatting
- **Opt-in Secret Reading**: Only reads sensitive data when explicitly requested
- **Test Email Sending**: Send actual test emails using nodemailer for verification
- **SMTP Connection Testing**: Test SMTP connectivity, authentication, and send capabilities
- **DNS Record Checking**: Verify SPF, DKIM, and DMARC records

## Supported Providers

| Provider | Host | Port | TLS | Notes |
|----------|------|------|-----|-------|
| **Gmail** | smtp.gmail.com | 587/465 | STARTTLS/SSL | Requires App Password, username must be full email |
| **Gmail Workspace Relay** | smtp-relay.gmail.com | 587 | STARTTLS | IP-allowed, no authentication required |
| **Brevo** | smtp-relay.brevo.com | 587 | STARTTLS | Uses Brevo SMTP key as password |
| **SendGrid** | smtp.sendgrid.net | 587 | STARTTLS | Username must be 'apikey' |
| **Amazon SES** | email-smtp.{region}.amazonaws.com | 465 | SSL | Region auto-detected from settings |
| **Mailchimp (Mandrill)** | smtp.mandrillapp.com | 587 | STARTTLS | Uses Mandrill API key as password |
| **Custom SMTP** | User-defined | 587 | STARTTLS | Uses scraped host from settings |

## Installation

### Chrome Extension

1. Download or clone this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" in the top right
4. Click "Load unpacked" and select the `apps/extension/` directory
5. The extension icon should appear in your toolbar

### Slack Bot Setup

#### 1. Enable Slack Socket Mode and Get Tokens

1. Go to [api.slack.com/apps](https://api.slack.com/apps) and create a new app
2. Choose "From scratch" and give it a name
3. Select your workspace
4. Go to **OAuth & Permissions**:
   - Add the following Bot Token Scopes:
     - `commands` (for slash commands)
     - `chat:write` (for sending messages)
   - Install the app to your workspace
   - Copy the **Bot User OAuth Token** (starts with `xoxb-`)
5. Go to **Basic Information**:
   - Copy the **Signing Secret** (starts with a long string)
6. Go to **Socket Mode**:
   - Enable Socket Mode
   - Create an **App-Level Token** with `connections:write` scope
   - Copy the **App-Level Token** (starts with `xapp-`)
7. Go to **Slash Commands**:
   - Create a new command: `/smtpcheck`
   - Description: "Test SMTP configuration"
   - Usage Hint: `host=... from=... [user=...] [pass="..."] port=... tls=... [to=...] [send=1]`

#### 2. Run the Bot Locally

1. Install dependencies:
   ```bash
   npm install
   ```

2. Set up environment variables:
   ```bash
   cp apps/slack-bot/.env.example apps/slack-bot/.env
   ```
   Edit `apps/slack-bot/.env` and fill in your tokens:
   ```
   SLACK_BOT_TOKEN=xoxb-your-bot-token
   SLACK_SIGNING_SECRET=your-signing-secret
   SLACK_APP_TOKEN=xapp-your-app-token
   ```

3. Start the bot:
   ```bash
   npm run dev:bot
   ```

4. Test in Slack:
   ```
   /smtpcheck host=smtp.office365.com from=test@brand.com port=587 tls=starttls
   /smtpcheck host=smtp.office365.com from=test@brand.com to=recipient@example.com port=587 tls=starttls send=1
   ```

### Using Shared Utilities

Both the Chrome extension and Slack bot can import shared utilities:

```javascript
import { parseArgs, buildSlashCommand, PROVIDERS } from "@smtp-tools/shared";

// Parse command arguments
const args = parseArgs('host=smtp.gmail.com from=test@example.com pass="secret"');
// Returns: { host: 'smtp.gmail.com', from: 'test@example.com', pass: 'secret' }

// Build slash command
const command = buildSlashCommand({ host: 'smtp.gmail.com', from: 'test@example.com' });
// Returns: "/smtpcheck host=smtp.gmail.com from=test@example.com user=test@example.com port=587 tls=starttls to=test@example.com"

// Access provider configurations
const brevoConfig = PROVIDERS.brevo_service;
// Returns: { id: 'brevo', host: 'smtp-relay.brevo.com', port: 587, tls: 'starttls', ... }
```

### Security Notes

- **No secrets in VCS**: Never commit `.env` files or sensitive tokens
- **No password logging**: The bot never logs or echoes password/API key values
- **Extension isolation**: The Chrome extension never embeds Slack tokens
- **Ephemeral responses**: Bot responses are only visible to the command user

### Permissions

The extension requires the following permissions:
- `activeTab`: To read the current tab's URL and inject content scripts
- `scripting`: To execute scripts on the Evey settings page
- `clipboardWrite`: To copy generated commands to clipboard
- `storage`: To temporarily store non-sensitive scraped data

## Available Commands

The Slack bot provides several commands for SMTP testing and email sending:

### `/smtpcheck` - Test SMTP Connection
Tests SMTP connectivity, authentication, and send capabilities. Add `send=1` to actually send a test email.

**Usage:**
```
/smtpcheck host=<smtp-host> from=<sender@domain.com> [to=<test@yourco.com>] [user=<login>] [pass="<app-password-or-api-key>"] [port=587] [tls=starttls|ssl|plain] [send=1]
```

**Parameters:**
- `send=1` - Actually send a test email (default: just test connectivity)
- `to=<email>` - Recipient email (defaults to `from` address)

### `/dnscheck` - Check DNS Records
Verifies SPF, DKIM, and DMARC records for a domain.

**Usage:**
```
/dnscheck domain=example.com [dkim=selector1,selector2]
```

### `/smtphelp` - Show Help
Displays available commands and example configurations.

## Usage

### 1. Navigate to Evey Email Settings

Go to your Shopify Admin and navigate to:
```
https://admin.shopify.com/store/{your-store}/apps/evey-event-management/settings/email
```

### 2. Configure Your SMTP Provider

Select your preferred SMTP provider from the dropdown:
- **Brevo**: Enter your API token and approved sender email
- **SendGrid**: Enter your API key and approved sender email  
- **Amazon SES**: Select your region and enter approved sender email
- **Mailchimp**: Enter your Mandrill API key and approved sender email
- **Custom SMTP**: Enter your SMTP server details

### 3. Use the Extension

1. Click the extension icon in your Chrome toolbar
2. The extension will auto-detect your provider and pre-fill settings
3. Optionally click "Read API Token" or "Read Password" to auto-fill credentials
4. Review and adjust any settings as needed
5. Click "Copy to Clipboard" to copy the generated command
6. Paste the command in your Slack channel

## Generated Command Format

The extension generates commands in this format:

```bash
/smtpcheck host=<smtp-host> from=<sender@domain.com> [to=<test@yourco.com>] [user=<login>] [pass="<app-password-or-api-key>"] [port=587] [tls=starttls|ssl|plain] [send=1]
```

### Example Commands

**Gmail (STARTTLS):**
```bash
/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=587 tls=starttls
```

**Gmail (Send Test Email):**
```bash
/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=587 tls=starttls to=recipient@example.com send=1
```

**Gmail (SSL):**
```bash
/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=465 tls=ssl
```

**Gmail Workspace Relay:**
```bash
/smtpcheck host=smtp-relay.gmail.com from=you@company.com port=587 tls=starttls
```

**SendGrid:**
```bash
/smtpcheck host=smtp.sendgrid.net from=tickets@laternenfestival.com user=apikey pass="SG.abc123..." port=587 tls=starttls
```

**Amazon SES:**
```bash
/smtpcheck host=email-smtp.ap-southeast-1.amazonaws.com from=tickets@laternenfestival.com user=tickets@laternenfestival.com pass="AKIA..." port=465 tls=ssl
```

**Brevo:**
```bash
/smtpcheck host=smtp-relay.brevo.com from=tickets@laternenfestival.com user=tickets@laternenfestival.com pass="xkeys-abc123..." port=587 tls=starttls
```

## Gmail Configuration

### Gmail SMTP Requirements

**For Gmail personal accounts (`smtp.gmail.com`):**
- **Username**: Must be your full Gmail address (e.g., `you@gmail.com`)
- **Password**: Must be an App Password (not your regular Gmail password)
- **2FA Required**: You must enable 2-Factor Authentication first
- **App Password**: Generate from Google Account settings → Security → App passwords
- **Ports**: 587 (STARTTLS) or 465 (SSL)
- **Spaces in App Password**: The bot automatically strips spaces from App Passwords

**For Gmail Workspace (`smtp-relay.gmail.com`):**
- **Authentication**: Usually not required (IP-whitelisted)
- **Port**: 587 with STARTTLS
- **From Address**: Must be from your verified domain

### Gmail Setup Steps

1. **Enable 2FA** on your Google account
2. **Generate App Password**:
   - Go to Google Account settings
   - Security → 2-Step Verification → App passwords
   - Generate password for "Mail"
3. **Use the App Password** in your SMTP configuration
4. **Test with the bot**:
   ```bash
   /smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="your-app-password" port=587 tls=starttls
   ```

## Security Model

### What Gets Scraped (Non-Sensitive)
- Provider selection (`#PolarisSelect2`)
- From email address (`#PolarisTextField4`)
- AWS SES region (`#PolarisSelect3`)
- Custom SMTP host (`#PolarisTextField7`)
- Custom SMTP domain (`#PolarisTextField9`)
- Custom SMTP username (`#PolarisTextField10`)
- Password field presence (boolean only)

### What Gets Stored
- **Chrome Storage Session**: Only non-sensitive data is stored temporarily
- **No Persistent Storage**: Passwords and API keys are never saved
- **Memory Only**: Sensitive data exists only in the popup during the session

### Opt-in Secret Reading
- API tokens and passwords are only read when you explicitly click the respective buttons
- The extension will never automatically read sensitive data
- All sensitive data is cleared when the popup is closed

## DOM Field Mapping

The extension scrapes these specific DOM elements from the Evey settings page:

| Field | DOM Selector | Purpose |
|-------|--------------|---------|
| Provider | `#PolarisSelect2` | Detects which SMTP backend is selected |
| API Token | `#PolarisTextField3` | API key/token for various providers |
| From Email | `#PolarisTextField4` | Approved sender email address |
| SES Region | `#PolarisSelect3` | AWS region for SES configuration |
| Custom Host | `#PolarisTextField7` | SMTP server hostname for custom config |
| Custom Domain | `#PolarisTextField9` | Domain name for custom config |
| Custom User | `#PolarisTextField10` | SMTP username for custom config |
| Password | `input[type="password"]` | SMTP password (when present) |

## Troubleshooting

### Extension Not Detecting Settings
- Ensure you're on the correct URL: `/apps/evey-event-management/settings/email`
- Refresh the page and try again
- Check that the Evey app is properly installed and configured

### "Read API Token" Button Not Working
- Make sure you're on the Evey Email Settings page
- Verify that the API token field is visible and populated
- Try refreshing the page and the extension popup

### Generated Command Issues
- Verify all required fields are filled (host, from, port, tls)
- Check that your SMTP provider settings are correct
- Ensure API keys/passwords are valid for your provider

### Chrome Storage Issues
- Clear extension data: Go to `chrome://extensions/` → Extension details → Storage → Clear data
- Reload the extension and try again

## Development

### File Structure
```
smtp-tools/
├── package.json                 # Root package with npm workspaces
├── apps/
│   ├── extension/               # Chrome Extension
│   │   ├── manifest.json        # Extension manifest (MV3)
│   │   ├── contentScript.js     # Scrapes DOM from Evey settings page
│   │   ├── popup.html          # Extension popup UI
│   │   ├── popup.js            # Popup logic and command generation
│   │   └── background.js       # Background service worker
│   └── slack-bot/              # Slack Bot
│       ├── index.js            # Bot entry point with Socket Mode
│       ├── package.json        # Bot dependencies
│       └── .env.example        # Environment variables template
├── packages/
│   └── shared/                 # Shared utilities
│       ├── package.json        # Shared package config
│       └── src/
│           ├── index.js        # Re-exports all utilities
│           ├── parseArgs.js    # Parse key=value arguments
│           ├── buildSlashCommand.js # Build /smtpcheck commands
│           └── providers.js    # SMTP provider configurations
└── README.md                   # This file
```

### Key Components

**Content Script (`contentScript.js`)**:
- Runs only on the target Evey settings page
- Scrapes non-sensitive DOM fields
- Stores data in `chrome.storage.session`
- Handles requests for sensitive data from popup

**Popup (`popup.html` + `popup.js`)**:
- Provides UI for reviewing and editing SMTP settings
- Applies provider-specific defaults
- Generates Slack commands
- Handles opt-in secret reading

**Provider Detection**:
- Maps Evey provider values to SMTP configurations
- Handles special cases (SES regions, SendGrid username)
- Provides helpful hints for each provider

## License

This project is provided as-is for internal use. Modify as needed for your specific requirements.

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Verify you're using the correct Evey settings page
3. Ensure your Chrome extension permissions are properly granted
4. Check the browser console for any error messages
