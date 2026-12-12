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

// Pin framework singletons to this app's copies. packages/ui declares its own
// react/react-native deps, so without this Metro can resolve a second RN copy
// for ui files and Fabric then fails with "View config getter callback for
// component RCTText must be a function (received undefined)".
const pinned = (name) =>
  path.dirname(require.resolve(`${name}/package.json`, { paths: [__dirname] }));

const pinnedEntry = (name) => require.resolve(name, { paths: [__dirname] });

// extraNodeModules alone is not enough: Metro's hierarchical lookup finds the
// packages/ui copy first for ui files. Force the app entry for these names
// from every origin so there is exactly one RN/React instance in the bundle.
const SINGLETONS = {
  react: pinnedEntry('react'),
  'react-native': pinnedEntry('react-native'),
  'react-native-safe-area-context': pinnedEntry('react-native-safe-area-context'),
};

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
      react: pinned('react'),
      'react-native': pinned('react-native'),
      'react-native-safe-area-context': pinned('react-native-safe-area-context'),
    },
    resolveRequest: (context, moduleName, platform) => {
      const entry = SINGLETONS[moduleName];
      if (entry) {
        return { type: 'sourceFile', filePath: entry };
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
