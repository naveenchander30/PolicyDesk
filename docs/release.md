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

## Each time

1. Push a tag with the new version, such as `v1.2.3`, or open Actions > Android app > Run workflow and enter it.

   ```bash
   git tag v1.2.3
   git push origin v1.2.3
   ```

   If the tag is there already, choose it under "Use workflow from". For a new version, leave that at `main`.

2. When the workflow is finished, there is a draft under Releases, with `PolicyDesk.apk`, its checksum in `PolicyDesk.apk.sha256` and the licences of what it contains in `THIRD-PARTY-NOTICES.txt`.
3. Install the file on a phone and sign in once.
4. Publish the draft. Only then can others see it.

The version is taken from the tag. Android compares a number, so `1.2.3` becomes `1002003`, and a later version always has a higher one. Each part can have at most three digits.

## What is in the file

One file runs on every phone with Android 7 or newer: it holds the code for 64 and 32 bit ARM processors. Emulators on a computer need their own build. The app asks for one permission, the internet. The licences are in the file too, in its folder `assets`.
