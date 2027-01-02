# What each app can do

| | Web app | Android app |
|---|---|---|
| **Today** | What is late and what is due in the next 30 days, with "Mark paid" beside each payment. Late payments are sorted by how many days are usually left to pay them | The same. The late payments are sorted by date |
| **Clients** | Add, edit and delete. Your own customer ID for each, if you use them. Search by name, ID, phone, policy or vehicle number. Families with one contact | Add and edit. Search by name, customer ID, email, phone or policy number. Shows the family. Calls, or opens WhatsApp |
| **Policies** | Add, edit and renew, with insurer and vehicle number. PDF files are kept with the policy | Add, edit and renew |
| **Payments** | Entered by hand, or created from the premium and how often it is paid. Paid in full or in parts. Search by client, customer ID, insurer or type. Correct, delete and bring back, with a history of every change | The same |
| **Import and export** | Reads your own Excel or CSV file and shows every problem before anything is saved. A very small model inside PolicyDesk works out unknown columns, and shows them to you to check. No file goes to an AI company. What you said about its columns is remembered for the next file with the same headings. An import can be taken back. Everything can be exported | No |
| **Due lists** | This or next week or month, by day or by person, to print or to send to yourself | No |
| **Commission** | What each insurer should pay by your rates, next to what came in | Only a warning in the policy form, when a change there alters what to expect |
| **WhatsApp, without setup** | Opens your own WhatsApp with a ready text | Opens the chat. For a policy that ends soon, with a ready text |
| **WhatsApp Business number** | A chat with each client, and reminders to many clients after you have seen who gets what | The chats, with approved messages too. Reminders to many clients are sent from the web app |
| **Updates** | With the next version of the website | Today shows when a newer version is out. One press downloads it, and Android asks before it installs it |
| **Notifications** | For new messages, and each morning for payments that are due or late. Turned on in Settings, for each browser | The same. They come on when you sign in and allow them, if the app was [built with Firebase](release.md#notifications) |
| **Insurance types** | Add and rename | No |
| **Signing in** | With a password, with Google, or with Google only, as you choose in the setup. You connect your Google accounts in Settings | The same ways |
| **Password** | "Forgot your password?" sends a link. Can be changed in Settings | "Forgot your password?" sends the same link, which opens the web app |

A policy's drawing has one band for each full year paid, or a dot in the middle before the first one, and an outer ring that closes when the current payment is paid.

The time that is left to pay late is worked out from the [usual rules](grace-periods.md) and can be set for each policy. PolicyDesk never says that somebody is insured.
