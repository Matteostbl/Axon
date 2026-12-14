const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const releaseDir = path.join(__dirname, '..', 'release');
if (!fs.existsSync(releaseDir)) {
  console.error('release/ directory not found.');
  process.exit(1);
}

const targets = fs
  .readdirSync(releaseDir)
  .filter((name) => /^AXON-Setup-.*\.exe$/i.test(name) || name === 'latest.yml')
  .sort();

if (targets.length === 0) {
  console.error('No AXON-Setup-*.exe or latest.yml artifacts found in release/.');
  process.exit(1);
}

const lines = targets.map((name) => {
  const fullPath = path.join(releaseDir, name);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
  return `${hash}  ${name}`;
});

const outPath = path.join(releaseDir, 'SHA256SUMS.txt');
fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Generated ${outPath}:`);
for (const line of lines) {
  console.log(`  ${line}`);
}
