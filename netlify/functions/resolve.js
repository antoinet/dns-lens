const dns = require("dns");
const { promisify } = require("util");

const SWISSCOM_BLOCK_IPS = {
  "195.186.4.210": "Blocked — Federal Act on Gambling",
  "195.186.4.211": "Blocked",
  "195.186.4.212": "Blocked",
  "195.186.4.213": "Blocked — \"Court Order\"",
  "195.186.4.214": "Blocked — Malware/Phishing",
};

const RESOLVERS = {
  swisscom: ["195.186.1.1", "195.186.1.111", "195.186.4.110"], // dns[1-3].bluewin.ch
  quad9: ["9.9.9.9", "149.112.112.112"], // quad9.net
};

// Recursively resolve CNAMEs to A records, tracking the chain
async function resolveTransitive(resolver, domain, depth = 0) {
  if (depth > 10) {
    return { error: "CNAME_LOOP", message: "Too many CNAME redirects" };
  }

  const resolve4 = promisify(resolver.resolve4.bind(resolver));
  const resolveCname = promisify(resolver.resolveCname.bind(resolver));

  // Try A records first
  try {
    const addresses = await resolve4(domain);
    return { addresses, chain: depth > 0 ? [domain] : [] };
  } catch (errA) {
    // If no A record, try CNAME
    if (errA.code === "ENODATA" || errA.code === "ENOTFOUND") {
      try {
        const cnames = await resolveCname(domain);
        if (cnames && cnames.length > 0) {
          const cnameTarget = cnames[0];
          const result = await resolveTransitive(resolver, cnameTarget, depth + 1);
          if (result.chain) {
            result.chain.unshift(domain);
          }
          return result;
        }
      } catch (errCname) {
        // No CNAME either
      }
      return {
        error: errA.code === "ENOTFOUND" ? "NXDOMAIN" : errA.code,
        message:
          errA.code === "ENOTFOUND"
            ? "Domain does not exist (NXDOMAIN)"
            : `DNS error: ${errA.code}`,
      };
    }
    return {
      error: errA.code,
      message: `DNS error: ${errA.code}`,
    };
  }
}

async function queryResolver(resolverName, domain) {
  const resolver = new dns.Resolver();
  resolver.setServers(RESOLVERS[resolverName]);

  try {
    const result = await resolveTransitive(resolver, domain);
    if (result.error) {
      return { status: "error", code: result.error, message: result.message };
    }

    const addresses = result.addresses || [];
    const blockReasons = addresses
      .filter((ip) => SWISSCOM_BLOCK_IPS[ip])
      .map((ip) => ({ ip, reason: SWISSCOM_BLOCK_IPS[ip] }));

    return {
      status: "ok",
      addresses,
      chain: result.chain || [],
      blocked: resolverName === "swisscom" && blockReasons.length > 0,
      blockReasons: resolverName === "swisscom" ? blockReasons : [],
    };
  } catch (err) {
    return {
      status: "error",
      code: err.code || "UNKNOWN",
      message: err.message || "Unknown error",
    };
  }
}

exports.handler = async (event, context) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  const params = event.queryStringParameters || {};
  const domain = (params.domain || "").trim().toLowerCase();

  if (!domain) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Missing domain parameter" }),
    };
  }

  // Basic domain validation
  const domainRegex =
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
  if (!domainRegex.test(domain)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid domain name" }),
    };
  }

  const [swisscom, quad9] = await Promise.all([
    queryResolver("swisscom", domain),
    queryResolver("quad9", domain),
  ]);

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ domain, swisscom, quad9 }),
  };
};
