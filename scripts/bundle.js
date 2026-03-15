// Simple bundler: concatenates compiled JS into a single file for browser use
// This avoids needing webpack/rollup for the initial development phase

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const DIST = './dist';
const OUT = './public/dist';

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

// Collect all .js files from dist
function collectFiles(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectFiles(full, files);
    } else if (entry.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

const files = collectFiles(DIST);

// Simple module flattener — wraps each file in a module scope
let output = '// Football Engine — Bundled output\n';
output += '(function() {\n';
output += '"use strict";\n\n';

// Module registry
output += 'const __modules = {};\n';
output += 'const __exports = {};\n\n';

for (const file of files) {
  const relPath = relative(DIST, file).replace(/\\/g, '/');
  const moduleId = './' + relPath;
  const content = readFileSync(file, 'utf-8');

  // Strip import/export for simple bundling — replace with registry calls
  let transformed = content
    // Remove import statements (we'll use globals)
    .replace(/^import\s+.*?from\s+['"].*?['"];?\s*$/gm, '')
    .replace(/^export\s+(default\s+)?/gm, '');

  output += `// --- ${relPath} ---\n`;
  output += transformed + '\n\n';
}

// Boot
output += '\n// Boot application\n';
output += 'window.addEventListener("DOMContentLoaded", () => {\n';
output += '  const app = new Application();\n';
output += '  app.init();\n';
output += '});\n';
output += '})();\n';

writeFileSync(join(OUT, 'main.js'), output);
console.log(`Bundled ${files.length} files -> ${join(OUT, 'main.js')}`);
