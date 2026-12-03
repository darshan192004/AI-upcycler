const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const workspaceRoot = path.resolve(__dirname, '../..');

// pnpm links packages through junctions under node_modules/.pnpm. Metro must
// watch the workspace root so it can follow those links, and @babel/runtime is
// a transitive Babel helper with no hoisted root copy, so map it explicitly.
const babelRuntime = path.dirname(
  require.resolve('@babel/runtime/package.json', { paths: [__dirname] }),
);

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [workspaceRoot],
  resolver: {
    nodeModulesPaths: [
      path.resolve(__dirname, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
    extraNodeModules: {
      '@babel/runtime': babelRuntime,
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
