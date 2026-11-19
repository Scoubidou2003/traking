import { readFileSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';

/** templates.generated.ts must match templates/*.hbs (run `npm run email:templates`). */
it('embeds the current email templates', () => {
  const script = join(__dirname, '../../../../../scripts/build-email-templates.mjs');
  const expected = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { generate } from ${JSON.stringify(script)}; process.stdout.write(generate());`,
    ],
    { encoding: 'utf8' }
  );
  expect(readFileSync(join(__dirname, '../templates.generated.ts'), 'utf8')).toBe(expected);
});
