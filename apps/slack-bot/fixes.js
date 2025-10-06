export const FIXES = {
  m365_auth_smtp: {
    text: "M365: Enable Authenticated SMTP",
    url: "https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission"
  },
  m365_how_to_send: {
    text: "M365 send options (relay/direct)",
    url: "https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365"
  },
  sendgrid_creds: {
    text: "SendGrid SMTP creds (user=apikey)",
    url: "https://www.twilio.com/docs/sendgrid/for-developers/sending-email/integrating-with-the-smtp-api"
  },
  sendgrid_keys: {
    text: "Create SendGrid API key",
    url: "https://www.twilio.com/docs/sendgrid/ui/account-and-settings/api-keys"
  },
  sendgrid_sender_auth: {
    text: "SendGrid Sender Authentication (DNS setup)",
    url: "https://www.twilio.com/docs/sendgrid/ui/account-and-settings/how-to-set-up-domain-authentication"
  },
  mandrill_smtp: {
    text: "Mandrill SMTP uses API key",
    url: "https://mailchimp.com/developer/transactional/docs/smtp-integration/"
  },
  ses_regions: {
    text: "SES region-specific endpoints",
    url: "https://docs.aws.amazon.com/ses/latest/dg/smtp-connect.html"
  },
  ses_creds: {
    text: "Create SES SMTP credentials",
    url: "https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html"
  },
  brevo_smtp: {
    text: "Brevo SMTP relay setup",
    url: "https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP"
  },
  starttls_troubleshoot: {
    text: "STARTTLS vs SSL (try 465/ssl)",
    url: "https://docs.aws.amazon.com/ses/latest/dg/smtp-connect.html"
  },
  mailchimp_mandrill_host: {
    text: "Use Mandrill SMTP host",
    url: "https://mailchimp.com/developer/transactional/docs/smtp-integration/"
  },
  mailchimp_api_keys: {
    text: "Create a Mailchimp API key",
    url: "https://mailchimp.com/help/about-api-keys/"
  },
  mailchimp_ping: {
    text: "Mailchimp API /ping",
    url: "https://mailchimp.com/developer/marketing/api/root/"
  },
  mailchimp_verified_domains: {
    text: "Verify sending domain (Mailchimp)",
    url: "https://mailchimp.com/help/verify-a-domain/"
  }
};

// Support team messages for common issues
export const SUPPORT_MESSAGES = {
  mandrill_marketing_key: {
    title: "🚨 Support Team Alert: Wrong API Key Type",
    message: `**Issue**: Customer is using a Mailchimp Marketing API key instead of Mandrill Transactional API key.

**Customer's Key**: Ends with \`-usX\` (Marketing API key)
**Needed**: 22-character Transactional API key (no suffix)

**Quick Fix**: 
• Go to Mailchimp → Account & Billing → Integrations → Mandrill
• Copy the **SMTP credentials** or **API key** (not the Marketing API key)
• Use the 22-character key for SMTP authentication

**Key Format Examples**:
• ❌ Marketing: \`1a2b3c4d5e6f7g8h9i0j1234567890ab-us6\`
• ✅ Transactional: \`1a2b3c4d5e6f7g8h9i0jkl\`

**Customer Message**: "You're using your Mailchimp Marketing API key for SMTP. Please get your Mandrill Transactional API key from Account & Billing → Integrations → Mandrill in your Mailchimp account."`
  },
  m365_auth_issue: {
    title: "🚨 Support Team Alert: Office365 Authentication",
    message: `**Issue**: Office365 SMTP authentication failed.

**Common Causes**:
• Authenticated SMTP not enabled for this mailbox
• Using regular password instead of App Password (if MFA enabled)
• Tenant policy blocking SMTP AUTH

**Quick Fix**:
• Enable "Authenticated SMTP" in Exchange Admin Center
• Generate App Password if MFA is enabled
• Check tenant SMTP AUTH policies

**Customer Message**: "Your Office365 account needs Authenticated SMTP enabled. Please contact your IT admin to enable this feature in the Exchange Admin Center."`
  },
  sendgrid_sender_auth: {
    title: "📧 Support Team Alert: SendGrid Sender Authentication Required",
    message: `**Issue**: SendGrid requires domain authentication (Sender Authentication) to accept emails.

**What's Missing**: Domain authentication with DNS records in SendGrid.

**Quick Fix**:
• Go to SendGrid Dashboard → Settings → Sender Authentication
• Add the required DNS records (CNAME records) to your domain
• Verify your domain in SendGrid

**Why This Is Required**: SendGrid requires domain authentication to prevent spam and ensure deliverability. Without this, emails will be rejected even with correct SMTP credentials.

**Customer Message**: "Your SendGrid setup looks good! However, you'll need to complete Sender Authentication in your SendGrid dashboard first. Go to Settings → Sender Authentication and add the required DNS records to your domain. This is required for SendGrid to accept your emails."`
  }
};

export function deriveFixes({ host, validation, result, args }) {
  const fixes = [];
  const h = (host || "").toLowerCase();
  const has = (name) => result?.steps?.some(s => s.step === name && s.ok === false);

  const authFailed = has("auth_login");
  const starttlsFailed = has("starttls");
  const tcpFailed = has("tcp_connect");

  if ((args?.host || "").includes("<region>")) fixes.push(FIXES.ses_regions);

  if (h.includes("sendgrid")) {
    fixes.push(FIXES.sendgrid_creds, FIXES.sendgrid_keys);
    // Only add sender auth fix if authentication is missing
    if (validation?.sendgridAuth === false) {
      fixes.push(FIXES.sendgrid_sender_auth);
    }
  }
  if (h.includes("mandrillapp")) fixes.push(FIXES.mandrill_smtp);
  if (h.includes("mailchimp.com")) fixes.push(FIXES.mailchimp_mandrill_host);
  if (h.includes("smtp-relay.brevo.com")) fixes.push(FIXES.brevo_smtp);
  if (h.includes("office365") || h.includes("outlook")) fixes.push(FIXES.m365_how_to_send);
  if (h.includes("amazonaws.com")) fixes.push(FIXES.ses_regions);

  // Mailchimp API intent: include API-related fixes
  const key = args?.pass || "";
  const provider = (args?.provider || "").toLowerCase();
  const mailchimpIntent = h.includes("mailchimp.com") || provider === "mailchimp" || /-us\d+$/.test(key);
  if (mailchimpIntent) fixes.push(FIXES.mailchimp_api_keys, FIXES.mailchimp_ping, FIXES.mailchimp_verified_domains);

  if (authFailed) {
    if (h.includes("sendgrid")) fixes.push(FIXES.sendgrid_creds);
    if (h.includes("mandrillapp")) fixes.push(FIXES.mandrill_smtp);
    if (h.includes("amazonaws.com")) fixes.push(FIXES.ses_creds);
    if (h.includes("office365") || h.includes("outlook")) fixes.push(FIXES.m365_auth_smtp);
  }
  if (starttlsFailed) fixes.push(FIXES.starttls_troubleshoot);
  if (tcpFailed && h.includes("amazonaws.com")) fixes.push(FIXES.ses_regions);

  const seen = new Set();
  return fixes.filter(f => f && !seen.has(f.url) && seen.add(f.url));
}

export function deriveSupportMessages({ host, validation, args }) {
  const messages = [];
  const h = (host || "").toLowerCase();
  
  // Check for Mandrill marketing key issue
  if (h.includes("mandrillapp") && args?.pass) {
    if (/^[a-f0-9]{32}-us\d+$/i.test(args.pass)) {
      messages.push(SUPPORT_MESSAGES.mandrill_marketing_key);
    }
  }
  
  // Check for Office365 auth issues
  if ((h.includes("office365") || h.includes("outlook")) && validation?.warnings) {
    const hasAuthWarning = validation.warnings.some(w => 
      w.toLowerCase().includes("authenticated smtp") || 
      w.toLowerCase().includes("app password")
    );
    if (hasAuthWarning) {
      messages.push(SUPPORT_MESSAGES.m365_auth_issue);
    }
  }
  
  // Check for SendGrid - only show if authentication is missing
  if (h.includes("sendgrid") && validation?.sendgridAuth === false) {
    messages.push(SUPPORT_MESSAGES.sendgrid_sender_auth);
  }
  
  return messages;
}

export function renderSupportMessages(messages) {
  if (!messages?.length) return [];
  return messages.map(msg => ({
    type: "section",
    text: { 
      type: "mrkdwn", 
      text: `*${msg.title}*\n\n${msg.message}` 
    }
  }));
}

export function renderFixButtons(fixes) {
  if (!fixes?.length) return [];
  return [{
    type: "actions",
    elements: fixes.slice(0, 5).map((f, i) => ({
      type: "button",
      text: { type: "plain_text", text: f.text, emoji: true },
      url: f.url,
      action_id: `fix_${i}`
    }))
  }];
}