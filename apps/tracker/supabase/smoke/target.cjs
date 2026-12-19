// Which Supabase project a smoke test runs against. Shared by the smoke scripts.
//
// Defaults to the staging project in .env.staging.local, so a bare run can never touch production.
// To run against another project, name its env file on purpose:   --env .env.local
// Each file needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (the same names the app reads).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function loadTarget(argv = process.argv.slice(2)) {
  const flag = argv.indexOf('--env');
  const file = flag >= 0 ? argv[flag + 1] : '.env.staging.local';
  const full = path.resolve(root, file || '');
  if (!file || !fs.existsSync(full)) {
    console.error(`No env file at ${full}\nCreate .env.staging.local in apps/tracker with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for the staging project, or pass --env <file>.`);
    process.exit(2);
  }
  const env = Object.fromEntries(
    fs.readFileSync(full, 'utf8')
      .split(/\r?\n/).filter((l) => l.includes('=') && !l.trimStart().startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')]),
  );
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error(`${file} needs both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY`);
    process.exit(2);
  }
  console.log(`Target: ${new URL(url).host} (${file})\n`);
  return { url, key };
}

module.exports = { loadTarget };
