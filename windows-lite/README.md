# iLife Desktop 2.19.0 — Windows 11 x64

- WinForms/.NET Framework 4.8 and WebView2; same WebView2 user profile and origin as iLife Lite.
- Existing localStorage and IndexedDB data, attachments and existing Firebase synchronization are retained. No destructive migration. A browser profile is separate; use existing iLife account sync or export/import before switching.
- Tray: close hides the app; Exit closes it. Autostart is selectable in the installer and tray.
- The private relay is opened in a separate WebView2 sharing the app's profile. Connect once explicitly and keep the relay alive in tray; the app reopens only a previously authorized relay for the same iLife account. Cloud session expiry or explicit consent may require sign-in/confirmation again. It never bypasses cloud authorization.
- Cloud updates: GitHub Releases manifest + exact SHA-256 and size, confirmation before installation. Not Authenticode signed.
- SQLite is intentionally not substituted for the existing data engine in this release: migration without production-device testing could lose data.
- Before upgrades, use iLife Settings → export a backup; quit the previous Lite version first.
- Build via GitHub Actions or locally with .NET SDK 8 and NSIS:
  `dotnet publish windows-lite/ILifeLite.csproj -c Release -o windows-lite/out`
  `node windows-lite/make-installer.cjs windows-lite/out`

## 2.20.0
Windows 11 DWM dark caption, rounded corners and Mica (Acrylic on relay). Existing WebView2 profile retained.

## 2.22.1
Settings → Updates: installed/latest Windows version, cloud download and manual EXE selection. Manual installation requires the official current release manifest online; SHA-256 and size are checked before launch. Data directory is unchanged.
