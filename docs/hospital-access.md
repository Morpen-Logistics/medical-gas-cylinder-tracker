# Hospital account setup

The National Administrator creates two Firebase email/password logins for each active
hospital from **Admin Access → Hospital Logins**:

- **Android uploader**: use only in the Android app. It can read that hospital's
  records and submit changes through the authenticated server endpoint.
- **PC viewer**: use in the PC app. It can read that hospital's records; the PC UI and
  Firestore rules do not allow hospital accounts to write records.

The National Administrator continues to sign in with the configured Google account and
retains read/write access across all hospitals. Hospital staff cannot self-register;
the administrator creates and distributes both login credential sets. Passwords are
shown once when created or reset.

## Firebase and App Hosting prerequisites

1. In Firebase Console, enable **Authentication → Sign-in method → Email/Password**.
   Keep Google sign-in enabled for the National Administrator.
2. Give the App Hosting backend's runtime service account the permissions required by
   Firebase Admin SDK: Firebase Authentication user management and Firestore data
   access (`roles/firebaseauth.admin` and `roles/datastore.user`).
3. Publish `firestore.rules` to the named Firestore database configured in
   `firebase-applet-config.json` (`ai-studio-medicalgascylind-0500f8a0-63ad-409e-ae8c-c4e359fac24d`),
   not only to the default database. Hospital users have read-only access in the rules;
   Android writes are authorized by the server after checking the Android-uploader
   account, active hospital profile, and hospital status.
4. Deploy the application so the Express server in `app-server.js` serves the
   `/api/admin/hospital-accounts` and `/api/android/sync` endpoints alongside the web
   app. The server uses App Hosting Application Default Credentials; do not add a
   service-account key to the repository.

Before provisioning a hospital's new accounts, suspend any legacy active Google
hospital profiles for that hospital in **Hospital Users**. The account-creation API
rejects provisioning while an active legacy profile exists.

The Android uploader and PC viewer email addresses must be different. Distribute the
uploader credentials only to the Android users and the viewer credentials only to PC
users. This role separation is enforced by Firebase account profiles; it does not
attest the physical device.
