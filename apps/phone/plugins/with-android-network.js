const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Lets the app talk to a server in the agent's own network, which has no https. Android can name single addresses as an
 * exception but not "every private one", so the app itself decides: `readAddress` in packages/shared/src/connect.ts
 * refuses any other address without https, whether it was typed or came from a link.
 */
module.exports = (config) =>
  withAndroidManifest(config, (android) => {
    android.modResults.manifest.application[0].$["android:usesCleartextTraffic"] = "true";
    return android;
  });
