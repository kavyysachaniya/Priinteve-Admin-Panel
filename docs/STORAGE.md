# File storage (AWS S3)

The panel stores files in one AWS S3 bucket:
- **task attachments** (images, PDF, DOC/DOCX and XML on the task page);
- **expense bills** (vendor bills and receipts on the expense page);
- **the Windows installer** for the desktop companion ([COMPANION.md](./COMPANION.md)).

Files never pass through the Next.js server. The browser uploads straight to S3 with a short-lived **presigned PUT** URL, and downloads go through a permission-checked route that redirects to a 5-minute **presigned GET** URL. The bucket stays private.

**Code:**
- `lib/services/storage.ts`: client, presigned URLs, HEAD and delete, key prefix.
- `lib/services/attachments.ts`, `lib/actions/attachments.ts`, `lib/validations/attachments.ts`.
- `components/tasks/task-attachments.tsx`, `components/expenses/expense-bills.tsx`.
- `app/api/attachments/[id]/route.ts`, `app/api/expenses/attachments/[id]/route.ts`.
- `lib/services/companion/installer.ts`, `app/api/companion/installer/route.ts`.

## Environment variables

| Variable | Value |
|---|---|
| `AWS_S3_BUCKET` | Bucket name |
| `AWS_REGION` | Bucket region, e.g. `ap-south-1` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | An IAM user's access key |
| `AWS_S3_KEY_PREFIX` | Optional; default `admin-panel`. Every object this panel writes is under `<prefix>/`, so the bucket can be shared with other apps. |

Storage features switch on only when the bucket, region and both keys are set. Otherwise the task, expense and Companion pages say "File storage isn't configured".

## Bucket setup

1. **Keep the bucket private:** **Block all public access** on, no bucket policy granting public reads.
2. **CORS:** under **Permissions → Cross-origin resource sharing (CORS)**, allow the panel's origin to `PUT` (upload) and `GET`. Without this, browser uploads fail with a CORS error; the UI shows "upload to storage failed".

   Uploads use a presigned **`PUT`**, so `PUT` must be in `AllowedMethods`. A rule that lists only `POST`/`GET`/`HEAD` blocks them. Keep any other origins that already use the bucket.

   ```json
   [
     {
       "AllowedOrigins": ["https://priinteve-admin-panel.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3000
     }
   ]
   ```

3. **IAM permissions:** the access key's user needs full access to the bucket.

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "s3:*", "Resource": ["arn:aws:s3:::BUCKET", "arn:aws:s3:::BUCKET/*"] }
     ]
   }
   ```

   The minimum the code uses is `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `BUCKET/admin-panel/*`, plus `s3:ListBucket` on the bucket. Without `ListBucket`, S3 answers 403 instead of 404 for a missing object; the code handles both. Without `DeleteObject`, removing a file deletes its record but leaves the object in S3; the panel logs a warning.

## Task attachments

| Rule | Detail |
|---|---|
| Types | PNG, JPEG, WebP, GIF, PDF, DOC, DOCX, XML. The extension and the browser-reported type must match (an empty or generic type falls back to the extension). SVG and HTML are refused because they can carry scripts. |
| Size | Up to 25 MB per file |
| Who can see and download | Anyone who can see the task (`getTaskDetail(taskId, user)`), checked in `/api/attachments/[id]` on every download |
| Who can add | Users who can see the task. Staff files are internal unless shared; clients' files are always shared |
| Who can remove | Admins, or the person who added the file |
| Opening | Images and PDFs open in the browser; other types download. The file name is preserved. |
| Deleting a task | `deleteTask()` removes the task's attachment records in the same transaction, then deletes the objects (best effort) |
| Keys | `admin-panel/tasks/<taskId>/<uuid>/<sanitised file name>` |

**Upload flow:**
1. `requestTaskAttachmentUploadAction` checks the permission, the task access and the type and size, then returns a presigned PUT signed for that exact `Content-Type`.
2. The browser PUTs the file to S3.
3. `confirmTaskAttachmentAction` checks the key belongs to that task, HEADs the object to verify its real size and type, and creates the `Attachment` row. An object that fails the checks is deleted.

## Expense bills

Vendor bills and receipts kept with an expense, under **Bills & receipts** on `/expenses/[id]`. Same types, size limit, upload flow and checks as task attachments, with `Attachment.entityType = "expense"`.

| Rule | Detail |
|---|---|
| Who can see and download | `expenses:view`, checked in `/api/expenses/attachments/[id]` on every download |
| Who can add and remove | `expenses:edit` (Admin, Accountant) |
| Deleting an expense | `deleteExpense()` removes the expense's bill records with the expense, then deletes the objects (best effort) |
| Keys | `admin-panel/expenses/<expenseId>/<userId>/<uuid>/<sanitised file name>` |

Activity: `expense.bill_added`, `expense.bill_removed`.

## Companion installer

An admin (`companion:manage`) uploads the `.exe` under **Desktop app installer** on the Companion page. The limit is 500 MB, and the page shows upload progress. The key is `admin-panel/companion/installer/<uuid>/<file name>`.

Uploading a new installer replaces the record and deletes the previous object. Everyone with `companion:use` gets a **Download for Windows** button (`/api/companion/installer`).

## Known limitations

- **Orphaned uploads:** an upload that is started but never confirmed leaves an unreferenced object. Add an S3 lifecycle rule to expire them if this matters.
