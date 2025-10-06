import axios from "axios";
import { promises as dns } from "dns";

/**
 * SendGrid API transport for SMTP checking
 * Uses SendGrid's REST API instead of raw SMTP when provider=sendgrid and apiKey is present
 */

export async function checkSendgridApi(opts) {
  const steps = [];
  const headers = { 
    Authorization: `Bearer ${opts.apiKey}`, 
    "content-type": "application/json" 
  };
  const timeout = opts.timeoutMs ?? 10000;

  // 1) Auth probe
  try {
    console.log("🔑 Testing SendGrid API authentication...");
    await axios.get(`https://api.sendgrid.com/v3/user/account`, { headers, timeout });
    steps.push({ step: "auth_probe", ok: true, detail: "API key accepted" });
    console.log("✅ SendGrid API authentication successful");
  } catch (e) {
    const status = e?.response?.status || 'unknown';
    const errorDetail = `SendGrid API error: ${status}`;
    steps.push({ step: "auth_probe", ok: false, detail: errorDetail });
    console.log("❌ SendGrid API authentication failed:", errorDetail);
    return { 
      transport: "sendgrid_api", 
      steps, 
      summary: "Authentication failed. Check API key or scopes." 
    };
  }

  // 2) Optional DNS / sender auth
  let dnsSummary = null;
  if (opts.dnsCheck) {
    const rootDomain = opts.from.split("@")[1]?.trim().toLowerCase();
    console.log("🔍 Checking SendGrid Sender Authentication for domain:", rootDomain);
    
    try {
      const { data } = await axios.get(`https://api.sendgrid.com/v3/sender_auth/domains`, {
        headers, 
        timeout, 
        params: { domain: rootDomain }
      });
      
      const match = Array.isArray(data?.result)
        ? data.result.find((d) => d?.domain === rootDomain) ?? data.result[0]
        : null;

      const expected = match?.dns || {};
      const toCheck = [];

      if (expected?.dkim1) toCheck.push({ name: expected.dkim1.host, type: "CNAME", expect: expected.dkim1.data });
      if (expected?.dkim2) toCheck.push({ name: expected.dkim2.host, type: "CNAME", expect: expected.dkim2.data });
      if (expected?.mailCname) toCheck.push({ name: expected.mailCname.host, type: "CNAME", expect: expected.mailCname.data });

      // SPF (domain TXT lookup)
      toCheck.push({ name: rootDomain, type: "TXT" });

      const rows = [];
      for (const rec of toCheck) {
        try {
          if (rec.type === "CNAME") {
            const vals = await dns.resolveCname(rec.name);
            const cur = vals?.[0];
            rows.push({ 
              record: `${rec.name} CNAME`, 
              expected: rec.expect, 
              current: cur, 
              ok: rec.expect ? cur === rec.expect : !!cur 
            });
          } else {
            const txts = await dns.resolveTxt(rec.name);
            const flat = (txts || []).map(a => a.join("")).join(" | ");
            const ok = /\bv=spf1\b/i.test(flat) && /include:sendgrid\.net/i.test(flat);
            rows.push({ 
              record: `${rec.name} TXT (SPF)`, 
              expected: 'v=spf1 ... include:sendgrid.net ...', 
              current: flat || "(none)", 
              ok 
            });
          }
        } catch (error) {
          rows.push({ 
            record: `${rec.name} ${rec.type}`, 
            expected: rec.expect, 
            current: "(lookup failed)", 
            ok: false 
          });
        }
      }

      dnsSummary = {
        domain: rootDomain,
        authenticated: !!match?.valid,
        rows,
      };
      
      steps.push({ 
        step: "dns_check", 
        ok: true, 
        detail: `Checked ${rows.length} records for ${rootDomain}` 
      });
      
      console.log("✅ SendGrid DNS check completed");
    } catch (e) {
      const errorDetail = "Could not fetch domain auth from SendGrid API";
      steps.push({ step: "dns_check", ok: false, detail: errorDetail });
      console.log("❌ SendGrid DNS check failed:", errorDetail);
    }
  }

  // 3) Optional send (or dry-run)
  if (opts.doSend) {
    try {
      console.log("📧 Sending email via SendGrid API...");
      const payload = {
        from: { email: opts.from },
        personalizations: [{ to: [{ email: opts.to }] }],
        subject: opts.subject || "SMTPCheck / API test",
        content: [{ type: "text/plain", value: opts.text || "Hello from SendGrid API" }]
      };
      
      const res = await axios.post(`https://api.sendgrid.com/v3/mail/send`, payload, { headers, timeout });
      steps.push({ 
        step: "send", 
        ok: true, 
        detail: `Mail send accepted (HTTP ${res.status})` 
      });
      
      console.log("✅ SendGrid API send successful");
    } catch (e) {
      const status = e?.response?.status || 'unknown';
      const errorDetail = `Send failed (HTTP ${status})`;
      steps.push({ step: "send", ok: false, detail: errorDetail });
      
      console.log("❌ SendGrid API send failed:", errorDetail);
      return { 
        transport: "sendgrid_api", 
        steps, 
        dnsSummary, 
        summary: "Send failed via SendGrid API." 
      };
    }
  } else {
    console.log("🔍 Dry run mode - no email sent");
    steps.push({ 
      step: "send", 
      ok: true, 
      detail: "Dry run (doSend=false), no email sent" 
    });
  }

  return { 
    transport: "sendgrid_api", 
    steps, 
    dnsSummary, 
    summary: "SendGrid API reachable & authenticated." 
  };
}




