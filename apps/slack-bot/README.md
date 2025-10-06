# Enhanced SMTP Diagnostics Slack Bot

A comprehensive Slack bot for CX teams to diagnose email delivery issues with SMTP, DNS, and port connectivity testing.

## Features

### 🔧 SMTP Diagnostics (`/smtpcheck`)
- **Complete SMTP flow testing**: Connect → TLS → AUTH → SEND
- **Port reachability**: Tests ports 25, 465, 587
- **Provider-specific hints**: SendGrid, Office365, SES, Brevo, Mandrill
- **Humanized explanations**: "What this means" and "Next steps" for each failure
- **Merchant summary**: Copy-paste ready report for customer communication
- **Fix buttons**: Direct links to provider documentation

### 🌐 DNS Diagnostics (`/dnscheck`)
- **MX records**: Shows mail exchange servers with priorities
- **SPF validation**: Parses and explains SPF records
- **DMARC analysis**: Policy, reporting, and alignment settings
- **DKIM lookup**: Optional selector checking with key fragments
- **Session memory**: Auto-detects domain from previous `/smtpcheck`

### 📚 Agent Shortcuts (`/smtphelp`)
- **Provider examples**: Pre-filled commands for major providers
- **Copyable buttons**: One-click command insertion
- **Best practices**: Proper authentication and configuration

### 📊 Telemetry
- **Anonymous tracking**: Provider and failure reason statistics
- **Persistent storage**: Data saved to `.data/telemetry.json`
- **No secrets logged**: All passwords redacted

## Commands

### `/smtpcheck`
Test SMTP connectivity and authentication.

**Parameters:**
- `host` - SMTP server hostname (required)
- `port` - Port number (default: 587)
- `tls` - TLS mode: starttls, ssl, or plain (default: starttls)
- `from` - Sender email address (required)
- `to` - Recipient email (optional, defaults to from)
- `user` - Username for authentication
- `pass` - Password/API key for authentication
- `send` - Test actual sending (true/false)

**Examples:**
```
/smtpcheck host=smtp.sendgrid.net from=you@example.com user=apikey pass="SG.xxxxxx" port=587 tls=starttls
/smtpcheck host=smtp.office365.com from=you@company.com user=you@company.com pass="APP_PASSWORD" port=587 tls=starttls
/smtpcheck host=email-smtp.us-east-1.amazonaws.com from=you@domain.com port=587 tls=starttls
```

### `/dnscheck`
Analyze DNS records for email deliverability.

**Parameters:**
- `domain` - Domain to check (required, or auto-detected from last `/smtpcheck`)
- `dkim` - Comma-separated DKIM selectors to check (optional)

**Examples:**
```
/dnscheck domain=example.com
/dnscheck domain=example.com dkim=s1,s2,default
/dnscheck  # Uses domain from last /smtpcheck
```

### `/smtphelp`
Show provider examples and quick setup commands.

## Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Create `.env` file with:
   ```
   SLACK_BOT_TOKEN=xoxb-your-bot-token
   SLACK_SIGNING_SECRET=your-signing-secret
   SLACK_APP_TOKEN=xapp-your-app-token
   ```

3. **Start the bot:**
   ```bash
   npm start
   ```

## Slack App Configuration

### Required Scopes
- `commands` - For slash commands
- `chat:write` - For posting messages
- `chat:write.public` - For posting in channels

### Slash Commands
Register these commands in your Slack app:
- `/smtpcheck` - SMTP connectivity testing
- `/dnscheck` - DNS record analysis
- `/smtphelp` - Provider examples and help

## Architecture

### Core Modules

**`dns.js`** - DNS utilities
- MX record lookup and sorting
- SPF record parsing and validation
- DMARC policy analysis
- DKIM selector checking

**`ports.js`** - Port connectivity testing
- TCP connection probing
- Timeout handling
- Multi-port testing

**`telemetry.js`** - Anonymous analytics
- Provider and failure tracking
- Persistent data storage
- No sensitive data collection

**`fixes.js`** - Provider-specific solutions
- Context-aware fix suggestions
- Direct documentation links
- Provider-specific guidance

### Enhanced Features

**Humanized Output**
- Clear explanations for technical failures
- Actionable next steps for merchants
- Provider-specific guidance

**Merchant Summary**
- Copy-paste ready reports
- Standardized format for CX teams
- Clear status indicators

**Session Memory**
- Domain tracking for seamless DNS checks
- User-specific context retention
- Auto-detection capabilities

## Testing

Run the test suite:
```bash
npm test
```

Tests cover:
- DNS parsing functions
- SPF/DMARC record validation
- Email domain extraction
- Fix derivation logic

## Security

- **No secrets logged**: All passwords redacted in logs
- **Anonymous telemetry**: No personal data collected
- **Input validation**: Comprehensive parameter checking
- **Error handling**: Graceful failure modes

## Usage Examples

### Complete SMTP + DNS Workflow
1. Run `/smtpcheck` to test SMTP connectivity
2. Run `/dnscheck` to analyze DNS records
3. Use merchant summary for customer communication

### Agent Training
1. Use `/smtphelp` to show provider examples
2. Click buttons to copy commands
3. Share examples with team members

### Troubleshooting
1. Check port connectivity in SMTP results
2. Review DNS explanations for deliverability issues
3. Use fix buttons for provider-specific solutions

## Provider Support

### SendGrid
- Username: `apikey`
- Password: API key starting with `SG.`
- Port: 587 (STARTTLS) or 465 (SSL)

### Office365
- Username: Full email address
- Password: App password (if MFA enabled)
- Requires: Authenticated SMTP enabled

### Amazon SES
- Username: SMTP username for region
- Password: SMTP password for region
- Host: Region-specific endpoint

### Brevo
- Username: Email address
- Password: SMTP key from dashboard
- Port: 587 (STARTTLS)

### Mandrill
- Username: Email address
- Password: Mandrill API key
- Port: 587 (STARTTLS)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Submit a pull request

## License

MIT License - see LICENSE file for details.
