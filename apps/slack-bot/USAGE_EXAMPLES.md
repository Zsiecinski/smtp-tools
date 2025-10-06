# Usage Examples

## Basic SMTP Testing

### SendGrid Setup
```
/smtpcheck host=smtp.sendgrid.net from=you@example.com user=apikey pass="SG.xxxxxx" port=587 tls=starttls
```

**Expected Output:**
- ✅ tcp_connect — Connected to smtp.sendgrid.net:587
- ✅ starttls — TLS negotiation started
- ✅ auth_login — Authenticated as apikey
- ✅ send — Send capability confirmed
- Ports: 25:❌ 465:✅ 587:✅

### Office365 Setup
```
/smtpcheck host=smtp.office365.com from=you@company.com user=you@company.com pass="APP_PASSWORD" port=587 tls=starttls
```

**Common Issues:**
- ❌ auth_login — Authentication failed
- **What this means:** Credentials invalid OR mailbox/tenant disallows SMTP AUTH
- **Next steps:** For M365, enable Authenticated SMTP or use an App Password (if MFA)

## DNS Analysis

### Basic Domain Check
```
/dnscheck domain=example.com
```

**Expected Output:**
- MX Records: Priority and exchange servers
- SPF: ✅/❌ with mechanisms and includes
- DMARC: Policy, reporting, and alignment settings

### DKIM Selector Check
```
/dnscheck domain=example.com dkim=s1,s2,default
```

**Expected Output:**
- DKIM: Selector status and key fragments
- **What this means:** Missing DKIM keys; mail may fail authentication

## Agent Shortcuts

### Quick Help
```
/smtphelp
```

**Features:**
- Clickable buttons for each provider
- Copy-paste ready commands
- Best practice examples

### Using Session Memory
1. Run `/smtpcheck from=you@example.com ...`
2. Run `/dnscheck` (auto-detects example.com)
3. No need to specify domain again

## Merchant Communication

### Copy-Paste Summary
After any `/smtpcheck`, you'll get a merchant summary:

```
Merchant Summary:
• Host: smtp.sendgrid.net:587 (TLS: starttls)
• From: you@example.com
• Result: CONNECT=[OK], TLS=[OK], AUTH=[OK], SEND=[OK]
• Why: SMTP path looks good.
• Next steps: Check provider documentation or contact support
```

### Common Failure Explanations

**Connection Issues:**
- **What this means:** Server/port unreachable (DNS/firewall)
- **Next steps:** Ask merchant to confirm host/port and allow outbound connections

**TLS Issues:**
- **What this means:** Server didn't upgrade to TLS
- **Next steps:** Try port 465 with ssl or enable STARTTLS on the server

**Authentication Issues:**
- **What this means:** Credentials invalid OR mailbox/tenant disallows SMTP AUTH
- **Next steps:** For M365, enable Authenticated SMTP or use an App Password (if MFA)

**Send Issues:**
- **What this means:** Server accepted connection but refused message
- **Next steps:** Check sender/recipient policy & relay permissions

## Advanced Usage

### Testing Multiple Ports
The bot automatically tests ports 25, 465, and 587:
- Port 25: Usually blocked by ISPs
- Port 465: SSL/TLS (legacy)
- Port 587: STARTTLS (recommended)

### Provider-Specific Guidance

**SendGrid:**
- Username must be `apikey`
- Password is your API key (starts with SG.)
- Use port 587 with STARTTLS

**Office365:**
- Username is full email address
- Password is App Password (if MFA enabled)
- Enable Authenticated SMTP in admin center

**Amazon SES:**
- Use region-specific hostname
- Generate SMTP credentials for your region
- Check AWS console for correct endpoint

**Brevo:**
- Username is your email address
- Password is SMTP key from dashboard
- Use port 587 with STARTTLS

**Mandrill:**
- Username is your email address
- Password is Mandrill API key
- Use port 587 with STARTTLS

## Troubleshooting Workflow

1. **Start with SMTP check:**
   ```
   /smtpcheck host=your-smtp-server from=you@domain.com user=username pass="password"
   ```

2. **Check DNS if SMTP fails:**
   ```
   /dnscheck domain=yourdomain.com
   ```

3. **Use provider help:**
   ```
   /smtphelp
   ```

4. **Copy merchant summary for customer communication**

5. **Use fix buttons for provider-specific solutions**
