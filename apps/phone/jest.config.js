// Every test runs twice, once as the Android app and once as the iOS app.
module.exports = {
  projects: ["android", "ios"].map((platform) => ({
    preset: `jest-expo/${platform}`,
    // The code in packages/shared needs the helpers of this app's Babel too.
    modulePaths: ["<rootDir>/node_modules"],
    setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"]
  }))
};
