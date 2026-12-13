/* global jest */
// Inert default mock for the native document picker (its ESM entry cannot be
// parsed by Jest and there is no native module in the test environment).
// Suites that exercise picking register their own jest.mock factory, which
// takes precedence over this default.
jest.mock('@react-native-documents/picker', () => ({
  pick: async () => [],
  types: { allFiles: '*/*' },
  errorCodes: {
    OPERATION_CANCELED: 'OPERATION_CANCELED',
    IN_PROGRESS: 'IN_PROGRESS',
    UNABLE_TO_OPEN_FILE_TYPE: 'UNABLE_TO_OPEN_FILE_TYPE',
  },
  isErrorWithCode: () => false,
}));
