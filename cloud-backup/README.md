# Family Dex cloud backups
This is a separate Cloudflare Worker from the existing AI Worker. It stores encrypted backup blobs only; no AI token or child details are required.

Deployment (one-time; not deployed automatically by GitHub Pages):
1. In the existing Cloudflare account create a Workers KV namespace (e.g. `family-dex-backups`).
2. Create a new Worker named `pokedex-backup`, replace its module code with `worker.js` and deploy.
3. In the new Worker's bindings, add the KV namespace using the exact binding name `BACKUPS`, then deploy again.
4. Its expected URL for the existing account is `https://pokedex-backup.khg1077.workers.dev`. If different, change `CATCH_CLOUD_URL` in `index.html`.
5. Confirm the Worker binding and test saving then restoring a disposable backup before using real progress. KV data may take time to propagate between locations.

The backup code is a secret: preferably use a randomly generated 10-character code (V101 and later); existing longer codes remain compatible. Avoid predictable or reused codes. Save the code privately. The client derives an encryption key with PBKDF2 and encrypts using AES-GCM before transmission. The Worker cannot decrypt the saved data. Save again with the same code to replace the backup. Backups expire 365 days after the most recent save. Do not enable a paid plan without approval; review account usage limits. The endpoint accepts the family's GitHub Pages origin and local Android application origins. For a public service configure Cloudflare rate limiting for /v1/save and /v1/load to reduce abuse; this is a private family prototype, not a public service.
