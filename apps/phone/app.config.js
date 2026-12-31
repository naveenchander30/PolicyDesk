const { existsSync } = require("node:fs");
const { join } = require("node:path");

// Google's file about the Firebase project that brings the notifications. It belongs to whoever builds the app, so it is
// not in the repository, and without it the app works and has no notifications.
const FILE = "./google-services.json";

module.exports = ({ config }) =>
  existsSync(join(__dirname, FILE)) ? { ...config, android: { ...config.android, googleServicesFile: FILE } } : config;
