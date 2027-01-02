# Release the Android app

GitHub builds the app, signs it with your key and puts `PolicyDesk.apk` on a draft release. You need no Expo account and no Android Studio. It needs a key that only you have, so make that first.

## Once: make the key

Android accepts an update only when it is signed with the same key as the app on the phone. **If you lose the key or its password, no phone can be updated any more:** everybody has to remove the app and install it again. If somebody else gets it, they can make an app that Android takes for an update of yours. So keep two copies in safe places, and never put the key in this repository.

1. On a computer with Java, run this in a folder outside the repository. It asks for a password and a name:

   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore policydesk.jks -alias policydesk -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Turn the file into one line of text:

   ```bash
   base64 -w 0 policydesk.jks          # Linux
   base64 -i policydesk.jks            # macOS
   ```

3. On GitHub, open Settings > Secrets and variables > Actions of the repository, and add three repository secrets:

   | Name | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | the line of text |
   | `ANDROID_KEYSTORE_PASSWORD` | the password |
   | `ANDROID_KEY_ALIAS` | `policydesk` |

4. Save `policydesk.jks` and the password where you keep important things, and delete the line of text.

Without the secrets the workflow stops at its first step and says so. It never publishes an app that is signed with Android's public debug key.

## Notifications

Optional. Without this the app works and has no notifications. Android takes them only through Google's Firebase, which is free.

1. At https://console.firebase.google.com make a project, without Analytics. Add an Android app with the package name `com.policydesk.app`, and download `google-services.json`.
2. In the project's settings, open "Service accounts" and press "Generate new private key". Whoever has this second file can send notifications to your phones, so it belongs only on your server.
3. Turn both files into lines of text, as you did with the key above:

   | From | Where the line goes |
   |---|---|
   | `google-services.json` | the repository secret `ANDROID_GOOGLE_SERVICES_BASE64` |
   | the private key | the setting `POLICYDESK_FIREBASE_KEY` of your server, not of the build |

The app and the server have to belong to the same Firebase project. So an app that somebody else has built gets no notifications from your server.

To build on your own computer, put `google-services.json` into `apps/phone/`. Git ignores it.

## Each time

1. Push a tag with the new version, such as `v1.2.3`, or open Actions > Android app > Run workflow and enter it.

   ```bash
   git tag v1.2.3
   git push origin v1.2.3
   ```

   If the tag is there already, choose it under "Use workflow from". For a new version, leave that at `main`.

2. When the workflow is finished, there is a draft under Releases, with `PolicyDesk.apk`, its checksum in `PolicyDesk.apk.sha256` and the licences of what it contains in `THIRD-PARTY-NOTICES.txt`.
3. Install the file on a phone and sign in once.
4. Publish the draft. Only then can others see it. Within about 15 minutes the website offers it to every phone that has an older version.

The version is taken from the tag. Android compares a number, so `1.2.3` becomes `1002003`, and a later version always has a higher one. Each part can have at most three digits.

**Another edition.** A branch that builds an app of its own gives it an ending, such as `v1.2.3-client`, and names the same ending in `EDITION` in `apps/web/src/lib/app-release.server.ts`. A website offers only the apps of its own edition. GitHub marks such a release as a pre-release, so the link to the newest release still leads to the usual app. Both have the same package name and key, so a phone has one of them.

## What is in the file

One file runs on every phone with Android 7 or newer: it holds the code for 64 and 32 bit ARM processors. Emulators on a computer need their own build. The app uses the internet, may ask Android to install its own updates, and asks whether it may show notifications if it was built with Firebase. The licences are in the file too, in its folder `assets`.
