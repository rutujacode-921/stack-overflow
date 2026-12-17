/**
 * Send an SMS. Uses Twilio's REST API when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN
 * and TWILIO_FROM are set. Without them (local development) the message is
 * printed to the server console and reported as "dev" so callers can surface
 * the code for testing.
 */
export async function sendSms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  const countryCode = process.env.SMS_DEFAULT_COUNTRY_CODE || "+91";
  const digits = String(to || "").replace(/\D/g, "");
  if (!digits) return { status: "failed" };
  const e164 = String(to).trim().startsWith("+")
    ? `+${digits}`
    : digits.length > 10
    ? `+${digits}`
    : `${countryCode}${digits}`;

  if (sid && token && from) {
    try {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: e164, From: from, Body: body }),
        }
      );
      if (!res.ok) {
        console.error("📱 Twilio SMS failed:", res.status, await res.text());
        return { status: "failed" };
      }
      return { status: "sent" };
    } catch (err) {
      console.error("📱 Twilio SMS error:", err.message);
      return { status: "failed" };
    }
  }

  console.log(`📱 [DEV SMS to ${e164}] ${body}`);
  return { status: "dev" };
}
