// These options are tuned to match the code as it is actually written in this
// repo (double quotes, CRLF line endings on Windows, spaced object literals).
// Getting this wrong made `npm run lint` report hundreds of cosmetic errors,
// which hid the real ones.
module.exports = {
  arrowParens: 'always',
  bracketSameLine: true,
  bracketSpacing: true,
  printWidth: 100,
  endOfLine: 'auto',
  singleQuote: false,
  trailingComma: 'all',
};
