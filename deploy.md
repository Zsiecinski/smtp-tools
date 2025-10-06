# Deployment Guide

## Files to Deploy

Deploy these updated files to your server:

1. **`apps/slack-bot/index.js`** - Main bot with new `send=1` functionality
2. **`apps/slack-bot/email-sender.js`** - New email sending module  
3. **`apps/slack-bot/package.json`** - Updated with nodemailer dependency
4. **`README.md`** - Updated documentation

## Deployment Commands

```bash
# Navigate to your bot directory
cd /path/to/your/smtp-tools/apps/slack-bot

# Install the new nodemailer dependency
npm install nodemailer

# Restart the bot
npm start
```

## What's New

- **Enhanced `/smtpcheck` command**: Add `send=1` to actually send test emails
- **Nodemailer integration**: Uses nodemailer for reliable email sending
- **Provider-specific fixes**: Handles Gmail, SendGrid, Mandrill configurations
- **Rich email content**: Sends both HTML and text versions

## Usage Examples

```bash
# Test SMTP connection only
/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="your-app-password" port=587 tls=starttls

# Test SMTP connection AND send actual test email
/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="your-app-password" port=587 tls=starttls to=recipient@example.com send=1
```

## Fixed Issues

- **Mandrill SSL fix**: Corrected SSL/TLS configuration for Mandrill (port 587 uses STARTTLS, not SSL)
- **Gmail app password handling**: Automatically strips spaces from Gmail app passwords
- **SendGrid username**: Automatically sets username to 'apikey' for SendGrid

## Verification

After deployment, test with:
```bash
/smtpcheck host=smtp.mandrillapp.com from=info@bmorearoundtown.com user=info@bmorearoundtown.com pass="md-WeBzKmL1dKwLbrygUFTYjg" port=587 tls=starttls send=1
```

Note: Use `tls=starttls` instead of `tls=ssl` for Mandrill on port 587.

