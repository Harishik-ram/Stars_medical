# STARS admin login service

A tiny Cloudflare Worker that gives the website admin an email + password login.
The client never sees GitHub: if the email and password are right, this service
hands the admin panel a key that can only edit this website's files.

Nothing secret is stored in this folder. The password, the email and the GitHub
key live only inside Cloudflare as encrypted "secrets".

## One-time setup (about 15 minutes)

1. **Cloudflare account.** Create a free account at cloudflare.com if you do not have one.

2. **GitHub key for the website.** On GitHub: Settings, Developer settings,
   Personal access tokens, Fine-grained tokens, Generate new token.
   - Repository access: Only select repositories, `Stars_medical`
   - Permissions: Contents = Read and write (Metadata read is added automatically)
   - Expiration: pick the longest allowed and put a renewal reminder in your calendar
   - Copy the token once. You will paste it in step 5.

3. **Log in to Cloudflare from the terminal** (from this `auth-worker` folder):

   ```bash
   npx wrangler login
   ```

4. **Make the password hash.** Choose the client's password (12+ characters), then:

   ```bash
   node hash-password.mjs
   ```

   Copy the line it prints (starts with `pbkdf2$`).

5. **Store the three secrets.** Each command asks you to paste a value:

   ```bash
   npx wrangler secret put ADMIN_EMAIL
   npx wrangler secret put ADMIN_PASSWORD_HASH
   npx wrangler secret put GITHUB_TOKEN
   ```

6. **Recommended: lock-out after wrong passwords.** Follow the two comment lines in `wrangler.toml`.

7. **Publish the service.**

   ```bash
   npx wrangler deploy
   ```

   It prints an address like `https://stars-admin-login.NAME.workers.dev`.

8. **Connect the admin panel.** In `admin/config.yml`, under `backend:`, uncomment
   the three login lines and put that address in `base_url`. Commit and push.

The client then opens `https://starstraining.in/admin/`, presses the sign-in
button, types the email and password in the popup, and is in.

## Changing the password

Run step 4 again, then `npx wrangler secret put ADMIN_PASSWORD_HASH`. No redeploy needed.

## If the client's laptop is lost or the password leaks

1. Change the password (above).
2. On GitHub, delete the fine-grained token and create a new one (step 2), then
   `npx wrangler secret put GITHUB_TOKEN`. This cuts off every signed-in browser at once.
