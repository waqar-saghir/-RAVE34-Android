# RAVE34 Android APK

This project packages the original RAVE34 Vite/Three.js game inside a full-screen Android WebView. The Android activity locks to landscape, enables hardware-accelerated WebGL, keeps the display awake, and supports the game's local music file picker. Touch controls are added for steering, throttle, braking, handbrake, ignition, and manual shifting.

## Build an APK with GitHub Actions

1. Push this project to a GitHub repository (the default branch should be `main` or `master`).
2. Open the repository's **Actions** tab.
3. Select **Build RAVE34 Android APK** and choose **Run workflow**. A push to `main` or `master` also triggers a build.
4. Open the completed workflow run and download the **RAVE34-Android-APK** artifact. It contains `app-debug.apk`.
5. Transfer the APK to the Android phone and install it. Android may ask you to allow installation from that file manager/browser.

## Local build

Requirements: Node.js 22, JDK 17, Android SDK Platform 35, Android Build Tools, and Gradle 8.9.

```bash
npm ci
npm run build
mkdir -p android/app/src/main/assets/www
cp -R dist/. android/app/src/main/assets/www/
cd android
gradle :app:assembleDebug
```

APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

The debug APK is suitable for installation/testing. A Play Store release should use a separately configured signing key and release build.
