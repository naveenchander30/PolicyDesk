# The model that recognises columns

A very small neural network says what a column of a spreadsheet is, from its heading and the values below it. It is used for headings that are not on the list in `src/import-fields.ts`.

- It learned from invented sheets only (`examples.ts`). No real client was ever in them.
- What it learned is in `src/column-weights.ts`, one byte per number. It runs in PolicyDesk itself, without a library or a service.

**It does not know a heading that you use?** Add it to `HEADINGS` in `examples.ts`, or to `others` when it must not be taken for something, and train it again:

```sh
npm run train -w @policydesk/shared
npm run score -w @policydesk/shared -- model/test-sheets.json
```

The first command takes a few minutes. The second shows how many columns of the test sheets are right. They were written by somebody who had not seen the training sheets, so do not copy their headings into `examples.ts`.
