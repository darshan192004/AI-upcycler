const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const workspaceRoot = path.resolve(__dirname, '../..');

// Native build output churns constantly. Walking it with the fallback watcher
// on Windows crashes Metro when a temp artifact disappears mid-scan, so exclude
// the Rust target tree from the workspace-wide watch.
const rustBuildDir = path
  .resolve(workspaceRoot, 'target')
  .replace(/\\/g, '/')
  .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
    // mergeConfig replaces arrays, so keep Metro's default __tests__ exclusion.
    blockList: [/\/__tests__\/.*/, new RegExp(`${rustBuildDir}(?:/|$)`)],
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
