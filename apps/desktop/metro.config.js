const fs = require('fs');
const path = require('node:path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

// On Windows, require.resolve through yarn workspace junctions can return paths
// with a different drive letter case than process.cwd(). Metro's internal file
// system lookup is case-sensitive, so we normalize to match cwd.
function normalizePathDrive(p) {
  if (process.platform === 'win32' && p.length >= 2 && p[1] === ':') {
    return process.cwd()[0] + p.slice(1);
  }
  return p;
}

const rnwPath = normalizePathDrive(
  fs.realpathSync(path.resolve(require.resolve('react-native-windows/package.json'), '..')),
);

const workspaceRoot = path.resolve(__dirname, '../..');

// Native build output churns constantly. Walking it with the fallback watcher
// on Windows crashes Metro when a temp artifact disappears mid-scan, so exclude
// the Rust target tree from the workspace-wide watch (same as apps/mobile).
const rustBuildDir = path
  .resolve(workspaceRoot, 'target')
  .replace(/\\/g, '/')
  .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const resolveFromHere = (name) => require.resolve(name, { paths: [__dirname] });
const pinned = (name) =>
  path.dirname(require.resolve(`${name}/package.json`, { paths: [__dirname] }));

// pnpm links packages through junctions under node_modules/.pnpm. Metro must
// watch the workspace root so it can follow those links, @babel/runtime is a
// transitive Babel helper with no hoisted copy, and packages/ui declares its
// own react/react-native deps — without pinning, Metro resolves a second RN
// copy for ui files and Fabric fails with "View config getter callback for
// component RCTText must be a function (received undefined)". Force the app
// entry for framework singletons from every origin (matches apps/mobile).
const SINGLETONS = {
  react: resolveFromHere('react'),
  // react-native-windows ships a full RN entry replacement
  // (index.windows.js) with Windows overrides for RN internals such as
  // setUpReactDevTools. Resolving bare 'react-native' to the upstream RN
  // entry instead breaks windows bundling (e.g. the missing
  // ReactDevToolsSettingsManager.windows.js), so map it to the RNW entry.
  // Subpath imports (react-native/Libraries/...) still fall through to the
  // upstream RN package via extraNodeModules below.
  'react-native': resolveFromHere('react-native-windows'),
  'react-native-windows': resolveFromHere('react-native-windows'),
  'react-native-safe-area-context': resolveFromHere('react-native-safe-area-context'),
};

/**
 * Metro configuration
 * https://facebook.github.io/metro/docs/configuration
 *
 * @type {import('metro-config').MetroConfig}
 */
const config = {
  watchFolders: [workspaceRoot],
  resolver: {
    blockList: [
      // This stops "npx @react-native-community/cli run-windows" from causing the metro server to crash if its already running
      new RegExp(`${path.resolve(__dirname, 'windows').replace(/[/\\]/g, '/')}.*`),
      // This prevents "npx @react-native-community/cli run-windows" from hitting: EBUSY: resource busy or locked, open msbuild.ProjectImports.zip or other files produced by msbuild
      new RegExp(`${rnwPath}/build/.*`),
      new RegExp(`${rnwPath}/target/.*`),
      /.*\.ProjectImports\.zip/,
      // mergeConfig replaces arrays, so keep Metro's default __tests__ exclusion.
      /\/__tests__\/.*/,
      new RegExp(`${rustBuildDir}(?:/|$)`),
    ],
    nodeModulesPaths: [
      path.resolve(__dirname, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
    extraNodeModules: {
      '@babel/runtime': path.dirname(resolveFromHere('@babel/runtime/package.json')),
      react: pinned('react'),
      'react-native': pinned('react-native'),
      'react-native-windows': pinned('react-native-windows'),
      'react-native-safe-area-context': pinned('react-native-safe-area-context'),
    },
    resolveRequest: (context, moduleName, platform) => {
      const entry = SINGLETONS[moduleName];
      if (entry) {
        return { type: 'sourceFile', filePath: entry };
      }
      // RNW files import sibling RN internals via 'react-native/Libraries/...'
      // specifiers. Redirect those subpaths to the RNW override tree when the
      // override exists (e.g. Libraries/Core/setUpReactDevTools.js, whose RN
      // counterpart requires a ReactDevToolsSettingsManager that has no
      // .windows.js variant); otherwise fall through to upstream react-native.
      if (moduleName.startsWith('react-native/')) {
        const sub = moduleName.slice('react-native/'.length);
        const exts = ['.windows.js', '.native.js', '.js', '.windows.jsx', '.native.jsx', '.jsx'];
        for (const ext of exts) {
          const candidate = path.join(rnwPath, sub + ext);
          if (fs.existsSync(candidate)) {
            return { type: 'sourceFile', filePath: candidate };
          }
        }
        for (const ext of exts) {
          const candidate = path.join(rnwPath, sub, 'index' + ext);
          if (fs.existsSync(candidate)) {
            return { type: 'sourceFile', filePath: candidate };
          }
        }
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }),
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
