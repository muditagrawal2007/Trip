# TRIP — Group Payment Tracker

A simple, clean web app for tracking who paid what on a group trip. Members log in with their **mobile number + password**, submit payments they made, and the leader verifies each one.

## What it does

- **Sign up with mobile + password** — anyone can create an account.
- **Create a trip** — you become the leader. Add members by their mobile number; if they don't have an account yet, one is auto-created with their mobile as the default password.
- **Members submit their own payments** — each payment has an amount, place, and comment.
- **Leader verifies each payment** — with optional verification note (or reject with reason).
- **Per-person share** is calculated automatically (total ÷ members).
- **Member dashboard** shows paid vs. due vs. owes for everyone.

## How auth works

- Mobile number is the unique identifier (10 digits).
- New signups require a password (min 4 chars).
- When the leader adds a member to a trip:
  - If the mobile already exists → that user is added to the trip.
  - If not → a new account is created with the mobile as the default password (they can change it later).
- Sessions are stored server-side; the client uses a Bearer token in `Authorization: Bearer <token>`.

## Stack

- **Backend**: Node.js + Express + SQLite (better-sqlite3) + bcryptjs
- **Frontend**: React + Vite
- **Storage**: SQLite file at `server/trip.db`

## Run it

### 1. Start the backend

```bash
cd server
npm install
node index.js
```

Runs on http://localhost:3002.

### 2. Start the frontend

```bash
cd client
npm install
npm run dev
```

Runs on http://localhost:5174 (proxies `/api` and `/auth` to the backend).

### 3. Open the app

Visit http://localhost:5174. Sign up to create your account.

## How to use

1. **Sign up** with your mobile number and password.
2. **Create a trip** — you become the leader. Add member names + mobiles.
3. Each member **signs in** with their mobile (and the default password = their mobile, if auto-created).
4. Members click **+ Add My Payment** to log payments they made on behalf of the trip.
5. The leader sees **Verify** and **Reject** buttons on pending payments.
6. The leader can add a **verification comment** when verifying or rejecting.

## Payment status

- **Pending** — submitted by a member, awaiting leader verification.
- **Verified** — leader confirmed the payment. Counts toward the due amount.
- **Rejected** — leader rejected the payment. Does not count toward due amount.

## Authorization

- Only the **leader** can verify / reject payments.
- Only the **leader** can add members or delete the trip.
- A member can submit / delete only their own payments.
- Anyone can sign up and create their own trip (which makes them its leader).

## Files

```
TRIP/
├── server/
│   ├── index.js       # Express + SQLite API + auth
│   ├── package.json
│   └── trip.db        # Auto-created on first run
└── client/
    ├── src/
    │   ├── App.jsx    # Main UI (auth + trip flows)
    │   ├── api.js     # API client w/ token
    │   ├── main.jsx
    │   └── styles.css
    ├── index.html
    ├── vite.config.js
    └── package.json
```

## Seed test accounts (after running the test script)

The end-to-end test creates these accounts:

| Mobile       | Password    | Role             |
| ------------ | ----------- | ---------------- |
| 9876543210   | leader123   | Leader of "Goa Weekend" |
| 9123456780   | 9123456780  | Member (Aman)    |
| 9123456781   | 9123456781  | Member (Priya)   |
