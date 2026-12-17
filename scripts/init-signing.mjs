#!/usr/bin/env node
/**
 * init-signing — сгенерировать СВОЙ ключ подписи и запинить его.
 *
 * Подпись в Hermes опциональна: без неё валидаторы работают как раньше
 * (require_signed_artifacts по умолчанию выключен). Этот скрипт нужен
 * тому пользователю, который решил подписывать артефакты сам:
 *   1. генерирует Ed25519-пару локально;
 *   2. приватный ключ пишет в memory/keys/private/<key_id>.key (mode 0600,
 *      gitignored — ключ не должен попадать в git и агентскую память);
 *   3. публичный ключ пишет в memory/keys/public/<key_id>.pub;
 *   4. добавляет пин {key_id, fingerprint} в schemas/common/trusted-keys.json —
 *      валидаторы доверяют подписи только запиненных ключей.
 *
 * Использование:
 *   npm run init:signing -- --key-id owner-2026 [--remove-demo]
 *
 * Exit codes: 0 ok, 1 операционная ошибка, 3 usage.
 */
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from './lib/repo-root.mjs';
import { generateEd25519KeyPair, fingerprintPublicKey } from './lib/signed-artifact.mjs';

const KEY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function printUsage() {
  console.error(`
init-signing — создать свой ключ подписи Hermes Protocol

Usage:
  npm run init:signing -- --key-id <id> [--remove-demo]

Options:
  --key-id <id>   Идентификатор ключа (по умолчанию owner-<текущий год>)
  --remove-demo   Убрать demo-пин (demo-2026) из trusted-keys.json
  --help, -h      Show this help

Что делает скрипт:
  - приватный ключ -> memory/keys/private/<key_id>.key (0600, в git не попадает)
  - публичный ключ  -> memory/keys/public/<key_id>.pub
  - fingerprint     -> пин в schemas/common/trusted-keys.json

Дальше: подписывайте артефакты \`npm run sign -- <file> --key-id <id> --producer <agent> --type <type>\`,
при желании включите require_signed_artifacts в schemas/common/policy-config.json.
`);
}

function usageError(message) {
  console.error('\u274C ' + message);
  printUsage();
  process.exit(3);
}

let keyId = null;
let removeDemo = false;
const args = process.argv.slice(2);

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') {
    printUsage();
    process.exit(0);
  } else if (arg === '--key-id') {
    if (keyId !== null) usageError('duplicate --key-id option');
    const next = args[i + 1];
    if (next === undefined || next.startsWith('--')) usageError('--key-id requires a value');
    keyId = next;
    i += 1;
  } else if (arg.startsWith('--key-id=')) {
    if (keyId !== null) usageError('duplicate --key-id option');
    keyId = arg.slice('--key-id='.length);
    if (!keyId) usageError('--key-id= requires a non-empty value');
  } else if (arg === '--remove-demo') {
    removeDemo = true;
  } else if (arg === '--help' || arg === '-h') {
    printUsage();
    process.exit(0);
  } else if (arg.startsWith('--')) {
    usageError('unknown option: ' + arg);
  }
}

keyId ??= 'owner-' + new Date().getFullYear();
if (!KEY_ID_PATTERN.test(keyId) || keyId.includes('..')) {
  console.error('\u274C Invalid --key-id "' + keyId + '" (expected ' + KEY_ID_PATTERN + ', no path separators)');
  process.exit(3);
}

const privateDir = path.join(repoRoot, 'memory', 'keys', 'private');
const publicDir = path.join(repoRoot, 'memory', 'keys', 'public');
const privatePath = path.join(privateDir, keyId + '.key');
const publicPath = path.join(publicDir, keyId + '.pub');
const pinsPath = path.join(repoRoot, 'schemas', 'common', 'trusted-keys.json');

if (fs.existsSync(privatePath) || fs.existsSync(publicPath)) {
  console.error('\u274C Key files already exist for key_id "' + keyId + '" (' + privatePath + ' / ' + publicPath + '). Refusing to overwrite — a private key is never regenerated silently.');
  process.exit(1);
}

let pinsConfig = { keys: [] };
if (fs.existsSync(pinsPath)) {
  try {
    pinsConfig = JSON.parse(fs.readFileSync(pinsPath, 'utf8'));
  } catch (error) {
    console.error('\u274C Cannot parse ' + pinsPath + ': ' + error.message);
    process.exit(1);
  }
  if (!Array.isArray(pinsConfig.keys)) {
    console.error('\u274C ' + pinsPath + ': поле "keys" должно быть массивом');
    process.exit(1);
  }
}
if (pinsConfig.keys.some((k) => k.key_id === keyId)) {
  console.error('\u274C key_id "' + keyId + '" уже запинен в trusted-keys.json. Выберите другой --key-id или удалите старую запись вручную.');
  process.exit(1);
}

const pair = generateEd25519KeyPair();
const fingerprint = fingerprintPublicKey(pair.publicKey);

try {
  fs.mkdirSync(path.dirname(privatePath), { recursive: true });
  fs.mkdirSync(path.dirname(publicPath), { recursive: true });
  fs.writeFileSync(privatePath, pair.privateKey.endsWith('\n') ? pair.privateKey : (pair.privateKey + '\n'), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(publicPath, pair.publicKey.endsWith('\n') ? pair.publicKey : (pair.publicKey + '\n'), { flag: 'wx' });
} catch (error) {
  console.error('\u274C Failed to write key files: ' + error.message);
  process.exit(1);
}

if (removeDemo) {
  pinsConfig.keys = pinsConfig.keys.filter((k) => k.demo !== true);
}
pinsConfig.keys.push({ key_id: keyId, algorithm: 'ed25519', fingerprint });
try {
  fs.writeFileSync(pinsPath, JSON.stringify(pinsConfig, null, 2) + '\n');
} catch (error) {
  console.error('\u274C Key files written, but failed to update ' + pinsPath + ': ' + error.message);
  console.error('   Pin manually: ' + keyId + ' ' + fingerprint);
  process.exit(1);
}

console.log('\u2705 Signing key created and pinned:');
console.log('   key_id:      ' + keyId);
console.log('   fingerprint: ' + fingerprint);
console.log('   private key: ' + privatePath + ' (mode 0600, gitignored — back it up securely, never commit)');
console.log('   public key:  ' + publicPath);
console.log('   pin:         ' + pinsPath);
console.log('Next:');
console.log('   npm run sign -- <artifact.json> --key-id ' + keyId + ' --producer <agent> --type <artifact_type>');
console.log('   (optional) set security.require_signed_artifacts=true in schemas/common/policy-config.json');