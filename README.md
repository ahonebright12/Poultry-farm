# ChickConnect image storage and deployment

ChickConnect uploads listing photos and profile photos through the Express API.
Multer keeps each upload in memory, and the API streams it to Cloudinary; image
files are not written to the app's local filesystem. The API stores Cloudinary
HTTPS URLs in MySQL.

## Run locally

1. Create a Cloudinary account and copy its cloud name, API key, and API secret
   from the Cloudinary dashboard.
2. Copy `server\.env.example` to `server\.env` and set the values for your
   MySQL database, Cloudinary account, and a random `JWT_SECRET` of at least 32
   bytes. Set `NODE_ENV=development` locally to skip the login-attempt cooldown
   while testing. Keep `server\.env` private; it is ignored by Git.
3. From the repository root, run:

   ```powershell
   npm install
   npm start
   ```

4. Open `http://localhost:3000`.

Uploads accept JPG, PNG, and WebP photos up to 5 MB each. Listings accept up to
five photos and one optional MP4 or WebM video up to 50 MB; profile photos
accept one image up to 5 MB.

## Deploy the API on Render

1. Push the repository to GitHub and create a Render **Web Service** from it.
2. Use the repository root as the service root directory, `npm install` as the
   build command, and `npm start` as the start command.
3. Add the variables from `server\.env.example` in Render's environment
   settings. Set `FRONTEND_URL` to the canonical HTTPS origin of your Vercel
   site (for example, `https://your-project.vercel.app`). Render supplies
   `PORT`; do not set it yourself.
   Set `NODE_ENV=production` so the login-attempt rate limit remains enabled.
4. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
   `CLOUDINARY_API_SECRET` using the values from your Cloudinary dashboard.
   Never put the API secret in frontend code or commit it to GitHub.
5. If your Render service URL differs from the current API URL, update
   `API_URL` in `public/js/config.js` to the service's HTTPS URL and push the
   change.

The Render service also serves the frontend. Its same-origin API requests need
no additional CORS configuration.

## Deploy the frontend on Vercel

Vercel hosts the static files; the Express API and image uploads continue to run
on Render.

1. Import the same GitHub repository into Vercel.
2. Keep the repository root as the **Root Directory**, choose the **Other**
   framework preset, leave the build command empty, and set **Output
   Directory** to `public`.
3. Ensure `API_URL` in `public/js/config.js` points to your Render service and
   `FRONTEND_URL` on Render exactly matches the deployed Vercel origin. The
   API permits that configured origin for browser requests.

Vercel preview domains are different origins. To use a preview, set
`FRONTEND_URL` on Render to that preview's origin, then restore the production
origin afterward.

## Admin dashboard

Administrators sign in at `/admin-login.html`; the management dashboard is at
`/admin-dashboard.html`. The admin console uses separate pages for the overview,
users (`/admin-users.html`), listings (`/admin-listings.html`), and orders
(`/admin-orders.html`). The legacy `/admin.html` address redirects to the
overview. Admin credentials are stored separately from the customer session,
and the regular account sidebar does not show an admin sign-in link. On startup,
the API adds
`role` and `status` columns to `users` and an `is_hidden` column to `listings`
when they are missing. New accounts default to the regular user role and an
active status; public registration cannot create administrators.

To grant admin access, use your database management tool to promote an existing
trusted account in the same database used by the deployed API:

```sql
UPDATE users
SET role = 'admin', status = 'active'
WHERE email = 'the-existing-account-email';
```

Confirm that exactly one account was updated, then use the administrator sign-in
page. Admins can search users, listings, and orders;
suspend or reactivate regular accounts; hide or restore listings; and apply the
existing order transitions (pending to accepted/cancelled, accepted to
completed). Suspended accounts cannot sign in or make authenticated requests.
Admin roles are changed only in the database, and admin accounts cannot be
suspended through the dashboard.

## Image behavior

Uploads are authenticated and validated by the API, kept in memory, and streamed
to the `Poultry-farm` Cloudinary folder. Cloudinary credentials remain
server-side. MySQL stores the resulting secure media URLs, so photos and videos
remain available across Render deploys and restarts.
