// api/version.js - Returns the live Vercel deployment ID so open browser tabs auto-update
const fs = require('fs');
const path = require('path');

function getFallbackBuildHash() {
  try {
    const root = process.cwd();
    const files = fs.readdirSync(root).filter(f => /\.(js|html|css)$/i.test(f));
    let latest = 0;
    for (const f of files) {
      const st = fs.statSync(path.join(root, f));
      if (st.mtimeMs > latest) latest = Math.floor(st.mtimeMs);
    }
    return `${files.length}-${latest}`;
  } catch (_) {
    return 'v1';
  }
}

const FALLBACK_HASH = getFallbackBuildHash();

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const version =
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_URL ||
    FALLBACK_HASH;

  res.status(200).json({ version: String(version) });
};