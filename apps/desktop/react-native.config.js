/**
 * React Native Windows project configuration.
 * Registers the `windows` platform (solution/project) with the CLI so
 * `react-native run-windows` / `bundle --platform windows` are available.
 * The platform commands themselves come from the `react-native-windows`
 * package's own react-native.config.js (via @react-native-windows/cli).
 */
module.exports = {
  project: {
    windows: {
      sourceDir: 'windows',
      solutionFile: 'windows/AiUpcyclerDesktop.sln',
      project: {
        projectFile: 'windows/AiUpcyclerDesktop/AiUpcyclerDesktop.vcxproj',
      },
    },
  },
};
