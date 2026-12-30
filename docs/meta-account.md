# Get a WhatsApp Business number from Meta

With a number of its own, PolicyDesk shows each client's chat and sends payment reminders to many clients at once. Without one, "Message on WhatsApp" opens your own WhatsApp, and you need nothing on this page.

You need:

- a **Facebook account**, which signs you in at Meta. Clients never see it.
- a **phone number that is not used in any WhatsApp app** and can receive a text message or a call. Once it is connected here, it stops working in the normal WhatsApp apps.
- PolicyDesk [online](online.md), at an address that starts with `https://`. Steps 1 to 4 also work before that.

It costs nothing to set up. Meta charges for each reminder: [its prices](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).

The buttons are named as they were in December 2026. Meta moves them now and then.

## 1. Make the app

1. Open [Meta's app dashboard](https://developers.facebook.com/apps) and sign in with Facebook. The first time, Meta asks you to register as a developer: confirm your phone number and email.
2. Press **Create App**. Name it, for example "PolicyDesk", and enter an email that you read.
3. As the use case choose **Connect with customers through WhatsApp**.
4. As the business choose your business portfolio, or create one with the name of your business. You do not have to verify the business to begin.
5. Finish. You are now in the dashboard of your app.

## 2. Add your number

1. Open **Use cases**, then **Customize** beside "Connect with customers through WhatsApp", then **Step 2. Production setup**.
2. Under "Register your WhatsApp phone number" press **Add phone number**. Use your own number, not the test number that Meta offers in step 1.
3. Enter the name that clients should see, and the category "Finance and Banking". The name has to belong to your business, because Meta checks it.
4. If you are asked for a currency, choose the one you pay in, such as INR. **It cannot be changed later.**
5. Enter the code that you receive on the number.
6. Wait until the dashboard says **Registered** beside the number.
7. Note the **phone number ID** and the **WhatsApp Business account ID**. PolicyDesk asks for both.

To add a picture, open [WhatsApp Manager](https://business.facebook.com/wa/manage/phone-numbers/), then **Account tools > Phone numbers**, your number, **Profile**. Use a square picture of at least 640 by 640 pixels.

## 3. Get the access token

The token that the dashboard shows for a first try ends after one day. Make one that stays:

1. Open [Business settings > System users](https://business.facebook.com/settings/system-users) and add a system user with the role Admin.
2. Press **Assign assets**. Give it full control of your app and of your WhatsApp account.
3. Press **Generate token**, choose your app, and choose that the token never expires.
4. Tick `whatsapp_business_messaging` and `whatsapp_business_management`, and generate it.
5. Copy the token at once, because Meta shows it only this time. Whoever has it can write in your name, so send it to nobody.

## 4. Get the app secret

In the app dashboard open **App settings > Basic**, press **Show** beside "App secret" and copy it.

## 5. Connect it with PolicyDesk

1. In PolicyDesk open **Settings** and find the part about WhatsApp. Enter the phone number ID, the account ID, the token and the app secret.
2. Leave the PIN empty if the dashboard says "Registered". If it says "Not registered", choose 6 digits and write them down.
3. Press **Connect**. PolicyDesk checks everything with Meta before it saves, and then shows a callback URL and a verify token.
4. In Meta's **Step 2. Production setup**, under **Configure Webhooks**, enter both and press **Verify and save**.
5. Subscribe to the field **messages**.

## 6. Publish the app

Until the app is published, no message of a client arrives.

1. Open **App settings > Basic**. As the privacy policy URL enter `https://<your address>/privacy`, and for data deletion instructions `https://<your address>/privacy#your-data`. Save.
2. Publish the app, so that its mode is **Live**.

## 7. Add a payment method

In [WhatsApp Manager](https://business.facebook.com/wa/manage/home/) or Meta Business Suite, add a card to your WhatsApp account. Without one, Meta does not send the reminders.

## 8. Create the reminder

In [WhatsApp Manager > Message templates](https://business.facebook.com/wa/manage/message-templates/) create one:

| Field | Value |
|---|---|
| Name | `payment_reminder_detail` |
| Category | Utility |
| Language | English |
| Body | the text that PolicyDesk shows under Settings, "How to connect, step by step" |

Do not add an offer, or Meta counts it as advertising. Meta has to approve the text before you can send it.

## 9. Try it

Send a message to your number from another phone. It appears in PolicyDesk under **Messages** within seconds. Then answer it.

Reminders go only to clients who agreed to messages. [WhatsApp messages](whatsapp.md) explains that, and what is stored.
