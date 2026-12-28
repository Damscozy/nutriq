/* global __dirname */
/**
 * Reads a finished release the way an attacker would and fails if it gives away a secret:
 *   node scripts/check-release.js <app.apk | folder from "expo export">
 * It looks for every private value in this computer's .env files, such as the RevenueCat Test Store key and the
 * server's passwords, for well-known kinds of keys, and for an APK signed with Android's public debug key.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/** Settings that are meant to be readable in the app. */
const PUBLIC = /^(EXPO_PUBLIC_(?!REVENUECAT_TEST_KEY)|GOOGLE_)/;
const PRIVATE_NAME = /KEY|SECRET|PASSWORD|TOKEN|DATABASE_URL|AUTH/;
const PATTERNS = {
  'a private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'a database address with its password': /postgres(?:ql)?:\/\/[^\s:/]+:[^\s@]+@/,
  'an AI provider key': /sk-(?:proj|ant|svcacct)-[\w-]{16}/,
  'a live payment key': /[rs]k_live_\w{16}/,
  'an AWS key': /AKIA[0-9A-Z]{16}/,
  'a signed-in session': /eyJhbGciOi[\w-]+\.eyJ/,
};

function privateValues() {
  const root = path.join(__dirname, '..');
  const files = ['.env', '.env.local', '.env.production', '.env.production.local', '../../.env', '../../.env.local', '../../backend/.env'];
  const out = {};
  for (const file of files.map((f) => path.join(root, f)).filter((f) => fs.existsSync(f))) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = /^\s*(?:export\s+)?(\w+)\s*=\s*(["']?)(.*?)\2\s*$/.exec(line);
      if (m && m[3].length >= 12 && PRIVATE_NAME.test(m[1]) && !PUBLIC.test(m[1])) out[m[1]] = m[3];
    }
  }
  return out;
}

/** The app's code and settings, by name. */
function contents(target) {
  if (!fs.statSync(target).isDirectory()) {
    const read = (name) => execFileSync('unzip', ['-p', target, name], { maxBuffer: 512 * 1024 * 1024 });
    return { 'index.android.bundle': read('assets/index.android.bundle'), 'app.config': read('assets/app.config') };
  }
  const files = fs.readdirSync(target, { recursive: true }).filter((f) => /\.(hbc|js|json|bundle)$/.test(f));
  return Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(target, f))]));
}

function problems(target) {
  const found = [];
  const secrets = Object.entries(privateValues());
  const files = Object.entries(contents(target));
  if (!files.some(([name]) => /\.(hbc|js|bundle)$/.test(name))) found.push('no app code was found to check');
  for (const [name, data] of files) {
    const text = data.toString('latin1');
    for (const [key, value] of secrets) if (text.includes(value)) found.push(`${name} contains ${key}`);
    for (const [what, pattern] of Object.entries(PATTERNS)) if (pattern.test(text)) found.push(`${name} contains ${what}`);
  }
  if (process.env.ALLOW_DEBUG_SIGNING !== '1' && target.endsWith('.apk') && fs.readFileSync(target).includes('Android Debug')) found.push("it is signed with Android's public debug key");
  return found;
}

const target = process.argv[2];
if (!target) {
  console.error('usage: node scripts/check-release.js <app.apk | export folder>');
  process.exit(2);
}
const found = problems(target);
if (found.length) {
  console.error(`Do not release this build:\n${found.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('Release check passed: no secrets found in the app.');
