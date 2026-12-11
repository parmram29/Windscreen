# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository. Include what you found, how to
reproduce it and what it could expose. We acknowledge reports and keep you informed.

## Current scope

Windscreen is early. Today the repository contains the domain rules, the bus data and a web app
that reads that data. It has no accounts, payments, database or HTTP API, so it holds no
personal data. The controls below are what exists now; the list grows with the API.

| Area         | Control                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------- |
| Dependencies | `npm audit` in CI, Dependabot, OSV-Scanner. Versions are pinned and `npm ci` is used.        |
| Code         | CodeQL, strict TypeScript, `eslint-plugin-security`, zero lint warnings.                     |
| Web app      | No third-party scripts. Driver self-check runs in the browser and sends nothing to a server. |
| Secrets      | `.env` files are git-ignored. No keys are committed.                                         |

## Before the API ships

The API must meet OWASP ASVS 5.0 Level 2 and the API Security Top 10 (2023) before it handles
accounts or payments. Threat model, controls and tests are added here in the same pull request.
