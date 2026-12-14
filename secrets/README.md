# secrets/

Keep the Firebase service-account JSON here while setting up (this folder is git-ignored), then upload it with:

```
wrangler pages secret put FIREBASE_SERVICE_ACCOUNT < secrets/firebase-service-account.json
```

Never commit files from this folder and never put service-account keys in `public/`.
