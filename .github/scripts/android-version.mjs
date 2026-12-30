import { readFileSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
if (!match) throw new Error('Android packaging requires a numeric major.minor.patch version.');
const [major, minor, patch] = match.slice(1).map(Number);
if (major > 2099 || minor > 999 || patch > 999) {
  throw new Error('Version exceeds the supported Android versionCode range.');
}
const versionCode = major * 1_000_000 + minor * 1_000 + patch + 1;
const file = 'android/app/build.gradle';
const gradle = readFileSync(file, 'utf8');
const codePattern = /^([ \t]*versionCode[ \t]+)\d+[ \t]*$/m;
const namePattern = /^([ \t]*versionName[ \t]+)["'][^"']+["'][ \t]*$/m;
if (!codePattern.test(gradle) || !namePattern.test(gradle)) {
  throw new Error('Expected Capacitor versionCode/versionName declarations in app/build.gradle.');
}
writeFileSync(file, gradle.replace(codePattern, (_, prefix) => `${prefix}${versionCode}`).replace(namePattern, (_, prefix) => `${prefix}"${version}"`));
