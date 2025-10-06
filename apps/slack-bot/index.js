import { config } from "dotenv";
import { fileURLToPath } from "url";
import path from "path";
const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
config({ path: path.join(__dirname, ".env"), override: true });

["SLACK_BOT_TOKEN","SLACK_SIGNING_SECRET","SLACK_APP_TOKEN"].forEach(k=>{
  if(!process.env[k]) throw new Error(`Missing ${k}. Put it in apps/slack-bot/.env`);
});

import pkg from "@slack/bolt";
const { App } = pkg;
import SMTPConnection from "smtp-connection";
import { deriveFixes, renderFixButtons, deriveSupportMessages, renderSupportMessages } from "./fixes.js";
import * as MC from "./mailchimp.js";
import * as DNS from "./dns.js";
import * as SG from "./sendgrid.js";
import { probeHostPorts } from "./ports.js";
import { track, getProviderFromHost, getFailureReason } from "./telemetry.js";
import { applyProviderFixes, validateGmailAuth } from "./gmail-fixes.js";
import { sendTestEmailWithFixes } from "./email-sender.js";
import { checkBrevoApi } from "./brevoApi.js";
import { checkSendgridApi } from "./sendgridApi.js";
import { selectTransport, validateTransportCredentials, redactSecrets } from "./transportSelector.js";

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN
});

// Session memory for domain tracking
const sessionMemory = new Map();

// --- helpers ---
function parseArgs(text){
  const out={}, re=/(\w+)=("[^"]+"|\S+)/g; let m;
  while((m=re.exec(text||""))!==null){ const k=m[1].toLowerCase(); let v=m[2]; if(v.startsWith('"')&&v.endsWith('"')) v=v.slice(1,-1); out[k]=v; }
  
  // Convert boolean strings to actual booleans
  if (out.dosend !== undefined) {
    out.doSend = out.dosend === 'true' || out.dosend === '1' || out.dosend === true;
  }
  if (out.send !== undefined) {
    out.doSend = out.send === 'true' || out.send === '1' || out.send === true;
  }
  if (out.dnscheck !== undefined) {
    out.dnsCheck = out.dnscheck === 'true' || out.dnscheck === '1' || out.dnscheck === true;
  }
  
  // Support both apiKey and apikey (case insensitive)
  if (out.apikey && !out.apiKey) {
    out.apiKey = out.apikey;
  }
  
  return out;
}
function validateArgs(a){
  const errors=[], warnings=[];
  if(!a.host||!a.host.includes(".")) errors.push("Invalid/missing host.");
  const p=Number(a.port||587); if(!(p>0&&p<65536)) errors.push("Port must be 1–65535.");
  const tls=(a.tls||"starttls").toLowerCase(); if(!["starttls","ssl","plain"].includes(tls)) errors.push("TLS must be starttls|ssl|plain.");
  if(!a.from||!a.from.includes("@")) errors.push("Missing/invalid from address.");
  if(a.to && !a.to.includes("@")) warnings.push("To address looks invalid.");
  const h=(a.host||"").toLowerCase();
  // Mailchimp Marketing handled separately in API branch
  if(a.pass){
    if(h.includes("sendgrid") && !a.pass.startsWith("SG.")) warnings.push("SendGrid: password should be an API key starting with SG.");
    if(h.includes("brevo") && a.pass.length < 24) warnings.push("Brevo: SMTP key length looks short.");
  }
  if(h.includes("mandrillapp")){
    if(a.pass) {
      // Check for marketing API key (32 chars + -usX suffix)
      if(/^[a-f0-9]{32}-us\d+$/i.test(a.pass)) {
        warnings.push("Mandrill: This is a Mailchimp Marketing API key (32 chars + -usX). Use your Mandrill Transactional API key (22 chars, no suffix) for SMTP.");
      }
      // Check for transactional API key format (22 chars, no suffix)
      else if(/^[a-z0-9]{22}$/i.test(a.pass)) {
        // Valid transactional key format - no warning needed
      }
      // Check for new md- format (32 hex chars after md-)
      else if(a.pass.startsWith('md-') && a.pass.length === 35) {
        // Valid md- format: md- + 32 hex characters
        if(!/^md-[a-f0-9]{32}$/i.test(a.pass)) {
          warnings.push("Mandrill: API key format invalid (md- followed by 32 hex chars)");
        }
      } else {
        warnings.push("Mandrill: Expected 22-character Transactional API key (no -usX suffix) or md- prefixed key.");
      }
    }
    if(!a.user) warnings.push("Mandrill: username can be any string (often the account email).");
  }
  return {errors,warnings};
}
function providerHints(host, authFailed){
  const h=(host||"").toLowerCase(); const tips=[];
  if(h.includes("sendgrid")) tips.push("SendGrid: username must be `apikey`; password is your API key.");
  if(h.includes("mandrillapp")) tips.push("Mandrill: password is your Mandrill API key (format: md-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx or legacy format).");
  if(h.includes("mailchimp.com")) tips.push("Mailchimp SMTP is provided via Mandrill. Use host `smtp.mandrillapp.com`.");
  if(h.includes("amazonaws.com")) tips.push("SES: hostname must match region; use SMTP creds for that region.");
  if((h.includes("office365")||h.includes("outlook")) && authFailed) tips.push("M365: enable Authenticated SMTP for this mailbox or use an App Password/OAuth2.");
  if(h.includes("gmail.com") && authFailed) tips.push("Gmail: Use your full email as username and App Password (not regular password). Enable 2FA first.");
  if(h.includes("smtp-relay.gmail.com")) tips.push("Gmail Workspace Relay: Usually IP-allowed, no authentication required.");
  return tips;
}
function renderBlocks(server, validation, result, portResults=null, merchantSummary=null, mandrillDns=null, args=null, sendgridDns=null){
  const v = [];
  if(validation?.errors?.length) v.push(`*Input errors:*\n• ${validation.errors.join("\n• ")}`);
  
  // Only show warnings if SMTP actually failed, or if they're critical
  const smtpFailed = result?.steps && result.steps.some(s => !s.ok);
  const criticalWarnings = validation?.warnings?.filter(w => 
    !w.includes("Could not verify authentication status") && 
    !w.includes("Authentication check failed")
  ) || [];
  
  if(smtpFailed && validation?.warnings?.length) {
    v.push(`*Input warnings:*\n• ${validation.warnings.join("\n• ")}`);
  } else if (criticalWarnings.length) {
    v.push(`*Input warnings:*\n• ${criticalWarnings.join("\n• ")}`);
  }
  
  const steps = result?.steps||[];
  const summary = result?.summary || (steps.length&&steps.every(s=>s.ok)?"SMTP path looks good.":"See steps.");
  const blocks = [
    {type:"section", text:{type:"mrkdwn", text:`*SMTP Check Results* for \`${server}\`\n@Rayan`}}
  ];
  if(v.length) blocks.push({type:"section", text:{type:"mrkdwn", text:v.join("\n\n")}});
  
  // Add support messages for common issues
  if (args) {
    const supportMessages = deriveSupportMessages({ host: server, validation, args });
    if (supportMessages.length > 0) {
      blocks.push(...renderSupportMessages(supportMessages));
    }
  }
  // Replacement example when mailchimp.com detected
  if((server||"").toLowerCase().includes("mailchimp.com")){
    blocks.push({type:"section", text:{type:"mrkdwn", text:"Try:\n```/smtpcheck host=smtp.mandrillapp.com from=<you@domain.com> user=any pass=\"<API_KEY>\" port=587 tls=starttls```"}});
  }
  
  // Add port status if available
  if(portResults && portResults.length > 0) {
    const portStatus = portResults.map(p => `${p.port}: ${p.ok ? "OK" : "FAIL"}`).join(", ");
    blocks.push({type:"section", text:{type:"mrkdwn", text:`*Ports:* ${portStatus}`}});
  }
  
  // Add merchant summary if available
  if(merchantSummary) {
    blocks.push({type:"section", text:{type:"mrkdwn", text:`\`\`\`${merchantSummary}\`\`\``}});
  }
  
  // Add Mandrill DNS check results if available
  if(mandrillDns) {
    const LINKS = {
      add: "https://mailchimp.com/developer/transactional/guides/send-first-email/#add-a-sending-domain",
      dns: "https://mailchimp.com/developer/transactional/guides/send-first-email/#configure-your-dns",
      verify: "https://mailchimp.com/developer/transactional/guides/send-first-email/#verify-domain-ownership",
    };

    if (!mandrillDns.dkimOk) {
      // Agent note
      blocks.push({type:"section", text:{type:"mrkdwn", text:`_💡 Agent note: Copy the Next Steps block below to paste into your merchant reply._`}});
      
      // Next Steps block for agents to copy/paste
      const domain = mandrillDns.domain || 'yourdomain.com';
      const nextStepsText = `### Next Steps (Mailchimp Transactional / Mandrill)

Good news: Your SMTP path is correct — we can connect, negotiate TLS, authenticate, and the server accepts the send.  
What's likely blocking inbox delivery: Missing or incomplete **DKIM** and related domain setup in Mailchimp Transactional.

Please complete/confirm these three steps and reply once done:

1) Configure your DNS (DKIM is REQUIRED for Mailchimp) →  
   https://mailchimp.com/developer/transactional/guides/send-first-email/#configure-your-dns  
   - Add the DKIM record for your domain (selector \`mandrill\`):  
     \`mandrill._domainkey.${domain}  CNAME  dkim.mandrillapp.com\`  
   - Wait for DNS to propagate.

2) Add a sending domain →  
   https://mailchimp.com/developer/transactional/guides/send-first-email/#add-a-sending-domain

3) Verify domain ownership →  
   https://mailchimp.com/developer/transactional/guides/send-first-email/#verify-domain-ownership

Optional: Add DMARC at \`_dmarc.${domain}\` (start with \`p=none\`).

After completing: send a fresh test to Gmail/Outlook, then check Mailchimp Transactional → Activity for bounces or suppression.`;

      blocks.push({type:"section", text:{type:"mrkdwn", text:`\`\`\`${nextStepsText}\`\`\``}});
    } else {
      blocks.push({type:"section", text:{type:"mrkdwn", text:`✅ DKIM OK (\`${mandrillDns.dkimHost}\`${mandrillDns.dkimTarget ? ` → \`${mandrillDns.dkimTarget}\`` : ""}).`}});
      blocks.push({type:"section", text:{type:"mrkdwn", text:`ℹ️ SPF: ${mandrillDns.spf ? `\`${mandrillDns.spf}\`` : "(none found)"}`}});
      blocks.push({type:"section", text:{type:"mrkdwn", text:`ℹ️ DMARC: ${mandrillDns.dmarc ? `\`${mandrillDns.dmarc}\`` : "(none found)"}`}});
      blocks.push({type:"section", text:{type:"mrkdwn", text:`*References:*\n• Add a sending domain: ${LINKS.add}\n• Configure your DNS: ${LINKS.dns}\n• Verify domain ownership: ${LINKS.verify}`}});
    }
  }
  
  // Add SendGrid DNS check results if available
  if(sendgridDns) {
    if (!sendgridDns.hasAuthRecords) {
      // Agent note
      blocks.push({type:"section", text:{type:"mrkdwn", text:`_💡 Agent note: Copy the Next Steps block below to paste into your merchant reply._`}});
      
      // Next Steps block for agents to copy/paste
      const domain = validation.sendgridDomain || 'yourdomain.com';
      const nextStepsText = `### Next Steps (SendGrid Sender Authentication)

Good news: Your SMTP credentials are correct — we can connect, negotiate TLS, and authenticate.  
What's blocking inbox delivery: Missing **Sender Authentication** setup in SendGrid.

Please complete these steps and reply once done:

1) Go to SendGrid Dashboard → Settings → Sender Authentication  
   https://app.sendgrid.com/settings/sender_auth

2) Add your domain (${domain}) for authentication

3) Add the required DNS records (CNAME records) to your domain's DNS settings:
   • SendGrid will provide specific CNAME records to add
   • These typically include records for DKIM and domain authentication

4) Verify your domain in SendGrid dashboard

5) Wait for DNS propagation (can take up to 24 hours)

After completing: send a fresh test email and check SendGrid Activity for any issues.`;

      blocks.push({type:"section", text:{type:"mrkdwn", text:`\`\`\`${nextStepsText}\`\`\``}});
    } else {
      blocks.push({type:"section", text:{type:"mrkdwn", text:`✅ SendGrid DNS records found:`}});
      sendgridDns.records.forEach(record => {
        blocks.push({type:"section", text:{type:"mrkdwn", text:`• ${record.type} \`${record.name}\` → \`${record.value}\` (${record.purpose})`}});
      });
      blocks.push({type:"section", text:{type:"mrkdwn", text:`*References:*\n• SendGrid Sender Authentication: https://app.sendgrid.com/settings/sender_auth\n• DNS Setup Guide: https://docs.sendgrid.com/ui/account-and-settings/how-to-set-up-domain-authentication`}});
    }
  }
  
  // Add informational note about SendGrid domain authentication if SMTP works but domain auth failed
  if (server && server.toLowerCase().includes('sendgrid') && validation?.sendgridAuth === false && !smtpFailed) {
    const domain = validation.sendgridDomain || 'yourdomain.com';
    blocks.push({
      type: "section", 
      text: {
        type: "mrkdwn", 
        text: `ℹ️ *Note:* SendGrid domain authentication could not be verified for \`${domain}\`. This doesn't affect email sending, but setting up Sender Authentication will improve deliverability and prevent emails from going to spam.`
      }
    });
  }
  
  // Add fix buttons at the bottom
  const fixButtons = renderFixButtons(result?.fixes || []);
  if (fixButtons.length) blocks.push(...fixButtons);
  
  return blocks;
}
function normalizeSesHost(host,args){ return host?.includes("<region>")&&args.region ? host.replace("<region>", args.region) : host; }

// DNS helpers for Mandrill checks
async function safeResolveTxt(host) {
  try { 
    const records = await dns.resolveTxt(host);
    return records.map(arr => arr.join("")).join(" "); 
  } catch { 
    return null; 
  }
}

async function safeResolveCname(host) {
  try { 
    return await dns.resolveCname(host); 
  } catch { 
    return null; 
  }
}

async function checkMandrillDns(fromEmail) {
  if (!fromEmail || !fromEmail.includes("@")) {
    return { domain: null, dkimOk: false, dkimHost: null, dkimTarget: null, spf: null, dmarc: null };
  }
  const domain = fromEmail.split("@")[1].toLowerCase();
  const dkimHost = `mandrill._domainkey.${domain}`;

  // DKIM via CNAME → dkim.mandrillapp.com
  const cname = await safeResolveCname(dkimHost);
  const dkimTarget = Array.isArray(cname) ? cname.join(", ") : null;
  let dkimOk = Array.isArray(cname) && cname.some(t => /(^|\.)dkim\.mandrillapp\.com\.?$/i.test(t));

  // Optional TXT fallback (legacy)
  if (!dkimOk) {
    const dkimTxt = await safeResolveTxt(dkimHost);
    // Very loose check — adjust if you want stronger validation
    if (dkimTxt && /v=DKIM1/i.test(dkimTxt)) dkimOk = true;
  }

  // SPF on root
  const spf = await safeResolveTxt(domain);

  // DMARC
  const dmarc = await safeResolveTxt(`_dmarc.${domain}`);

  return { domain, dkimOk, dkimHost, dkimTarget, spf, dmarc };
}

// Helper functions for humanized explanations
function getExplanationForStep(step, ok, detail) {
  if (ok) return null;
  
  const explanations = {
    tcp_connect: {
      what: "Server/port unreachable (DNS/firewall).",
      next: "Ask merchant to confirm host/port and allow outbound connections."
    },
    starttls: {
      what: "Server didn't upgrade to TLS.",
      next: "Try port 465 with ssl or enable STARTTLS on the server."
    },
    auth_login: {
      what: "Credentials invalid OR mailbox/tenant disallows SMTP AUTH.",
      next: "For M365, enable Authenticated SMTP or use an App Password (if MFA)."
    },
    send: {
      what: "Server accepted connection but refused message.",
      next: "Check sender/recipient policy & relay permissions."
    }
  };
  
  return explanations[step] || null;
}

function renderSendgridApiBlocks(result, args) {
  const blocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "🔍 SendGrid API Check Results"
      }
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Transport:* SendGrid API\n*From:* ${args.from}\n*To:* ${args.to || args.from}\n*Do Send:* ${args.doSend ? 'Yes' : 'No (Dry Run)'}\n*DNS Check:* ${args.dnsCheck ? 'Yes' : 'No'}`
      }
    }
  ];

  // Add steps
  if (result.steps && result.steps.length > 0) {
    const stepText = result.steps.map(step => {
      const status = step.ok ? "✅" : "❌";
      return `${status} *${step.step}* — ${step.detail}`;
    }).join("\n");

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Steps:*\n${stepText}`
      }
    });
  }

  // Add DNS summary if available
  if (result.dnsSummary) {
    const dnsStatus = result.dnsSummary.authenticated ? "✅ Authenticated" : "❌ Not Authenticated";
    let dnsText = `*DNS Status:* ${dnsStatus}\n*Domain:* ${result.dnsSummary.domain}\n\n*Records:*\n`;
    
    if (result.dnsSummary.rows && result.dnsSummary.rows.length > 0) {
      result.dnsSummary.rows.forEach(row => {
        const status = row.ok ? "✅" : "❌";
        dnsText += `${status} *${row.record}*\n`;
        if (row.expected) dnsText += `   Expected: \`${row.expected}\`\n`;
        if (row.current) dnsText += `   Current: \`${row.current}\`\n`;
      });
    } else {
      dnsText += "No DNS records found or checked.";
    }

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: dnsText
      }
    });
  }

  // Add summary
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*Summary:* ${result.summary}`
    }
  });

  return blocks;
}

function renderBrevoApiBlocks(result, args) {
  const blocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "🔍 Brevo API Check Results"
      }
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Transport:* Brevo API\n*From:* ${args.from}\n*To:* ${args.to || args.from}\n*Do Send:* ${args.doSend ? 'Yes' : 'No (Dry Run)'}`
      }
    }
  ];

  // Add steps
  if (result.steps && result.steps.length > 0) {
    const stepText = result.steps.map(step => {
      const status = step.ok ? "✅" : "❌";
      return `${status} *${step.step}* — ${step.detail}`;
    }).join("\n");

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Steps:*\n${stepText}`
      }
    });
  }

  // Add summary
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*Summary:* ${result.summary}`
    }
  });

  return blocks;
}

function generateMerchantSummary(server, port, tls, from, result, mandrillDns=null) {
  const steps = result?.steps || [];
  const getStatus = (stepName) => {
    const step = steps.find(s => s.step === stepName);
    return step ? (step.ok ? "OK" : "FAIL") : "N/A";
  };
  
  const why = result?.summary || "See detailed steps above";
  const allOk = steps.length > 0 && steps.every(s => s.ok !== false);
  
  // Check for Mandrill DKIM issues
  const isMandrill = /(^|\.)smtp\.mandrillapp\.com$/i.test(server || "");
  const hasDkimIssue = isMandrill && mandrillDns && !mandrillDns.dkimOk;
  
  let nextSteps;
  if (hasDkimIssue) {
    nextSteps = "SMTP works but DKIM setup incomplete — see agent guidance below.";
  } else if (allOk) {
    nextSteps = "Everything looks good — this setup should work.";
  } else {
    nextSteps = "Check provider documentation or contact support";
  }
  
  return `Merchant Summary:
• Host: ${server}:${port} (TLS: ${tls})
• From: ${from}
• Result: CONNECT=[${getStatus('tcp_connect')}], TLS=[${getStatus('starttls')}], AUTH=[${getStatus('auth_login')}], SEND=[${getStatus('send')}]
• Why: ${why}
• Next steps: ${nextSteps}`;
}

// --- SMTP core ---
async function smtpCheck({ server, port=587, tls="starttls", from, to, username, password, doAuth=false, doSend=false }) {
  const steps=[]; const push=(step,ok,detail)=>steps.push({step,ok,detail});
  if(!server) return {steps:[{step:"input",ok:false,detail:"Missing host"}], summary:"Missing host."};
  if(!from)   return {steps:[{step:"input",ok:false,detail:"Missing from address"}], summary:"Missing from address."};

  // Apply Gmail-specific fixes
  const cfg = {
    server,
    port: Number(port),
    tls,
    from,
    to,
    username,
    password,
    doAuth,
    doSend
  };

  const norm = applyProviderFixes(cfg);
  
  // Validate Gmail auth requirements
  const gmailValidation = validateGmailAuth(norm);
  if (!gmailValidation.valid) {
    return {
      steps: gmailValidation.errors.map(err => ({step:"input",ok:false,detail:err})),
      summary: gmailValidation.errors.join(" ")
    };
  }

  // Log normalized options (mask password)
  const safeForLog = { ...norm, password: norm.password ? '***' : undefined };
  console.log("🔧 SMTP normalized options:", safeForLog);

  const secure = norm.secure || tls==="ssl";
  const wantStartTLS = norm.requireTLS || tls==="starttls";

  try {
    console.log("🔌 Connecting to SMTP server...");
    
    // Use Node.js built-in net module for SMTP (like Python's smtplib)
    const net = await import('net');
    let socket = new net.Socket();
    
    // Step 1: Connect to SMTP server
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        socket.destroy();
        reject(new Error('Connection timeout'));
      }, norm.connectionTimeout || 5000);
      
      socket.connect(Number(norm.port), norm.server, () => {
        clearTimeout(timeout);
        console.log("✅ Connected to SMTP server");
        resolve();
      });
      
      socket.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
    
    push("tcp_connect", true, `Connected to ${norm.server}:${norm.port}${secure?" (SSL)":""}`);
    
    // Step 2: Read SMTP greeting
    await new Promise((resolve, reject) => {
      socket.once('data', (data) => {
        const response = data.toString();
        console.log("📧 SMTP greeting:", response.trim());
        if (response.startsWith('220')) {
          resolve();
        } else {
          reject(new Error(`Unexpected greeting: ${response}`));
        }
      });
      
      const timeout = setTimeout(() => {
        reject(new Error('SMTP greeting timeout'));
      }, norm.greetingTimeout || 3000);
      
      socket.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
    
    // Step 3: Send EHLO command
    socket.write('EHLO smtpcheck\r\n');
        await new Promise((resolve, reject) => {
      socket.once('data', (data) => {
        const response = data.toString();
        console.log("📧 EHLO response:", response.trim());
        if (response.includes('250')) {
          resolve();
            } else {
          reject(new Error(`EHLO failed: ${response}`));
        }
      });
      
      const timeout = setTimeout(() => {
        reject(new Error('EHLO timeout'));
      }, 3000);
    });
    
    // Step 4: STARTTLS (if needed)
    if (wantStartTLS) {
      console.log("🔒 Starting TLS...");
      socket.write('STARTTLS\r\n');
      
      await new Promise((resolve, reject) => {
        socket.once('data', (data) => {
          const response = data.toString();
          console.log("📧 STARTTLS response:", response.trim());
          if (response.includes('220')) {
            console.log("✅ STARTTLS command accepted, upgrading to TLS...");
            resolve();
          } else {
            push("starttls", false, `STARTTLS failed: ${response}`);
            console.log("❌ STARTTLS failed:", response);
            reject(new Error(`STARTTLS failed: ${response}`));
          }
        });
        
        const timeout = setTimeout(() => {
          reject(new Error('STARTTLS timeout'));
        }, 3000);
      });
      
      // Now upgrade the socket to TLS
      const tls = await import('tls');
      const tlsSocket = tls.connect({
        socket: socket,
        servername: norm.server,
        rejectUnauthorized: false // Allow self-signed certificates
      });
      
      await new Promise((resolve, reject) => {
        tlsSocket.on('secureConnect', () => {
          console.log("✅ TLS handshake completed");
          push("starttls", true, "TLS negotiation completed");
          resolve();
        });
        
        tlsSocket.on('error', (err) => {
          console.log("❌ TLS handshake failed:", err.message);
          push("starttls", false, `TLS handshake failed: ${err.message}`);
          reject(err);
        });
        
        const timeout = setTimeout(() => {
          reject(new Error('TLS handshake timeout'));
        }, 10000);
      });
      
      // Replace the original socket with the TLS socket
      socket = tlsSocket;
    } else {
      push("starttls", true, secure ? "Already TLS (SSL/465)" : "Skipped (plain)");
      console.log("ℹ️ TLS skipped or already secure");
    }
    
    // Step 4.5: Re-send EHLO after STARTTLS (required by SMTP protocol)
    if (wantStartTLS) {
      console.log("📧 Re-sending EHLO after TLS upgrade...");
      socket.write('EHLO smtpcheck\r\n');
      await new Promise((resolve, reject) => {
        socket.once('data', (data) => {
          const response = data.toString();
          console.log("📧 Post-TLS EHLO response:", response.trim());
          if (response.includes('250')) {
            console.log("✅ Post-TLS EHLO successful");
            resolve();
          } else {
            reject(new Error(`Post-TLS EHLO failed: ${response}`));
          }
        });
        
        const timeout = setTimeout(() => {
          reject(new Error('Post-TLS EHLO timeout'));
        }, 3000);
      });
    }
    
    // Step 5: Authentication (if provided) with 15s guard
    // Skip raw SMTP auth if we're going to send via nodemailer (different auth method)
    if (norm.doAuth && norm.username && norm.password && !norm.doSend) {
      console.log("🔐 Attempting authentication...");
      const hLower = (norm.server||"").toLowerCase();
      const isMandrill = hLower.includes("mandrillapp");

      const authFlow = async () => {
        // Try AUTH PLAIN first (more reliable for SendGrid and Brevo)
        console.log("📧 Trying AUTH PLAIN...");
        const authString = `\0${norm.username}\0${norm.password}`;
        const authB64 = Buffer.from(authString).toString('base64');
        
        const authPlainResult = await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('AUTH PLAIN timeout')), 5000);
          
          const onData = (data) => {
            clearTimeout(timeout);
            socket.removeListener('data', onData);
            const response = data.toString();
            console.log("📧 AUTH PLAIN response:", response.trim());
            console.log("📧 AUTH PLAIN response raw:", JSON.stringify(response));
            if (response.includes('235')) {
              push("auth_login", true, `Authenticated as ${norm.username} (AUTH PLAIN)`);
              console.log("✅ Authentication successful with AUTH PLAIN");
              resolve(true);
            } else {
              console.log("❌ AUTH PLAIN failed, will try AUTH LOGIN");
              resolve(false);
            }
          };
          
          socket.on('data', onData);
          socket.write(`AUTH PLAIN ${authB64}\r\n`);
        });

        if (authPlainResult) {
          return; // AUTH PLAIN succeeded
        }

        // Fall back to AUTH LOGIN if PLAIN failed
        console.log("📧 Falling back to AUTH LOGIN...");
        socket.write('AUTH LOGIN\r\n');
        
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('AUTH LOGIN timeout')), 5000);
          
          const onData = (data) => {
            clearTimeout(timeout);
            socket.removeListener('data', onData);
            const response = data.toString();
            console.log("📧 AUTH LOGIN response:", response.trim());
            if (response.includes('334')) {
              resolve();
            } else {
              reject(new Error(`AUTH LOGIN failed: ${response}`));
            }
          };
          
          socket.on('data', onData);
        });

        // Send username (base64 encoded)
        console.log("📧 Sending username...");
        const usernameB64 = Buffer.from(norm.username).toString('base64');
        socket.write(usernameB64 + '\r\n');
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Username timeout')), 5000);
          
          const onData = (data) => {
            clearTimeout(timeout);
            socket.removeListener('data', onData);
            const response = data.toString();
            console.log("📧 Username response:", response.trim());
            if (response.includes('334')) {
              resolve();
            } else {
              reject(new Error(`Username rejected: ${response}`));
            }
          };
          
          socket.on('data', onData);
        });

        // Send password (base64 encoded)
        console.log("📧 Sending password...");
        const passwordB64 = Buffer.from(norm.password).toString('base64');
        socket.write(passwordB64 + '\r\n');
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Password timeout')), 5000);
          
          const onData = (data) => {
            clearTimeout(timeout);
            socket.removeListener('data', onData);
            const response = data.toString();
            console.log("📧 Password response:", response.trim());
            if (response.includes('235')) {
              push("auth_login", true, `Authenticated as ${norm.username} (AUTH LOGIN)`);
              console.log("✅ Authentication successful with AUTH LOGIN");
              resolve();
            } else {
              push("auth_login", false, `Authentication failed: ${response}`);
              console.log("❌ Authentication failed:", response);
              reject(new Error(`Authentication failed: ${response}`));
            }
          };
          
          socket.on('data', onData);
        });
      };

      try {
        await Promise.race([
          authFlow(),
          new Promise((_, rej) => setTimeout(() => rej(new Error("AUTH timeout (no response)")), 15000))
        ]);
      } catch (e) {
        const code = e?.code || "";
        const msg  = e?.response || e?.message || String(e);
        if (!steps.find(s=>s.step==="auth_login")) push("auth_login", false, code ? `${code}: ${msg}` : msg);
      }
    } else if (norm.doSend) {
      push("auth_login", true, "Skipped (using nodemailer auth)");
      console.log("ℹ️ Auth skipped - using nodemailer authentication");
    } else {
      push("auth_login", true, "Skipped (no credentials)");
      console.log("ℹ️ Auth skipped");
    }
    
  // Step 6: Test send capability or actually send email
  if (norm.doSend) {
    console.log("📤 Actually sending test email...");
    try {
      const emailResult = await sendTestEmailWithFixes({
        host: norm.server,
        port: norm.port,
        tls: norm.tls,
        from: norm.from,
        to: norm.to,
        user: norm.username,
        pass: norm.password
      });
      
      if (emailResult.success) {
        push("send", true, `Test email sent successfully! Message ID: ${emailResult.messageId}`);
        console.log("✅ Test email sent successfully:", emailResult.messageId);
      } else {
        push("send", false, `Email send failed: ${emailResult.error}`);
        console.log("❌ Email send failed:", emailResult.error);
      }
    } catch (error) {
      push("send", false, `Email send error: ${error.message}`);
      console.log("❌ Email send error:", error.message);
    }
  } else {
    console.log("📤 Testing send capability...");
    socket.write(`MAIL FROM:<${norm.from}>\r\n`);
    await new Promise((resolve, reject) => {
      socket.once('data', (data) => {
        const response = data.toString();
        console.log("📧 MAIL FROM response:", response.trim());
        if (response.includes('250')) {
          push("send", true, "Send capability confirmed");
          console.log("✅ Send capability confirmed");
          resolve();
        } else {
          push("send", false, `Send failed: ${response}`);
          console.log("❌ Send failed:", response);
          reject(new Error(`Send failed: ${response}`));
        }
      });
      
      const timeout = setTimeout(() => {
        reject(new Error('Send timeout'));
      }, 3000);
    });
  }
    
    // Cleanup
    socket.write('QUIT\r\n');
    socket.destroy();
    
  } catch (e) {
    console.log("❌ SMTP error:", e.message);
    // If connect step never failed, record as generic error instead of duplicating tcp_connect
    const hasTcp = steps.some(s => s.step === "tcp_connect");
    const tcpFailed = steps.some(s => s.step === "tcp_connect" && s.ok === false);
    if (!hasTcp) {
      push("tcp_connect", false, `Connection failed: ${e.message}`);
    } else if (!tcpFailed) {
      push("error", false, e.message);
    }
  }

  // Generate summary
  const ok = n => steps.find(s=>s.step===n)?.ok;
  const summary=[];
  if(!ok("tcp_connect")) summary.push("Server/port unreachable (DNS/firewall/wrong host).");
  if(tls==="starttls" && !ok("starttls")) summary.push("STARTTLS failed. Try port 465 with tls=ssl.");
  if(norm.doAuth && !ok("auth_login")) summary.push("Authentication failed. Check username/password or provider policy (e.g., enable SMTP AUTH).");
  if(!summary.length) summary.push("SMTP path looks good.");

  return { steps, summary: summary.join(" ") };
}

// --- slash command ---
app.command("/smtpcheck", async ({ command, ack, respond }) => {
  console.log("🔍 Received /smtpcheck command:", command.text);
  await ack();
  const a = parseArgs(command.text);
  console.log("📝 Parsed args:", a);
  const server = normalizeSesHost(a.host, a);
  console.log("🌐 Server:", server);

  // SendGrid API mode branch (before SMTP validation)
  if (a.provider === 'sendgrid' && a.apiKey) {
    console.log("🚀 Using transport: sendgrid_api");
    
    const validation = validateTransportCredentials('sendgrid_api', a);
    if (validation.errors.length > 0) {
      return respond({
        response_type: "ephemeral",
        text: `❌ ${validation.errors.join(' ')}`
      });
    }

    // Log with redacted secrets
    const redacted = redactSecrets(a);
    console.log("🚀 Starting SendGrid API check with payload:", redacted);
    console.log("🔧 SendGrid API normalized options:", redacted);

    try {
      const result = await checkSendgridApi({
        apiKey: a.apiKey,
        from: a.from,
        to: a.to || a.from,
        subject: a.subject,
        text: a.text,
        doSend: a.doSend === true || a.doSend === 'true',
        dnsCheck: a.dnsCheck === true || a.dnsCheck === 'true'
      });

      console.log("📊 SendGrid API check result:", result);

      // Track telemetry
      track({ provider: 'sendgrid_api', reason: result.steps.some(s => !s.ok) ? 'api_failed' : 'success', host: 'sendgrid_api' });

      // Create blocks for response
      const blocks = renderSendgridApiBlocks(result, a);
      await respond({ response_type: "in_channel", blocks });
      console.log("✅ SendGrid API response sent successfully");
      return;
    } catch (error) {
      console.log("❌ SendGrid API check failed:", error.message);
      await respond({
        response_type: "ephemeral",
        text: `❌ SendGrid API check failed: ${error.message}`
      });
      return;
    }
  }

  // Brevo API mode branch (before SMTP validation)
  if (a.provider === 'brevo' && a.apiKey) {
    console.log("🚀 Using transport: brevo_api");
    
    const validation = validateTransportCredentials('brevo_api', a);
    if (validation.errors.length > 0) {
      return respond({
        response_type: "ephemeral",
        text: `❌ ${validation.errors.join(' ')}`
      });
    }

    // Log with redacted secrets
    const redacted = redactSecrets(a);
    console.log("🚀 Starting Brevo API check with payload:", redacted);
    console.log("🔧 Brevo API normalized options:", redacted);

    try {
      const result = await checkBrevoApi({
        apiKey: a.apiKey,
        from: a.from,
        to: a.to || a.from,
        subject: a.subject,
        text: a.text,
        doSend: a.doSend === true || a.doSend === 'true',
        baseUrl: process.env.BREVO_API_BASE
      });

      console.log("📊 Brevo API check result:", result);

      // Track telemetry
      track({ provider: 'brevo_api', reason: result.steps.some(s => !s.ok) ? 'api_failed' : 'success', host: 'brevo_api' });

      // Create blocks for response
      const blocks = renderBrevoApiBlocks(result, a);
      await respond({ response_type: "in_channel", blocks });
      console.log("✅ Brevo API response sent successfully");
      return;
    } catch (error) {
      console.log("❌ Brevo API check failed:", error.message);
      await respond({
        response_type: "ephemeral",
        text: `❌ Brevo API check failed: ${error.message}`
      });
      return;
    }
  }

  // Mailchimp API mode branch (before SMTP validation)
  if (MC.isMailchimpIntent({ host: a.host, provider: a.provider, pass: a.pass })) {
    const apiKey = a.pass;
    const from = a.from;

    const errors = [], warnings = [];
    if (!apiKey) errors.push("Mailchimp: API key (pass=) is required.");
    if (!from || !from.includes("@")) errors.push("Mailchimp: from address is required.");

    let dcRes = { ok:false, dc:null, error:null }, pingRes = { ok:false };
    if (!errors.length) {
      dcRes = MC.parseDcFromKey(apiKey);
      if (!dcRes.ok) errors.push(`Mailchimp: ${dcRes.error || "Could not find datacenter (-usX) in key."}`);
    }
    if (!errors.length && dcRes.ok) {
      try {
        const ping = await MC.ping(apiKey);
        pingRes = ping;
      } catch (e) {
        warnings.push("Mailchimp: API ping failed. Check key validity and account permissions.");
      }
    }

    const domain = MC.summarizeFrom(from).domain;
    const hints = [];
    if (domain) hints.push(`Ensure ${domain} is verified as a sending domain in Mailchimp (or use a verified 'from').`);

    const result = {
      steps: [
        { step: "api_key_parse", ok: !!dcRes.ok, detail: dcRes.ok ? `Data center: ${dcRes.dc}` : "Invalid API key format (missing -usX suffix)." },
        { step: "api_ping", ok: !!pingRes.ok, detail: pingRes.ok ? "API key valid (/ping ok)" : "Ping failed" }
      ],
      summary: pingRes.ok ? "Mailchimp API key looks valid." : "API key invalid or cannot reach Mailchimp API."
    };

    // Fix suggestions
    const fixes = deriveFixes({ host: a.host || "mailchimp", validation: { errors, warnings }, result, args: a });
    result.fixes = fixes;

    const blocks = renderBlocks(`mailchimp-api (${dcRes.dc || "unknown-dc"})`, { errors, warnings }, result, null, null, null, a);
    return respond({ response_type: "in_channel", blocks });
  }

  const validation = validateArgs({ ...a, host: server });
  console.log("✅ Validation result:", validation);
  if (validation.errors.length){
    console.log("❌ Validation errors found, responding with error");
    const blocks = renderBlocks(server||"(missing host)", validation, {steps:[], summary:"Fix input errors and retry."}, null, null, null, a);
    return respond({ response_type:"ephemeral", blocks });
  }

  // Check SendGrid Sender Authentication if this is a SendGrid host
  if (server && server.toLowerCase().includes('sendgrid') && a.pass && a.from) {
    console.log("🔍 Checking SendGrid Sender Authentication...");
    try {
      const sendgridAuth = await SG.checkSendGridSenderAuth(a.pass, a.from);
      console.log("📊 SendGrid auth check result:", sendgridAuth);
      
      if (sendgridAuth.ok) {
        validation.sendgridAuth = sendgridAuth.authenticated;
        validation.sendgridDomain = sendgridAuth.domain;
        if (sendgridAuth.dnsRecords) {
          validation.sendgridDnsRecords = sendgridAuth.dnsRecords;
        }
        
        if (!sendgridAuth.authenticated) {
          validation.warnings = validation.warnings || [];
          validation.warnings.push(`SendGrid: Domain ${sendgridAuth.domain} is not authenticated. Sender Authentication required.`);
        } else {
          console.log("✅ SendGrid domain is properly authenticated");
        }
      } else {
        console.log("❌ SendGrid auth check failed:", sendgridAuth.error);
        validation.warnings = validation.warnings || [];
        validation.warnings.push(`SendGrid: Could not verify authentication status - ${sendgridAuth.error}`);
      }
    } catch (error) {
      console.log("❌ SendGrid auth check error:", error.message);
      validation.warnings = validation.warnings || [];
      validation.warnings.push(`SendGrid: Authentication check failed - ${error.message}`);
    }
  }

  const payload = {
    server,
    port: Number(a.port||587),
    tls: (a.tls||"starttls").toLowerCase(),
    from: a.from,
    to: a.to || a.from,
    username: a.user || a.from,
    password: a.pass,
    doAuth: Boolean(a.pass || a.user),
    doSend: a.send==="1" || a.send==="true"
  };

  // Apply Gmail fixes to payload for logging
  const normalizedPayload = applyProviderFixes(payload);
  console.log("🚀 Starting SMTP check with payload:", { ...normalizedPayload, password: '[REDACTED]' });
  
  // Store domain in session memory for /dnscheck
  const domain = DNS.getDomainFromEmail(payload.from);
  if (domain) {
    sessionMemory.set(command.user_id, { domain, lastCheck: new Date() });
  }
  
  let result;
  try {
    // Increase timeout when sending emails since nodemailer can take longer
    const timeoutMs = payload.doSend ? 30000 : 10000;
    result = await Promise.race([
      smtpCheck(payload),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error(`SMTP check timeout after ${timeoutMs/1000} seconds`)), timeoutMs)
      )
    ]);
    console.log("📊 SMTP check result:", result);
  } catch (error) {
    console.log("❌ SMTP check failed:", error.message);
    result = {
      steps: [{ step: "error", ok: false, detail: error.message }],
      summary: `SMTP check failed: ${error.message}`
    };
  }
  
  // Track telemetry
  const provider = getProviderFromHost(payload.server);
  const reason = getFailureReason(result);
  track({ provider, reason, host: payload.server });
  
  // Port probing
  let portResults = null;
  try {
    portResults = await probeHostPorts(payload.server, [25, 465, 587], 3000);
    console.log("🔌 Port probe results:", portResults);
  } catch (error) {
    console.log("❌ Port probe failed:", error.message);
  }
    
  const authFailed = result.steps.find(s=>s.step==="auth_login" && s.ok===false);
  const hints = providerHints(payload.server, !!authFailed);

  // Derive fixes & attach
  result.fixes = deriveFixes({ host: payload.server, validation, result, args: a });

  // Check Mandrill DNS if host is smtp.mandrillapp.com
  let mandrillDns = null;
  const isMandrill = /(^|\.)smtp\.mandrillapp\.com$/i.test(payload.server || "");
  if (isMandrill && payload.from) {
    console.log("🔍 Running Mandrill DNS checks for domain:", payload.from);
    try {
      mandrillDns = await checkMandrillDns(payload.from);
      console.log("📊 Mandrill DNS results:", mandrillDns);
    } catch (error) {
      console.log("❌ Mandrill DNS check failed:", error.message);
    }
  }

  // Check SendGrid DNS if host is SendGrid and domain is not authenticated
  let sendgridDns = null;
  const isSendGrid = /(^|\.)sendgrid\.net$/i.test(payload.server || "");
  if (isSendGrid && payload.from && validation.sendgridAuth === false) {
    console.log("🔍 Running SendGrid DNS checks for domain:", validation.sendgridDomain);
    try {
      sendgridDns = await SG.checkSendGridDNS(validation.sendgridDomain);
      console.log("📊 SendGrid DNS results:", sendgridDns);
    } catch (error) {
      console.log("❌ SendGrid DNS check failed:", error.message);
    }
  }

  // Generate merchant summary
  const merchantSummary = generateMerchantSummary(payload.server, payload.port, payload.tls, payload.from, result, mandrillDns);

  const blocks = renderBlocks(payload.server, validation, result, portResults, merchantSummary, mandrillDns, a, sendgridDns);
  console.log("📤 Sending response with blocks:", blocks.length, "blocks");
  
  try {
    await respond({ response_type:"in_channel", blocks });
    console.log("✅ Response sent successfully");
  } catch (error) {
    console.log("❌ Failed to send response:", error.message);
    // Fallback to simple text response
    await respond({
      response_type:"in_channel", 
      text: `SMTP Check Results for ${payload.server}\n\n${result.steps.map(s => `${s.ok?"✅":"❌"} ${s.step}: ${s.detail}`).join('\n')}\n\nSummary: ${result.summary}` 
    });
  }
});

// DNS check command
app.command("/dnscheck", async ({ command, ack, respond }) => {
  console.log("🔍 Received /dnscheck command:", command.text);
  await ack();
  const a = parseArgs(command.text);
  
  let domain = a.domain;
  
  // If no domain provided, try to get from session memory
  if (!domain) {
    const session = sessionMemory.get(command.user_id);
    if (session && session.domain) {
      domain = session.domain;
      console.log("📧 Using domain from session memory:", domain);
    } else {
      return respond({
        response_type: "ephemeral",
        text: "Please provide a domain: `/dnscheck domain=example.com` or run `/smtpcheck` first to auto-detect domain."
      });
    }
  }
  
  if (!domain || !domain.includes('.')) {
    return respond({
      response_type: "ephemeral",
      text: "Invalid domain. Use: `/dnscheck domain=example.com`"
    });
  }
  
  console.log("🌐 Checking DNS for domain:", domain);
  
  try {
    const dkimSelectors = a.dkim ? a.dkim.split(',').map(s => s.trim()) : [];
    const dnsSummary = await DNS.getDNSSummary(domain, dkimSelectors);
    
    const blocks = renderDNSBlocks(domain, dnsSummary);
    
    await respond({ response_type: "in_channel", blocks });
    console.log("✅ DNS check response sent successfully");
  } catch (error) {
    console.log("❌ DNS check failed:", error.message);
    await respond({
      response_type: "ephemeral",
      text: `DNS check failed: ${error.message}`
    });
  }
});

// SMTP help command
app.command("/smtphelp", async ({ command, ack, respond }) => {
  console.log("🔍 Received /smtphelp command");
  await ack();
  
  const examples = [
    {
      name: "Gmail Check",
      command: `/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=587 tls=starttls`
    },
    {
      name: "Gmail Send Test",
      command: `/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=587 tls=starttls to=recipient@example.com send=1`
    },
    {
      name: "Gmail SSL",
      command: `/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=465 tls=ssl`
    },
    {
      name: "Gmail Workspace Relay",
      command: `/smtpcheck host=smtp-relay.gmail.com from=you@company.com port=587 tls=starttls`
    },
    {
      name: "SendGrid API",
      command: `/smtpcheck provider=sendgrid from=you@example.com apiKey="SG.xxxxxx" doSend=false dnsCheck=true`
    },
    {
      name: "Office365",
      command: `/smtpcheck host=smtp.office365.com from=you@company.com user=you@company.com pass="APP_PASSWORD" port=587 tls=starttls`
    },
    {
      name: "SES",
      command: `/smtpcheck host=email-smtp.us-east-1.amazonaws.com from=you@domain.com port=587 tls=starttls`
    },
    {
      name: "Brevo API",
      command: `/smtpcheck provider=brevo from=you@domain.com apiKey="xkeysib-..." doSend=false`
    },
    {
      name: "Mandrill",
      command: `/smtpcheck host=smtp.mandrillapp.com from=you@domain.com user=you@domain.com pass="MANDRILL_API_KEY" port=587 tls=starttls`
    }
  ];
  
  const blocks = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: "*SMTP Tools Commands*\n\n• `/smtpcheck` - Test SMTP connection and authentication (add `send=1` to actually send a test email)\n• `/dnscheck` - Check DNS records (SPF, DKIM, DMARC)\n• `/smtphelp` - Show this help\n\n*SMTP Provider Examples:*\nClick buttons to copy example commands:"
      }
    }
  ];
  
  // Add example buttons
  const buttonElements = examples.map((example, i) => ({
    type: "button",
    text: { type: "plain_text", text: example.name },
    action_id: `example_${i}`,
    value: example.command
  }));
  
  blocks.push({
    type: "actions",
    elements: buttonElements.slice(0, 5) // Slack limit
  });
  
  // Add code blocks for each example
  examples.forEach(example => {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${example.name}:*\n\`\`\`${example.command}\`\`\``
      }
    });
  });
  
  await respond({ response_type: "in_channel", blocks });
  console.log("✅ SMTP help response sent successfully");
});

// Handle example button clicks
app.action(/^example_/, async ({ ack, body, respond }) => {
  await ack();
  
  const actionId = body.actions[0].action_id;
  const exampleIndex = parseInt(actionId.split('_')[1]);
  
  const examples = [
    `/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=587 tls=starttls`,
    `/smtpcheck host=smtp.gmail.com from=you@gmail.com user=you@gmail.com pass="xxxx xxxx xxxx xxxx" port=465 tls=ssl`,
    `/smtpcheck host=smtp-relay.gmail.com from=you@company.com port=587 tls=starttls`,
    `/smtpcheck host=smtp.sendgrid.net from=you@example.com user=apikey pass="SG.xxxxxx" port=587 tls=starttls`,
    `/smtpcheck host=smtp.office365.com from=you@company.com user=you@company.com pass="APP_PASSWORD" port=587 tls=starttls`,
    `/smtpcheck host=email-smtp.us-east-1.amazonaws.com from=you@domain.com port=587 tls=starttls`,
    `/smtpcheck host=smtp-relay.brevo.com from=you@domain.com user=you@domain.com pass="SMTP_KEY" port=587 tls=starttls`,
    `/smtpcheck host=smtp.mandrillapp.com from=you@domain.com user=you@domain.com pass="MANDRILL_API_KEY" port=587 tls=starttls`
  ];
  
  const command = examples[exampleIndex];
  if (command) {
    await respond({
      response_type: "in_channel",
      text: `\`\`\`${command}\`\`\``
    });
  }
});

// Helper function to render DNS blocks
function renderDNSBlocks(domain, dnsSummary) {
  const blocks = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*DNS Check Results* for \`${domain}\``
      }
    }
  ];
  
  // MX Records
  const mxRecords = dnsSummary.mx || [];
  const mxText = mxRecords.length > 0 
    ? mxRecords.slice(0, 3).map(mx => `${mx.priority} ${mx.exchange}`).join('\n')
    : 'No MX records found';
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*MX Records:*\n\`\`\`${mxText}\`\`\``
    }
  });
  
  // SPF
  const spf = dnsSummary.spf;
  const spfStatus = spf.has_spf ? "✅" : "❌";
  const spfText = spf.has_spf 
    ? `Record: ${spf.record}\nMechanisms: ${spf.mechanisms.join(', ')}\nIncludes: ${spf.includes.join(', ')}`
    : 'No SPF record found';
  const spfExplanation = spf.has_spf 
    ? '' 
    : '\n*What this means:* Receiving servers can\'t verify your sender IPs.';
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*SPF:* ${spfStatus}\n\`\`\`${spfText}\`\`\`${spfExplanation}`
    }
  });
  
  // DMARC
  const dmarc = dnsSummary.dmarc;
  const dmarcStatus = dmarc.has_dmarc ? "✅" : "❌";
  const dmarcText = dmarc.has_dmarc
    ? `Policy: ${dmarc.policy}\nRUA: ${dmarc.rua.join(', ')}\nRUF: ${dmarc.ruf.join(', ')}\nPCT: ${dmarc.pct || '100'}`
    : 'No DMARC record found';
  const dmarcExplanation = dmarc.has_dmarc && dmarc.policy === 'none'
    ? '\n*What this means:* Reports only; mail not protected. Consider quarantine/reject.'
    : dmarc.has_dmarc ? '' : '\n*What this means:* No DMARC policy; mail may be rejected or quarantined.';
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*DMARC:* ${dmarcStatus}\n\`\`\`${dmarcText}\`\`\`${dmarcExplanation}`
    }
  });
  
  // DKIM (if selectors provided)
  const dkim = dnsSummary.dkim || {};
  if (Object.keys(dkim).length > 0) {
    const dkimText = Object.entries(dkim).map(([selector, info]) => 
      `${selector}: ${info.exists ? '✅' : '❌'} ${info.keyFragment || ''}`
    ).join('\n');
    const dkimExplanation = Object.values(dkim).some(info => !info.exists)
      ? '\n*What this means:* Missing DKIM keys; mail may fail authentication. Sign outgoing mail and publish public key.'
      : '';
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*DKIM:*\n\`\`\`${dkimText}\`\`\`${dkimExplanation}`
      }
    });
  }
  
  return blocks;
}

(async () => {
    await app.start();
  console.log("⚡️ Slack SMTP checker running (Socket Mode)");
})();