# Proforma

Pay your supplier privately. Your bank still gets the proof it asks for.

Importers who pay suppliers in dollar coins do it in public: anyone can look up who they pay and how much.
Proforma pays from one private balance to another on [NEAR Intents](https://near-intents.org), then makes a
different copy of the payment for each person: yours, your supplier's and your bank's.

## Try it

    npm install
    npm run build
    npm start

Open http://localhost:4180 and choose practice money. No wallet or key is needed. `npm test` runs the tests.

## How a payment works

1. **Supplier link.** The supplier signs their own name and wallet, so the address can't be swapped on the way.
2. **Top up.** USDT or USDC moves from a BNB Chain wallet into a private balance. This step is public.
3. **Pay.** Private balance to private balance (`CONFIDENTIAL_INTENTS`). The app checks the message is exactly the payment on screen before the wallet is asked to sign it.
4. **Copies.** The payer picks which lines the bank sees. The rest are blacked out, and the copy still checks out.
5. **Cash out.** The app warns when the amount or timing would make the payment easy to guess.

## How the copies work

Each line is hashed with its own salt, and the server signs the list of hashes. A copy holds the salts and values
of the shown lines only, so hidden lines can't be read and shown lines can't be changed. The server confirms the
amount, date and wallets against the payment. Goods, invoice and Form M reach it only as hashes.
Copies travel after the `#` in a link, which browsers don't send to the server. There is no database.

## What this does not hide

Top-ups and cash-outs are public, and matching amounts and times can still give a payment away. NEAR Intents and
this server handle both wallets and the amount. The receipt proves the payment, not that the goods, invoice or
Form M are genuine. Payers must still follow their bank's import rules.

## Settings (`.env`)

| Name | Use |
| --- | --- |
| `NEAR_INTENTS_KEY` | Turns on real payments. Server only. |
| `MAX_REAL` | Largest real payment, in dollars. Default 5. |
| `RECEIPT_KEY` | A long random value that signs receipts. Made on first run. |
| `PORT` | Default 4180. |

## Layout

`shared/` messages, checks and receipts used by both sides · `server/` API, NEAR and practice engines · `src/` the app · `test/` tests
