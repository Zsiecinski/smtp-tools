import axios from "axios";

/**
 * Brevo API transport for SMTP checking
 * Uses Brevo's REST API instead of raw SMTP when provider=brevo and apiKey is present
 */

export async function checkBrevoApi(opts) {
  const base = opts.baseUrl ?? "https://api.brevo.com/v3";
  const timeout = opts.timeoutMs ?? 10000;

  const headers = {
    "api-key": opts.apiKey,
    "content-type": "application/json"
  };

  const steps = [];

  // 1) Auth probe — minimal call to verify key (GET with small limit)
  try {
    console.log("🔑 Testing Brevo API authentication...");
    const url = `${base}/smtp/statistics/events`;
    // Using GET with a small limit since HEAD isn't guaranteed:
    await axios.get(url, {
      headers,
      timeout,
      params: { limit: 1 }
    });
    steps.push({ step: "auth_probe", ok: true, detail: "API key accepted" });
    console.log("✅ Brevo API authentication successful");
  } catch (e) {
    const status = e?.response?.status || 'unknown';
    const statusText = e?.response?.statusText || '';
    const errorDetail = `API key rejected: ${status} ${statusText}`.trim();
    steps.push({
      step: "auth_probe",
      ok: false,
      detail: errorDetail
    });
    console.log("❌ Brevo API authentication failed:", errorDetail);
    return {
      transport: "brevo_api",
      steps,
      summary: "Authentication failed. Check API key or Brevo account permissions."
    };
  }

  if (opts.doSend) {
    // 2) Real send
    try {
      console.log("📧 Sending email via Brevo API...");
      const payload = {
        sender: { email: opts.from },
        to: [{ email: opts.to }],
        subject: opts.subject || "SMTPCheck / API test",
        textContent: opts.text || "Hello from Brevo API"
      };
      
      const res = await axios.post(`${base}/smtp/email`, payload, { headers, timeout });
      const messageId = res.data?.messageId ?? "unknown";
      
      steps.push({
        step: "send",
        ok: true,
        detail: `Message queued. Message ID: ${messageId}`
      });
      
      console.log("✅ Brevo API send successful, Message ID:", messageId);
      return {
        transport: "brevo_api",
        steps,
        summary: "Brevo API send succeeded."
      };
    } catch (e) {
      const status = e?.response?.status || 'unknown';
      const statusText = e?.response?.statusText || '';
      const errorDetail = `Send failed: ${status} ${statusText}`.trim();
      
      steps.push({
        step: "send",
        ok: false,
        detail: errorDetail
      });
      
      console.log("❌ Brevo API send failed:", errorDetail);
      return {
        transport: "brevo_api",
        steps,
        summary: "Send failed via Brevo API."
      };
    }
  } else {
    // Dry run only
    console.log("🔍 Dry run mode - no email sent");
    steps.push({ step: "send", ok: true, detail: "Dry run (doSend=false), no email sent" });
    return {
      transport: "brevo_api",
      steps,
      summary: "Brevo API reachable and authenticated. Dry run complete."
    };
  }
}
