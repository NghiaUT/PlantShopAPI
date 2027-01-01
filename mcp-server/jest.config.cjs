/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  testPathIgnorePatterns: ['\\.int-spec\\.ts$'],
  collectCoverageFrom: [
    '**/*.ts',
    '!**/*.spec.ts',
    '!**/*.int-spec.ts',
    '!index.ts',
    '!generated/**',
  ],
  coverageDirectory: '../coverage',
  coverageThreshold: {
    global: {
      lines: 70,
      statements: 70,
    },
  },
};
