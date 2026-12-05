// Run after `npx cap add android`: applies the Sutrapix native shell settings to the generated Android project.
// Idempotent. Keeps native code out of git (android/ is generated) while still giving a real, configured Android app.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), A = path.join(root, 'android'), pkg = require('../package.json');
if (!fs.existsSync(A)) { console.error('android/ not found. Run: npx cap add android'); process.exit(1); }
const rd = f => fs.readFileSync(f, 'utf8'), wr = (f, t) => fs.writeFileSync(f, t);
const copyDir = (s, d) => { fs.mkdirSync(d, { recursive: true }); for (const e of fs.readdirSync(s, { withFileTypes: true })) e.isDirectory() ? copyDir(path.join(s, e.name), path.join(d, e.name)) : fs.copyFileSync(path.join(s, e.name), path.join(d, e.name)); };

// 1. icons + brand colours
copyDir(path.join(root, 'android-res'), path.join(A, 'app/src/main/res'));

// 2. manifest: resize with keyboard, no backups, no cleartext, storage permission only where it still applies
const mf = path.join(A, 'app/src/main/AndroidManifest.xml'); let m = rd(mf);
m = m.replace(/android:allowBackup="[^"]*"/, 'android:allowBackup="false"');
if (!/usesCleartextTraffic/.test(m)) m = m.replace('<application', '<application android:usesCleartextTraffic="false"');
if (!/requestLegacyExternalStorage/.test(m)) m = m.replace('<application', '<application android:requestLegacyExternalStorage="true"');
if (!/windowSoftInputMode/.test(m)) m = m.replace('<activity', '<activity android:windowSoftInputMode="adjustResize"');
if (!/WRITE_EXTERNAL_STORAGE/.test(m)) m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n</manifest>');
wr(mf, m);

// 3. version from package.json
const bg = path.join(A, 'app/build.gradle'); if (fs.existsSync(bg)) { let g = rd(bg); const [a, b, c] = pkg.version.split('.').map(v => parseInt(v, 10) || 0); g = g.replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + (c || 0)}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`); wr(bg, g); }

// 4. app name
const sv = path.join(A, 'app/src/main/res/values/strings.xml'); if (fs.existsSync(sv)) wr(sv, rd(sv).replace(/<string name="app_name">[^<]*</, '<string name="app_name">Sutrapix<'));

// 5. in-app updates: a tiny native plugin downloads the new APK inside the app and hands it to Android's installer
const appId = require('../capacitor.config.json').appId, pkgDir = path.join(A, 'app/src/main/java', ...appId.split('.')); fs.mkdirSync(pkgDir, { recursive: true });
wr(path.join(pkgDir, 'ApkUpdaterPlugin.java'), `package ${appId};

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
  private File apk() { File d = new File(getContext().getCacheDir(), "updates"); d.mkdirs(); return new File(d, "Sutrapix-update.apk"); }

  @PluginMethod
  public void canInstall(PluginCall call) {
    JSObject r = new JSObject();
    r.put("allowed", Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls());
    call.resolve(r);
  }

  @PluginMethod
  public void openSettings(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }

  @PluginMethod
  public void download(final PluginCall call) {
    final String url = call.getString("url");
    if (url == null || !url.startsWith("https://")) { call.reject("Bad update address"); return; }
    new Thread(new Runnable() {
      public void run() {
        try {
          HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
          c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
          if (c.getResponseCode() / 100 != 2) throw new Exception("Server answered " + c.getResponseCode());
          long total = (long) c.getContentLength(), done = 0, last = 0;
          File f = apk(), tmp = new File(f.getPath() + ".part");
          InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(tmp);
          byte[] buf = new byte[65536]; int n;
          while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n); done += n;
            long now = System.currentTimeMillis();
            if (now - last > 400) { last = now; JSObject p = new JSObject(); p.put("done", done); p.put("total", total); notifyListeners("progress", p); }
          }
          out.close(); in.close();
          if (total > 0 && done != total) throw new Exception("The download was cut short");
          if (f.exists()) f.delete();
          if (!tmp.renameTo(f)) throw new Exception("Could not save the update");
          JSObject r = new JSObject(); r.put("bytes", done); call.resolve(r);
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
      }
    }).start();
  }

  @PluginMethod
  public void install(PluginCall call) {
    File f = apk();
    if (!f.exists()) { call.reject("No downloaded update"); return; }
    Uri u = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
    Intent i = new Intent(Intent.ACTION_VIEW);
    i.setDataAndType(u, "application/vnd.android.package-archive");
    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }
}
`);
wr(path.join(pkgDir, 'MainActivity.java'), `package ${appId};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(ApkUpdaterPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
`);
// the file provider Capacitor already declares must be able to share the app cache folder
fs.mkdirSync(path.join(A, 'app/src/main/res/xml'), { recursive: true });
wr(path.join(A, 'app/src/main/res/xml/file_paths.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    <external-path name="my_images" path="." />\n    <cache-path name="my_cache_images" path="." />\n</paths>\n`);
let m2 = rd(mf);
if (!/REQUEST_INSTALL_PACKAGES/.test(m2)) m2 = m2.replace('</manifest>', '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n</manifest>');
if (!/fileprovider/.test(m2)) m2 = m2.replace('</application>', '    <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider" android:exported="false" android:grantUriPermissions="true"><meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" /></provider>\n    </application>');
wr(mf, m2);

// 6. sign every build with the same key, so Android accepts a new version as an update of the installed one
if (fs.existsSync(bg)) { let g = rd(bg); if (!/sutrapix-debug\.keystore/.test(g)) { g = g.replace(/android\s*\{/, `android {\n    signingConfigs { debug { storeFile file("\${rootDir}/../tools/sutrapix-debug.keystore"); storePassword "sutrapix"; keyAlias "sutrapix"; keyPassword "sutrapix" } }`); wr(bg, g); } }
console.log('Android project configured for Sutrapix', pkg.version);
