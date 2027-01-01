package xyz.etworks.edxplayer;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Environment;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** The engine, written in Go: the same one as on computers. Everything in it runs on this phone. */
final class Core {
    static { System.loadLibrary("ep"); }

    private static native byte[] start(byte[] want);
    private static native byte[] wake();
    private static native void link(byte[] link);

    private static byte[] out(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    private static JSONObject in(byte[] b) throws Exception { return new JSONObject(new String(b, StandardCharsets.UTF_8)); }

    /** Opens the engine and gives the address of its page. */
    static synchronized String open(Context c) throws Exception {
        File music = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), down = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        JSONObject r = in(start(out(new JSONObject().put("dir", new File(c.getFilesDir(), "player").getPath()).put("key", Base64.encodeToString(key(c), Base64.NO_WRAP)).put("platform", "android")
            .put("downloads", new File(music, "EDX Player").getPath()).put("credits", new File(down, "EDX Player credits.txt").getPath()).put("temp", c.getCacheDir().getPath()).toString())));
        if (r.has("error")) throw new Exception(r.getString("error"));
        return r.getString("url");
    }
    static String awake() throws Exception { return in(wake()).getString("url"); }
    static void play(String link) { link(out(link)); }

    /** The storage key, itself locked with one that never leaves the phone's Keystore. */
    private static byte[] key(Context c) throws Exception {
        SharedPreferences p = c.getSharedPreferences("key", Context.MODE_PRIVATE);
        KeyStore s = KeyStore.getInstance("AndroidKeyStore");
        s.load(null);
        SecretKey k = (SecretKey) s.getKey("player", null);
        String box = p.getString("box", null), iv = p.getString("iv", null);
        Cipher a = Cipher.getInstance("AES/GCM/NoPadding");
        if (box != null) {
            if (k == null) throw new Exception("this phone's Keystore has lost the key to your saved settings. Clear the app's storage to start again");
            a.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return a.doFinal(Base64.decode(box, Base64.NO_WRAP));
        }
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder("player", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        k = g.generateKey();
        byte[] made = new byte[32];
        new SecureRandom().nextBytes(made);
        a.init(Cipher.ENCRYPT_MODE, k);
        if (!p.edit().putString("box", Base64.encodeToString(a.doFinal(made), Base64.NO_WRAP)).putString("iv", Base64.encodeToString(a.getIV(), Base64.NO_WRAP)).commit()) throw new Exception("the key couldn't be saved");
        return made;
    }
}
