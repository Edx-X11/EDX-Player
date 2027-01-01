package xyz.etworks.edxplayer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.database.Cursor;
import android.provider.OpenableColumns;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static MainActivity me;
    private static long gone; // when the web viewer last stopped
    private WebView web;
    private FrameLayout box;
    private String home = "";
    private ValueCallback<Uri[]> files;
    private View film;
    private WebChromeClient.CustomViewCallback filmDone;

    /** The system stops what it can't see. Music should go on, so the viewer isn't told: the page is, and stops drawing. */
    private static final class Viewer extends WebView {
        Viewer(Context c) { super(c); }
        @Override protected void onWindowVisibilityChanged(int v) { super.onWindowVisibilityChanged(View.VISIBLE); }
    }

    /** Presses one of the player's own buttons, for the lock screen and headphones. */
    static void tell(String what) { tell(what, 0); }
    static void tell(String what, double at) { MainActivity a = me; if (a != null) a.runOnUiThread(() -> a.web.evaluateJavascript("typeof Phone === 'object' && Phone.press(" + JSONObject.quote(what) + "," + at + ")", null)); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        box = new FrameLayout(this);
        me = this;
        web = new Viewer(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        box.setBackgroundColor(getColor(R.color.deep));
        box.addView(web);
        setContentView(box);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            box.setOnApplyWindowInsetsListener((v, i) -> { // keep clear of the bars, the camera and the keyboard
                android.graphics.Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(s.left, s.top, s.right, s.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true); // for tests/android.py
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportMultipleWindows(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom((int) (getResources().getConfiguration().fontScale * 100));
        web.addJavascriptInterface(new Bridge(), "EDXShell");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return r.isForMainFrame() && leave(r.getUrl().toString()); }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { // the phone wanted its memory back, or the viewer crashed or was updated. Unhandled, that would close the whole app
                android.util.Log.w("EDXPlayer", "The web viewer stopped. Crashed: " + d.didCrash());
                long now = android.os.SystemClock.elapsedRealtime(), before = gone;
                gone = now;
                if (before != 0 && now - before < 5000) return false; // it keeps happening, so let the app close
                box.removeView(v);
                v.destroy();
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View v, CustomViewCallback done) { // full screen
                if (film != null) { done.onCustomViewHidden(); return; }
                film = v; filmDone = done; v.setBackgroundColor(Color.BLACK); box.addView(v); web.setVisibility(View.INVISIBLE); bars(false);
            }
            @Override public void onHideCustomView() { if (film == null) return; box.removeView(film); film = null; filmDone = null; web.setVisibility(View.VISIBLE); bars(true); }
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean tapped, Message m) { // a link that wants a new window
                WebView t = new WebView(MainActivity.this);
                t.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { leave(r.getUrl().toString()); w.destroy(); return true; }
                });
                ((WebView.WebViewTransport) m.obj).setWebView(t);
                m.sendToTarget();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> f, FileChooserParams p) {
                if (files != null) files.onReceiveValue(null);
                files = f;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, 1); } catch (ActivityNotFoundException e) { files = null; return false; }
                return true;
            }
        });
        web.setDownloadListener((u, agent, disposition, type, size) -> {
            if (u.startsWith("blob:")) web.evaluateJavascript("(async()=>{const b=await(await fetch(" + JSONObject.quote(u) + ")).blob(),r=new FileReader();r.onload=()=>EDXShell.post(JSON.stringify({op:'save',name:'EDX Player file',data:r.result.split(',')[1]}));r.readAsDataURL(b)})()", null);
            else if (u.startsWith(home)) new Thread(() -> {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
                    c.setRequestProperty("Cookie", CookieManager.getInstance().getCookie(u));
                    if (c.getResponseCode() != 200) throw new Exception("it couldn't be fetched");
                    keep(name(disposition, u), c.getInputStream());
                } catch (Exception e) { say("Not saved: " + e.getMessage()); }
            }).start();
        });
        if (old()) {
            new AlertDialog.Builder(this).setTitle("Your phone's web viewer is too old").setMessage("EDX Player shows its pages with Android System WebView, and this phone's one needs an update. Update it in the Play Store, then open EDX Player again.")
                .setPositiveButton("Update", (d, w) -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview"))); } catch (ActivityNotFoundException e) { leave("https://play.google.com/store/apps/details?id=com.google.android.webview"); } finish(); })
                .setNegativeButton("Close", (d, w) -> finish()).setCancelable(false).show();
            return;
        }
        new Thread(() -> {
            try {
                String u = Core.open(this);
                home = u.substring(0, u.indexOf('?'));
                link(getIntent());
                runOnUiThread(() -> web.loadUrl(u));
            } catch (Exception e) {
                runOnUiThread(() -> new AlertDialog.Builder(this).setTitle("EDX Player couldn't start").setMessage(e.getMessage()).setPositiveButton("Close", (d, w) -> finish()).show());
            }
        }).start();
    }

    /** The page needs a WebView from 2023 or later. Phones get newer ones from the Play Store, whatever their Android. */
    private static boolean old() {
        android.content.pm.PackageInfo p = WebView.getCurrentWebViewPackage();
        try { return p == null || Integer.parseInt(p.versionName.split("\\.")[0]) < 111; } catch (NumberFormatException e) { return false; }
    }

    /** Links go to the phone's browser; only our own page stays here. */
    private boolean leave(String u) {
        if (!home.isEmpty() && u.startsWith(home) || u.startsWith("about:")) return false;
        if (u.startsWith("https:") || u.startsWith("http:") || u.startsWith("tel:")) {
            Intent i = new Intent(u.startsWith("tel:") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); } catch (ActivityNotFoundException x) { say("Nothing on this phone opens that link."); }
        }
        return true;
    }

    /** A link, a magnet or a song that another app sent here. */
    private void link(Intent i) {
        if (i == null) return;
        try {
            if (Intent.ACTION_SEND.equals(i.getAction()) && i.getStringExtra(Intent.EXTRA_TEXT) != null) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("(https?://|magnet:)\\S+").matcher(i.getStringExtra(Intent.EXTRA_TEXT)); // some apps put words around it
                if (m.find()) Core.play(m.group()); else say("There's no link in that.");
            } else if (i.getData() != null && ("magnet".equals(i.getScheme()) || "edxplayer".equals(i.getScheme()))) Core.play(i.getDataString());
            else if (i.getData() != null && "content".equals(i.getScheme())) Core.play(copy(i.getData()));
        } catch (Exception e) { say("That couldn't be opened: " + e.getMessage()); }
        setIntent(new Intent(this, MainActivity.class));
    }

    private String copy(Uri u) throws Exception {
        String n = "song";
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) n = c.getString(0); }
        if (n.lastIndexOf('.') < 1) { String t = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(getContentResolver().getType(u)); n += "." + (t == null ? "mp3" : t); }
        File d = new File(getFilesDir(), "opened"), f = new File(d, n.replaceAll("[/\\\\:*?\"<>|\\p{Cntrl}]", "_"));
        d.mkdirs();
        File[] old = d.listFiles();
        if (old != null) for (File o : old) if (!o.equals(f) && System.currentTimeMillis() - o.lastModified() > 7 * 864e5) o.delete();
        try (InputStream a = getContentResolver().openInputStream(u); OutputStream b = new FileOutputStream(f)) { byte[] x = new byte[65536]; for (int k; (k = a.read(x)) > 0; ) b.write(x, 0, k); }
        return f.getPath();
    }

    /** The phone's own music: asks Android, then tells the page which folders it may look in. */
    private void music() {
        ArrayList<String> want = new ArrayList<>();
        for (String p : Build.VERSION.SDK_INT >= 33 ? new String[] { Manifest.permission.READ_MEDIA_AUDIO, Manifest.permission.READ_MEDIA_VIDEO } : Build.VERSION.SDK_INT >= 30 ? new String[] { Manifest.permission.READ_EXTERNAL_STORAGE } : new String[] { Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE }) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) want.add(p);
        if (want.isEmpty()) folders(); else requestPermissions(want.toArray(new String[0]), 3);
    }
    @Override public void onRequestPermissionsResult(int code, String[] what, int[] how) {
        if (code != 3) return;
        boolean any = false;
        for (int h : how) any |= h == PackageManager.PERMISSION_GRANTED;
        if (any) folders(); else web.evaluateJavascript("Phone.folders([])", null);
    }
    private void folders() {
        JSONArray l = new JSONArray();
        for (String d : new String[] { Environment.DIRECTORY_MUSIC, Environment.DIRECTORY_DOWNLOADS, Environment.DIRECTORY_MOVIES, Environment.DIRECTORY_PODCASTS }) { File f = Environment.getExternalStoragePublicDirectory(d); if (f.isDirectory()) l.put(f.getPath()); }
        web.evaluateJavascript("Phone.folders(" + l + ")", null);
    }

    private void bars(boolean on) {
        if (Build.VERSION.SDK_INT >= 30) { android.view.WindowInsetsController c = getWindow().getInsetsController(); if (c != null) { c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); if (on) c.show(WindowInsets.Type.systemBars()); else c.hide(WindowInsets.Type.systemBars()); } }
        else getWindow().getDecorView().setSystemUiVisibility(on ? 0 : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); new Thread(() -> link(i)).start(); }

    @Override protected void onActivityResult(int code, int result, Intent d) {
        if (code != 1 || files == null) return;
        Uri[] out = null;
        if (result == RESULT_OK && d != null) {
            if (d.getClipData() != null) { out = new Uri[d.getClipData().getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = d.getClipData().getItemAt(i).getUri(); }
            else if (d.getData() != null) out = new Uri[] { d.getData() };
        }
        files.onReceiveValue(out);
        files = null;
    }

    private void back() { if (filmDone != null) { filmDone.onCustomViewHidden(); return; } web.evaluateJavascript("typeof goBack === 'function' && goBack()", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() { back(); }

    @Override protected void onStart() {
        super.onStart();
        web.evaluateJavascript("typeof Phone === 'object' && Phone.away(false)", null);
        if (!home.isEmpty()) new Thread(() -> { // the system may have closed our port while we slept
            try {
                String u = Core.awake();
                if (!u.startsWith(home)) { home = u.substring(0, u.indexOf('?')); runOnUiThread(() -> web.loadUrl(u)); }
            } catch (Exception ignored) { }
        }).start();
    }
    @Override protected void onStop() { super.onStop(); web.evaluateJavascript("typeof Phone === 'object' && Phone.away(true)", null); }
    @Override protected void onDestroy() { if (me == this) me = null; stopService(new Intent(this, Playing.class)); web.destroy(); super.onDestroy(); }

    private void say(String s) { runOnUiThread(() -> Toast.makeText(this, s, Toast.LENGTH_LONG).show()); }

    private static String name(String disposition, String u) {
        String n = null;
        if (disposition != null) for (String p : disposition.split(";")) { p = p.trim(); if (p.startsWith("filename*=")) { int q = p.lastIndexOf('\''); n = Uri.decode(p.substring(q + 1)); } else if (n == null && p.startsWith("filename=")) n = p.substring(9).replace("\"", ""); }
        return n == null || n.isEmpty() ? URLUtil.guessFileName(u, disposition, null) : n;
    }

    /** Puts a file in Downloads. */
    private void keep(String name, InputStream in) throws Exception {
        name = name.replaceAll("[/\\\\:*?\"<>|\\p{Cntrl}]", "_");
        OutputStream out;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            out = getContentResolver().openOutputStream(getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v));
        } else {
            File d = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), f = new File(d, name);
            for (int i = 2; f.exists(); i++) f = new File(d, i + " " + name);
            out = new FileOutputStream(f);
        }
        try (InputStream a = in; OutputStream b = out) { byte[] x = new byte[65536]; for (int n; (n = a.read(x)) > 0; ) b.write(x, 0, n); }
        say("Saved " + name + " in Downloads.");
    }

    private static Bitmap picture(String data) { byte[] b = Base64.decode(data, Base64.DEFAULT); return BitmapFactory.decodeByteArray(b, 0, b.length); }

    private final class Bridge {
        @JavascriptInterface public void post(String text) {
            try {
                JSONObject m = new JSONObject(text);
                switch (m.getString("op")) {
                    case "playing": runOnUiThread(() -> Playing.say(MainActivity.this, m)); break;
                    case "cover": Bitmap b = m.isNull("data") ? null : picture(m.getString("data")); runOnUiThread(() -> Playing.picture(b)); break;
                    case "music": runOnUiThread(MainActivity.this::music); break;
                    case "save": keep(m.optString("name", "EDX Player file"), new ByteArrayInputStream(Base64.decode(m.getString("data"), Base64.DEFAULT))); break;
                    case "ask-notify": if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 2); break;
                    case "theme": int c = Color.parseColor(m.getString("bg")); boolean light = !m.getBoolean("dark"); runOnUiThread(() -> {
                        box.setBackgroundColor(c);
                        View d = getWindow().getDecorView();
                        int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        d.setSystemUiVisibility(light ? d.getSystemUiVisibility() | f : d.getSystemUiVisibility() & ~f);
                    }); break;
                    default: break;
                }
            } catch (Exception e) { android.util.Log.w("EDXPlayer", "From the page: " + e.getMessage()); }
        }
    }
}
