module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // pnpm nests packages under .pnpm/<pkg>/node_modules/. The preset's pattern
  // only allow-lists a top-level node_modules/@react-native path, so its own
  // ESM setup.js is skipped by babel-jest and Jest cannot parse the import.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?((jest-)?react-native|@react-native(-community)?)/)',
  ],
};
