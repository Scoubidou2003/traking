import { readdirSync, statSync } from 'fs';
import { join } from 'path';
import documentation from '../documentation.json';
import { UNDOCUMENTED_ROUTES } from '../document';
import { registeredRoutes } from '../registry';

/** /docs documents exactly the API the app serves: every route handler, nothing else. */
function routeFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) routeFiles(full, out);
    else if (name === 'route.ts') out.push(full);
  }
  return out;
}

it('documents every route handler and only them', () => {
  for (const file of routeFiles(join(__dirname, '../../../app/api/v1'))) require(file);
  const served = registeredRoutes()
    .map(r => `${r.method} ${r.path.replace(/:(\w+)/g, '{$1}')}`)
    .filter(k => !UNDOCUMENTED_ROUTES.includes(k))
    .sort();
  const documented = Object.keys(documentation.operations).sort();
  expect(served).toEqual(documented);
});
