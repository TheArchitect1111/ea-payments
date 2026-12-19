import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

function identity(email, password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { email, passwordHash: `scrypt$${salt}$${hash}` };
}

try {
  const { alpha, beta } = JSON.parse(readFileSync(0, 'utf8'));
  if ([alpha, beta].some((password) => typeof password !== 'string' ||
      password.length < 16 || password.length > 128 || password.trim() !== password) || alpha === beta) {
    process.exitCode = 1;
  } else {
    process.stdout.write(JSON.stringify({
      alpha: identity('brickmail1@gmail.com', alpha),
      beta: identity('freedom@efficiencyarchitects.online', beta),
    }));
  }
} catch {
  process.exitCode = 1;
}
