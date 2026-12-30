import readline from 'node:readline';
import { closeDatabasePool, query } from '../src/config/db.js';
import { env, getMissingDatabaseEnvVars } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
import { adminSetupSchema } from '../src/validators/auth.validator.js';

const promptText = (rl, question) =>
  new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer));
  });

const promptPassword = (question) =>
  new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let password = '';

    const onData = (char) => {
      if (char === '\r' || char === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(password);
        return;
      }

      // Ctrl+C
      if (char === '\u0003') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        reject(new Error('Setup aborted by user.'));
        return;
      }

      // Backspace / Delete
      if (char === '\u007f' || char === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
        return;
      }

      password += char;
      process.stdout.write('*');
    };

    stdin.on('data', onData);
  });

const createInitialAdmin = async () => {
  const missingDbVars = getMissingDatabaseEnvVars();
  if (missingDbVars.length > 0) {
    console.error(`[ADMIN SETUP] Missing required DB environment variable(s): ${missingDbVars.join(', ')}`);
    process.exit(1);
  }

  let rl;

  try {
    // Enforce single-administrator rule and prevent duplicate accounts
    const [existing] = await query('SELECT COUNT(*) AS count FROM admins');
    if (Number(existing[0]?.count || 0) > 0) {
      console.error(
        '[ADMIN SETUP] An administrator account already exists. Only one administrator account is allowed.',
      );
      process.exitCode = 1;
      return;
    }

    console.log(`\n=== Career Management System — One-Time Admin Setup (${env.db.name}) ===`);
    console.log('Password requirements: min 10 chars, uppercase, lowercase, number, and special character.\n');

    rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const name = await promptText(rl, 'Admin Name: ');
    const email = await promptText(rl, 'Admin Email: ');
    rl.close();
    rl = null;

    const password = await promptPassword('Admin Password: ');
    const confirmPassword = await promptPassword('Confirm Password: ');

    if (password !== confirmPassword) {
      console.error('[ADMIN SETUP] Passwords do not match.');
      process.exitCode = 1;
      return;
    }

    const parsed = adminSetupSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      console.error('[ADMIN SETUP] Validation failed:');
      for (const issue of parsed.error.issues) {
        console.error(`  - ${issue.path.join('.') || 'field'}: ${issue.message}`);
      }
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const [result] = await query(
      `INSERT INTO admins (name, email, password_hash, role, is_active)
       VALUES (?, ?, ?, 'ADMIN', 1)`,
      [parsed.data.name, parsed.data.email, passwordHash],
    );

    console.log('\n[ADMIN SETUP] Administrator account created successfully.');
    console.log(`  ID:    ${result.insertId}`);
    console.log(`  Name:  ${parsed.data.name}`);
    console.log(`  Email: ${parsed.data.email}`);
    console.log('  Role:  ADMIN');
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      console.error('[ADMIN SETUP] An administrator with that email already exists.');
    } else if (error?.message === 'Setup aborted by user.') {
      console.error('[ADMIN SETUP] Setup aborted.');
    } else {
      console.error(`[ADMIN SETUP] Failed to create administrator (${error?.code || 'SETUP_ERROR'})`);
    }
    process.exitCode = 1;
  } finally {
    if (rl) {
      rl.close();
    }
    await closeDatabasePool().catch(() => {});
  }
};

await createInitialAdmin();
