module.exports = {
  preset: '@react-native/jest-preset',
  // src/**/*.test.ts(x) files are Vitest suites (run by the root `pnpm test`);
  // Jest here only owns the RN render test under __tests__/.
  testMatch: ['<rootDir>/__tests__/**/*.test.{js,ts,tsx}'],
  // pnpm nests packages under .pnpm/<pkg>/node_modules/. The preset's pattern
  // only allow-lists a top-level node_modules/@react-native path, so its own
  // ESM setup.js is skipped by babel-jest and Jest cannot parse the import.
  // (Matches apps/mobile/jest.config.js.)
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?((jest-)?react-native|@react-native(-community)?)/)',
  ],
};
