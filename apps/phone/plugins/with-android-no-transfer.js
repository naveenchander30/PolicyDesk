const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const NAME = "data_extraction_rules";
const KINDS = ["root", "file", "database", "sharedpref", "external", "device_root", "device_file", "device_database", "device_sharedpref"];
const nothing = KINDS.map((kind) => `    <exclude domain="${kind}" path="." />`).join("\n");
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${nothing}
  </cloud-backup>
  <device-transfer>
${nothing}
  </device-transfer>
</data-extraction-rules>
`;

/**
 * Keeps the sign-in on this phone. "allowBackup": false alone switches off the backup, but some makers still copy the
 * app's data when somebody moves to a new phone.
 */
module.exports = (config) =>
  withDangerousMod(
    withAndroidManifest(config, (android) => {
      android.modResults.manifest.application[0].$["android:dataExtractionRules"] = `@xml/${NAME}`;
      return android;
    }),
    [
      "android",
      (android) => {
        const folder = join(android.modRequest.platformProjectRoot, "app/src/main/res/xml");
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, `${NAME}.xml`), RULES);
        return android;
      }
    ]
  );
