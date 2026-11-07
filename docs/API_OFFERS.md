# Phase 8 (part 2) – Offers and reliable email

## Offers
A company makes an offer to a candidate who has reached **Selected**. It stays a private draft until the recruiter publishes it. The student then accepts or declines. Every change is audited and notifies the people concerned (email plus in-app notification).

```
DRAFT --publish--> PUBLISHED --student--> ACCEPTED | DECLINED
  |                    |  \--deadline passes--> EXPIRED
  \--withdraw--> WITHDRAWN <--withdraw--/        (WITHDRAWN and EXPIRED can be edited and re-issued)
```

### Recruiter (own company only; another company's id is `404`)
| Method & path | Purpose |
|---|---|
| `POST /api/recruiters/offers` `{applicationId, packageLpa, designation, joiningDate?, location?, terms?, validUntil?, publish}` | Create. The application must be `SELECTED` (`409` otherwise) and have no offer yet (`409`). `publish=true` also publishes |
| `GET /api/recruiters/offers?status&page&size` | Own company's offers, each with `allowedActions` (`PUBLISH`, `EDIT`, `WITHDRAW`) |
| `PUT /api/recruiters/offers/{id}` | Edit a draft, or a withdrawn/expired offer (which becomes a draft again). Published or answered offers cannot be edited (`409`) |
| `POST /api/recruiters/offers/{id}/publish` | Draft → published. The student is notified once |
| `POST /api/recruiters/offers/{id}/withdraw` | Draft or published → withdrawn. A published offer's student is notified. An accepted offer cannot be withdrawn |
| `GET /api/recruiters/offers/{id}/summary` | PDF summary |

Validation: package 0.01 to 500 LPA, position required, no `<` or `>` in text fields, terms up to 4000 characters, joining date not in the past, `validUntil` in the future. Field errors come back in `fieldErrors[]`.

### Student
| Method & path | Purpose |
|---|---|
| `GET /api/students/offers` | Own offers. **Drafts are never shown.** The student's copy has no `studentEmail` |
| `POST /api/students/offers/{id}/respond` `{accept}` | Accept or decline a published offer. Final. `409` if it is no longer open or has passed its deadline |
| `GET /api/students/offers/{id}/summary` | PDF summary of a non-draft offer |

Accepting moves the application to **Offer accepted**, marks the student **placed** and tells the company. Declining moves it to **Offer declined**.

Once an offer exists, the older direct "accept/decline" on the application is closed (`409`), and `allowedActions` on the application no longer lists it, so there is only one way to answer. `hasOffer` on an application tells the student whether there is an offer to look at (a private draft stays hidden).

### Placement office (read only)
`GET /api/admin/offers?status&q&page&size`. Drafts are included. There are no actions.

### Expiry
A job runs every 15 minutes (`OfferExpiryJob`). A published offer whose `validUntil` has passed becomes `EXPIRED`, and the student and company are told once. Until the job runs, the server already refuses an answer after the deadline and stops offering the buttons.

### The PDF summary
A plain one-or-more-page PDF of the offer details. It states that it was generated from the company's details and that the company's own offer letter is the binding document.

## Reliable email
Every email is written to `email_logs` and sent after the request completes. If sending fails it is **retried automatically**.

| Attempt that failed | Wait before the next try |
|---|---|
| 1 | 5 minutes |
| 2 | 15 minutes |
| 3 | 1 hour |
| 4 | 4 hours |
| 5 | gives up: status `DEAD` |

`EmailRetryJob` runs every 5 minutes and also picks up emails that were queued but never sent (for example the server stopped in between).

**What is stored.** The text of an email is kept only while it is not yet delivered, so it can be retried, and is erased the moment it is delivered. Emails that carry a one-time link (account verification, password reset) are **never stored**. They cannot be retried, so they go straight to `DEAD` on a failure and the person asks for a new link.

**HTML layout.** Emails are sent as plain text plus an HTML version in the CampusHire layout, with an "Open CampusHire" button to the right page. The text is escaped before anything is turned into a link, so a message can never inject markup.

### Placement office
| Method & path | Purpose |
|---|---|
| `GET /api/admin/emails?status&q&page&size` | Delivery log: recipient, subject, template, status, tries, last error, next try, `canRetry`. **The email text is never returned** |
| `GET /api/admin/emails/summary` | Count per status (all four always present) |
| `POST /api/admin/emails/{id}/retry` | Send again now. Only while the text is still stored. A repeat failure is reported as the new state, not as an error. Audited as `EMAIL_RETRIED` |

Settings: `MAIL_DEV_CONSOLE=true` prints emails to the server log instead of sending (local development). `APP_TIMEZONE` (default `Asia/Kolkata`) is the zone used for times written inside messages.
