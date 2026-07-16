# FundSpring

FundSpring is a MERN crowdfunding platform where supporters buy credits, fund campaigns, creators manage fundraising, and admins approve campaigns, withdrawals, users, and reports.

## Admin Credentials

- Admin email: `admin@fundspring.dev`
- Admin password: `Admin@12345`
- Front-end live site URL: `Add your deployed Vercel URL here`
- Client-side GitHub repository: `Add your client repository URL here`
- Server-side GitHub repository: `Add your server repository URL here`

## Features

- Role-based authentication for Supporter, Creator, and Admin users.
- JWT access tokens are stored in local storage so private routes survive reloads.
- New Supporters receive 50 credits and new Creators receive 20 credits once during registration.
- Responsive public homepage with animated hero slides, top campaigns, testimonials, and extra platform sections.
- Creator dashboard for campaign stats, contribution approvals, campaign CRUD, withdrawals, and payment history.
- Supporter dashboard for campaign discovery, campaign details, contributions, credit purchase, pagination, reports, and payment history.
- Admin dashboard for platform stats, campaign approval, withdrawal processing, user role management, campaign management, and reports.
- Notification system for campaign decisions, contribution activity, withdrawal approval, and contribution status updates.
- MongoDB collections for users, campaigns, contributions, withdrawals, payments, reports, and notifications.
- Environment variable templates for MongoDB, JWT, Stripe, imgBB, and client API settings.
- Dummy payment fallback is included when Stripe credentials are not configured.
- No Lorem ipsum content; all copy is written for the crowdfunding platform.

## Local Setup

1. Copy `server/.env.example` to `server/.env` and add your MongoDB URI plus JWT secret.
2. Copy `client/.env.example` to `client/.env` and set the API URL.
3. Run `npm run install:all`.
4. Run `npm run dev`.
5. Open the Vite URL shown in the terminal.

## Notes for Submission

The assessment asks for separate notable Git commits for client and server. This workspace contains both apps in one folder for convenience. Before submission, push the `client` and `server` folders to your chosen repositories and make the required commit history there.
