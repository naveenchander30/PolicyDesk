// Every test runs twice, once as the Android app and once as the iOS app.
module.exports = {
  projects: ["android", "ios"].map((platform) => ({
    preset: `jest-expo/${platform}`,
    setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"]
  }))
};
