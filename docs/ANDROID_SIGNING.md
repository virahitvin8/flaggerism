# Android preview signing

A dedicated preview keystore was generated locally (never committed):

- Location: `/home/akshit/.flaggerism-signing/flaggerism-preview.jks`
- Alias: `flaggerism-preview`
- SHA-256 fingerprint: `A7:EB:62:81:AC:36:6B:F6:70:8D:94:68:13:31:5F:0F:CE:20:D3:90:B1:61:59:CE:75:7D:6D:9E:A2:62:3D:A0`
- Store/key passwords stored in the local password manager (not in repo).

GitHub Actions secrets set on `virahitvin8/flaggerism`:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Keep backup in a password manager + offline media. Use the same key for all preview/release builds to preserve student drafts across upgrades.
