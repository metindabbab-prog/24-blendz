#!/usr/bin/env node
import { randomBytes, scryptSync } from 'node:crypto';

const password = process.argv[2];

if (!password) {
  console.error('Usage: npm run admin:hash -- "your-password"');
  process.exit(1);
}

if (password.length < 10) {
  console.error('Choose a password of at least 10 characters.');
  process.exit(1);
}

const salt = randomBytes(16);
const derived = scryptSync(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 });

console.log('');
console.log('Add this line to .env.local:');
console.log('');
console.log(`ADMIN_PASSWORD_HASH=scrypt:${salt.toString('hex')}:${derived.toString('hex')}`);
console.log('');
