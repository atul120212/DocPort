// Server-only database configuration. The public CA is scoped to Supabase hosts.
// https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
// Supabase Root 2021 CA, expires 2031-04-26. DB_SSL_CA overrides it during rotation.
const supabaseCA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

type DbPurpose = 'api' | 'worker' | 'migration' | 'check';

export function isSupabaseHost(hostname: string) {
  return hostname.endsWith('.pooler.supabase.com') || /^db\.[a-z0-9-]+\.supabase\.co$/.test(hostname);
}

export function postgresConfig(
  raw: string,
  env: Record<string, string | undefined>,
  purpose: DbPurpose,
) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Invalid database connection URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Use a PostgreSQL URL');
  const hosted = isSupabaseHost(url.hostname);
  const port = Number(url.port || 5432);
  const max = purpose === 'migration' || purpose === 'check' ? 1 :
    Number(env.DB_POOL_MAX || (purpose === 'worker' ? 4 : hosted || env.VERCEL ? 2 : 8));
  if (!Number.isSafeInteger(max) || max < 1) throw new Error('DB_POOL_MAX must be a positive integer');
  const common = { max, connectionTimeoutMillis: 8000, idleTimeoutMillis: 15000 };
  const ca = env.DB_SSL_CA?.replace(/\\n/g, '\n').trim();
  if (!hosted) {
    return {
      ...common, connectionString: raw,
      ...(env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } } : {}),
    };
  }

  const username = decodeURIComponent(url.username);
  if (!url.password || !username || url.hash || ![5432, 6543].includes(port)) {
    throw new Error('Check Supabase username, encoded password and pooler port');
  }
  if (url.hostname.endsWith('.pooler.supabase.com') && !username.includes('.')) {
    throw new Error('Use role.project-ref in the Supabase shared pooler URL');
  }
  if (purpose === 'migration' && port !== 5432) {
    throw new Error('Use a Supabase direct or session connection on port 5432 for migrations');
  }
  if (purpose === 'api' || purpose === 'worker') {
    if (username.split('.')[0] !== 'adf_app' && (env.NODE_ENV === 'production' || env.VERCEL)) {
      throw new Error('Use the restricted adf_app login for Supabase runtime traffic');
    }
  }
  // Use explicit parameters so pg cannot overwrite verified TLS with URL sslmode options.
  return {
    ...common, host: url.hostname, port, user: username, password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
    ssl: { ca: ca || supabaseCA, rejectUnauthorized: true },
  };
}
