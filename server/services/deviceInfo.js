/**
 * Lightweight request fingerprinting: browser, OS, device type, IP and a
 * best-effort location. No third-party lookup is made unless GEOIP_LOOKUP=true.
 */

function detectBrowser(ua) {
  const rules = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/, "Edge"],
    [/OPR\/([\d.]+)/, "Opera"],
    [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"],
    [/Firefox\/([\d.]+)/, "Firefox"],
    [/FxiOS\/([\d.]+)/, "Firefox"],
    [/CriOS\/([\d.]+)/, "Chrome"],
    [/Chrome\/([\d.]+)/, "Chrome"],
    [/Version\/([\d.]+).*Safari/, "Safari"],
    [/PostmanRuntime\/([\d.]+)/, "Postman"],
    [/curl\/([\d.]+)/, "curl"],
  ];
  for (const [re, name] of rules) {
    const m = ua.match(re);
    if (m) return `${name} ${m[1].split(".")[0]}`;
  }
  return "Unknown browser";
}

function detectOs(ua) {
  if (/Windows NT 10/.test(ua)) return "Windows 10/11";
  if (/Windows NT/.test(ua)) return "Windows";
  if (/iPhone|iPad|iPod/.test(ua)) {
    const m = ua.match(/OS (\d+)[_\d]*/);
    return m ? `iOS ${m[1]}` : "iOS";
  }
  if (/Android/.test(ua)) {
    const m = ua.match(/Android ([\d.]+)/);
    return m ? `Android ${m[1].split(".")[0]}` : "Android";
  }
  if (/Mac OS X/.test(ua)) return "macOS";
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown OS";
}

function detectDeviceType(ua) {
  if (/iPad|Tablet|(Android(?!.*Mobile))/.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android.*Mobile/.test(ua)) return "mobile";
  if (/bot|crawl|spider|curl|Postman/i.test(ua)) return "other";
  return "desktop";
}

/**
 * The caller's IP. X-Forwarded-For is only honoured when TRUST_PROXY is set
 * (Express then resolves req.ip from it); otherwise any client could put a fake
 * address in that header and it would end up in the security logs.
 */
export function getClientIp(req) {
  const raw = (process.env.TRUST_PROXY ? req.ip : req.socket?.remoteAddress) || req.ip || "";
  return String(raw).replace(/^::ffff:/, "");
}

function isPrivateIp(ip) {
  return (
    !ip ||
    ip === "::1" ||
    ip.startsWith("127.") ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith("fc") ||
    ip.startsWith("fd") ||
    ip.startsWith("fe80")
  );
}

async function lookupLocation(ip, timezone) {
  if (isPrivateIp(ip)) {
    return timezone ? `Local network (${timezone})` : "Local network";
  }
  if (process.env.GEOIP_LOOKUP === "true") {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,city,regionName,country`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      const data = await res.json();
      if (data.status === "success") {
        return [data.city, data.regionName, data.country].filter(Boolean).join(", ");
      }
    } catch {
      // fall through to the timezone hint
    }
  }
  return timezone ? `Approx. ${timezone}` : "Unknown";
}

/** Collect the device fields stored on sessions and login activity rows. */
export async function getDeviceInfo(req) {
  const ua = String(req.headers["user-agent"] || "").slice(0, 512);
  const deviceId = String(req.headers["x-device-id"] || "").slice(0, 100);
  const timezone = String(req.headers["x-timezone"] || "").slice(0, 64);
  const ip = getClientIp(req);
  return {
    deviceId,
    userAgent: ua,
    browser: detectBrowser(ua),
    os: detectOs(ua),
    deviceType: detectDeviceType(ua),
    ip,
    location: await lookupLocation(ip, timezone),
  };
}

export function describeDevice(info) {
  return `${info.browser} on ${info.os}`;
}
