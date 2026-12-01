# Company setup and branding

How a company sets up its details and letterhead, how sharing with clients works day to day, and where each rule lives in the code.

## First-time setup

1. Sign in as an admin. Until setup is finished, the dashboard sends admins to `/setup`.
2. **Company, tax and bank:** fill in the details and select **Save and continue**.
3. **Branding and letterhead:** upload a logo, browser tab icon, signature, stamp, an optional full-page letterhead and an optional separate invoice letterhead, and pick a main colour. The letterhead preview updates after each change.
4. Select **Finish setup**.

Everything can be changed later in **Settings**.

## Images

| Image | Where it appears | Who can fetch it |
|---|---|---|
| Logo | App, login page, documents | Anyone |
| Browser tab icon | Browser tab | Anyone |
| Signature | Quotations, invoices, orders | Admins and employees |
| Letterhead | Behind every page of quotations, invoices and orders | Staff (not clients) |
| Invoice letterhead (optional) | Behind every page of invoices, instead of the letterhead | Staff (not clients) |
| Stamp | Quotations, invoices, orders | Admins and employees |

PNG or JPG, up to 2 MB. The file's contents are checked, so a renamed file is refused, and SVG is never accepted. Images are stored in the database (`CompanyAsset`), so branding needs no file storage.

## Main colour

Any colour can be chosen. It's adjusted if needed so buttons and links stay readable in light and dark themes, and documents use the light-theme version.

## Sharing work with a client

1. Create a login: open the customer, select **Client Login**, and set a password. Clients must be linked to a customer.
2. Create tasks on a project linked to that customer.
3. On the board's create dialog, or on the task page, choose **Share with client**.
4. On a shared task, each comment and file is internal unless you choose otherwise.

Clients can read shared tasks, comment and add files. They can't create, edit, move or delete tasks.

## Weekly completed tasks

- The board's Completed column shows this week only. It clears at Monday 00:00 in `APP_TIMEZONE` (default India), with no scheduled job.
- Older tasks stay in the list view and at `/tasks/weekly`.

## Where each rule lives

Change a rule in this one place, and its test will tell you if something else depended on it.

| Rule | Code | Test |
|---|---|---|
| When a client may know about a task | `lib/auth/task-sharing.ts` | `scripts/test-task-sharing.ts` |
| What clients may receive | `lib/auth/client-redaction.ts` | `scripts/test-client-redaction.ts`, `scripts/test-client-access.ts` |
| What clients may do | `CLIENT_PERMISSIONS` in `lib/auth/permissions.ts`, `assertNotClient` in `lib/services/tasks.ts` | `scripts/test-client-access.ts` |
| Comment visibility and notifications | `lib/services/task-comments.ts` | `scripts/test-client-access.ts` |
| File visibility | `lib/services/attachments.ts` | `scripts/test-client-access.ts` |
| What a week is | `lib/week.ts` | `scripts/test-week.ts` |
| Weekly board, counts and history | `lib/services/tasks.ts` | `scripts/test-weekly-tasks.ts` |
| Image and colour rules | `lib/branding.ts` | `scripts/test-branding.ts` |
| Who can fetch images | `app/api/branding/[kind]/route.ts` | `scripts/test-branding-access.ts` |
| Login redirect | `lib/auth/safe-redirect.ts` | `scripts/test-login-hardening.ts` |

## Updating the Priinteve database

Do these in order, once, when these features first go live. **Don't re-run the scripts**: the first would re-share anything staff have since made internal, and the second is for Priinteve only.

1. Merge and deploy, which applies the schema. Until step 2 finishes, clients don't see tasks they created, and admins are sent to `/setup`, so do step 2 straight away.
2. Run:

   ```bash
   CLI_COMPANY_SLUG=priinteve npx tsx scripts/backfill-client-visibility.ts
   CLI_COMPANY_SLUG=priinteve npx tsx scripts/backfill-branding.ts
   ```

3. Share existing tasks with clients where you want them to see them.
