package xyz.etworks.edxplayer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import org.json.JSONObject;

/** Keeps the music going with the screen off, and puts its controls on the lock screen, headphones and watches. */
public final class Playing extends Service {
    private static JSONObject now = new JSONObject();
    private static Bitmap cover;
    private static Playing me;
    private MediaSession session;
    private PowerManager.WakeLock awake;
    private final BroadcastReceiver unplugged = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { MainActivity.tell("pause"); } };

    /** What the page says is playing. */
    static void say(Context c, JSONObject m) {
        now = m;
        if (m.optBoolean("none")) { c.stopService(new Intent(c, Playing.class)); return; }
        if (me != null) { me.show(); return; }
        if (!m.optBoolean("playing")) return;
        try { c.startForegroundService(new Intent(c, Playing.class)); } catch (RuntimeException e) { android.util.Log.w("EDXPlayer", "Not in front: " + e.getMessage()); } // Android only allows it while the app is open
    }
    static void picture(Bitmap b) { cover = b; if (me != null) me.show(); }

    @Override public void onCreate() {
        super.onCreate();
        me = this;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("playing", "What's playing", NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, "EDX Player");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MainActivity.tell("play"); }
            @Override public void onPause() { MainActivity.tell("pause"); }
            @Override public void onStop() { MainActivity.tell("pause"); }
            @Override public void onSkipToNext() { MainActivity.tell("next"); }
            @Override public void onSkipToPrevious() { MainActivity.tell("prev"); }
            @Override public void onSeekTo(long ms) { MainActivity.tell("seek", ms / 1000.0); }
        });
        session.setSessionActivity(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        session.setActive(true);
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "edxplayer:playing");
        awake.setReferenceCounted(false);
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        show();
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && i.getAction() != null) MainActivity.tell(i.getAction());
        show();
        return START_NOT_STICKY;
    }

    private Notification.Action act(int icon, String name, String what) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), name, PendingIntent.getService(this, what.hashCode(), new Intent(this, Playing.class).setAction(what), PendingIntent.FLAG_IMMUTABLE)).build();
    }

    private void show() {
        boolean on = now.optBoolean("playing");
        double long_ = now.optDouble("dur", 0);
        MediaMetadata.Builder m = new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, now.optString("title")).putString(MediaMetadata.METADATA_KEY_ARTIST, now.optString("artist")).putString(MediaMetadata.METADATA_KEY_ALBUM, now.optString("album"));
        if (long_ > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (long_ * 1000));
        if (cover != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover);
        session.setMetadata(m.build());
        session.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | (long_ > 0 ? PlaybackState.ACTION_SEEK_TO : 0))
            .setState(on ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (now.optDouble("pos", 0) * 1000), on ? (float) now.optDouble("rate", 1) : 0).build());
        Notification n = new Notification.Builder(this, "playing").setSmallIcon(R.drawable.note).setColor(0xffc46b78).setContentTitle(now.optString("title")).setContentText(now.optString("artist")).setLargeIcon(cover).setShowWhen(false).setOngoing(on).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
            .addAction(act(android.R.drawable.ic_media_previous, "Previous", "prev")).addAction(on ? act(android.R.drawable.ic_media_pause, "Pause", "pause") : act(android.R.drawable.ic_media_play, "Play", "play")).addAction(act(android.R.drawable.ic_media_next, "Next", "next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n);
        if (on) awake.acquire(6 * 3600 * 1000L); else if (awake.isHeld()) awake.release();
    }

    @Override public void onTaskRemoved(Intent i) { MainActivity.tell("pause"); stopSelf(); } // swiped away
    @Override public void onDestroy() {
        me = null;
        unregisterReceiver(unplugged);
        if (awake.isHeld()) awake.release();
        session.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
