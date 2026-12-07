'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const tsJest = require('ts-jest').default;

const tsJestTransformer = tsJest.createTransformer();
const TRANSFORMER_HASH = crypto
  .createHash('sha1')
  .update(fs.readFileSync(__filename))
  .digest('hex');

/**
 * NestJS 12 ships ESM packages (`"type": "module"`) that use `import.meta.url`
 * and top-level `const require = createRequire(import.meta.url)`.
 * Rewrite both patterns before `ts-jest` compiles to CommonJS, and include
 * `TRANSFORMER_HASH` in `getCacheKey` so Jest cache stays in sync.
 */
module.exports = {
  process(sourceText, sourcePath, options) {
    let normalized = sourceText;
    if (normalized.includes('import.meta.url')) {
      normalized = normalized.replace(
        /import\.meta\.url/g,
        "require('node:url').pathToFileURL(__filename).href",
      );
    }
    if (/\b(?:const|let)\s+require\s*=/.test(normalized)) {
      normalized = normalized.replace(/\b(?:const|let)\s+require\s*=/g, 'var require =');
    }
    return tsJestTransformer.process(normalized, sourcePath, options);
  },
  getCacheKey(sourceText, sourcePath, options) {
    return `${tsJestTransformer.getCacheKey(sourceText, sourcePath, options)}-${TRANSFORMER_HASH}`;
  },
};
