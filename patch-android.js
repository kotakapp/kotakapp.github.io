var JAVA_MAIN=String.raw`package app.sphera.messenger;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
  static volatile boolean foreground = false;
  static volatile String pending = "";
  static volatile String shared = "";
  static volatile MainActivity self;
  static void musicCmd(final String cmd) {
    final MainActivity a = self;
    if (a == null || !cmd.matches("[a-z]+")) return;
    a.runOnUiThread(() -> a.getBridge().getWebView().evaluateJavascript("window.sphMusic&&sphMusic('" + cmd + "')", null));
  }
  volatile float sat = 0, sab = 0;

  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    self = this;
    android.view.Window win = getWindow();
    win.getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    win.setStatusBarColor(0); win.setNavigationBarColor(0);
    if (Build.VERSION.SDK_INT >= 29) { win.setNavigationBarContrastEnforced(false); win.setStatusBarContrastEnforced(false); }
    findViewById(android.R.id.content).setOnApplyWindowInsetsListener(new android.view.View.OnApplyWindowInsetsListener() {
      public android.view.WindowInsets onApplyWindowInsets(android.view.View v, android.view.WindowInsets in) {
        int bottom = in.getSystemWindowInsetBottom(); boolean kb = bottom > in.getStableInsetBottom();
        float d = getResources().getDisplayMetrics().density;
        sat = in.getSystemWindowInsetTop() / d; sab = kb ? 0 : bottom / d;
        v.setPadding(in.getSystemWindowInsetLeft(), 0, in.getSystemWindowInsetRight(), kb ? bottom : 0);
        getBridge().getWebView().evaluateJavascript("window.spheraInsets&&spheraInsets(" + sat + "," + sab + ")", null);
        return in.consumeSystemWindowInsets();
      }
    });
    getBridge().getWebView().setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface public String takeShare() { String s = shared; shared = ""; return s; }
      @JavascriptInterface public void music(final String title, final String artist, final boolean playing) { MainActivity.this.runOnUiThread(() -> KotakMusicService.show(MainActivity.this, title, artist, playing)); }
      @JavascriptInterface public void musicStop() { MainActivity.this.runOnUiThread(() -> MainActivity.this.stopService(new Intent(MainActivity.this, KotakMusicService.class))); }
      @JavascriptInterface public String takeIntent() { String s = pending; pending = ""; return s; }
      @JavascriptInterface public void openAppSettings() { MainActivity.this.runOnUiThread(new Runnable() { public void run() { try { Intent it = new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", Uri.parse("package:" + MainActivity.this.getPackageName())); MainActivity.this.startActivity(it); } catch (Throwable t) { /* ignore */ } } }); }
      @JavascriptInterface public void saveSession(String url, String key, String tok, String uid) { MainActivity.this.getSharedPreferences("kotak_sess", 0).edit().putString("url", url).putString("key", key).putString("tok", tok).putString("uid", uid).apply(); }
      @JavascriptInterface public void bars(final String color) { MainActivity.this.runOnUiThread(new Runnable() { public void run() { try {
        int c = android.graphics.Color.parseColor(color);
        android.view.Window w = MainActivity.this.getWindow();
        w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(c));
        boolean light = android.graphics.Color.red(c) * 0.299 + android.graphics.Color.green(c) * 0.587 + android.graphics.Color.blue(c) * 0.114 > 150;
        int mask = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        int f = w.getDecorView().getSystemUiVisibility();
        w.getDecorView().setSystemUiVisibility(light ? (f | mask) : (f & ~mask));
      } catch (Throwable t) {} } }); }
      @JavascriptInterface public String insets() { return sat + "," + sab; }
      @JavascriptInterface public void cancelConv(String conv) { if (conv != null) KotakMessagingService.clear(MainActivity.this, conv); }
      @JavascriptInterface public String takeOutbox() { SharedPreferences sp = MainActivity.this.getSharedPreferences("kotak_sess", 0); String o = sp.getString("outbox", ""); if (o.length() > 0) sp.edit().remove("outbox").apply(); return o; }
      @JavascriptInterface public void secure(final boolean on) { MainActivity.this.runOnUiThread(new Runnable() { public void run() { if (on) MainActivity.this.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); else MainActivity.this.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE); } }); }
    }, "KotakNative");
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
      try { requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 4711); } catch (Throwable t) { /* ignore */ }
    }
    handle(getIntent());
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); handle(i); }

  @Override public void onResume() {
    super.onResume(); foreground = true;
    // Фоновые уведомления: один раз просим не ограничивать приложение батареей
    try {
      SharedPreferences sp2 = getSharedPreferences("kotak", 0);
      android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
      if (Build.VERSION.SDK_INT >= 23 && sp2.getBoolean("fsi_asked", Build.VERSION.SDK_INT < 34) && !pm.isIgnoringBatteryOptimizations(getPackageName()) && !sp2.getBoolean("bat_asked", false)) {
        sp2.edit().putBoolean("bat_asked", true).apply();
        startActivity(new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", Uri.parse("package:" + getPackageName())));
      }
    } catch (Throwable t) { /* ignore */ }
    // Android 14+: полноэкранный экран звонка требует отдельного разрешения. Спрашиваем один раз.
    if (Build.VERSION.SDK_INT >= 34) {
      try {
        NotificationManager nm = getSystemService(NotificationManager.class);
        SharedPreferences sp = getSharedPreferences("kotak", 0);
        if (!nm.canUseFullScreenIntent() && !sp.getBoolean("fsi_asked", false)) {
          sp.edit().putBoolean("fsi_asked", true).apply();
          startActivity(new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", Uri.parse("package:" + getPackageName())));
        }
      } catch (Throwable t) { /* ignore */ }
    }
  }

  @Override public void onPause() { super.onPause(); foreground = false; }

  @Override public void onDestroy() {
    if (self == this) { self = null; stopService(new Intent(this, KotakMusicService.class)); }
    super.onDestroy();
  }

  // файлы и текст из меню «Поделиться»: только content://, копия во временной папке
  @SuppressWarnings("deprecation")
  private void takeShared(Intent i) {
    final java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
    if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
      java.util.ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
      if (l != null) uris.addAll(l);
    } else {
      Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
      if (u != null) uris.add(u);
    }
    final CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
    new Thread(() -> {
      try {
        java.io.File dir = new java.io.File(getCacheDir(), "share");
        dir.mkdirs();
        java.io.File[] old = dir.listFiles();
        if (old != null) for (java.io.File f : old) f.delete();
        org.json.JSONArray arr = new org.json.JSONArray();
        for (int n = 0; n < uris.size() && n < 10; n++) {
          Uri u = uris.get(n);
          if (u == null || !"content".equals(u.getScheme())) continue;
          try {
            String name = "file";
            try (android.database.Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null)) {
              if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            }
            java.io.File out = new java.io.File(dir, System.currentTimeMillis() + "_" + n);
            long total = 0;
            try (java.io.InputStream in = getContentResolver().openInputStream(u); java.io.OutputStream os = new java.io.FileOutputStream(out)) {
              byte[] buf = new byte[65536];
              int r;
              while ((r = in.read(buf)) > 0) {
                total += r;
                if (total > 50L * 1024 * 1024) break;
                os.write(buf, 0, r);
              }
            }
            if (total > 50L * 1024 * 1024) { out.delete(); continue; }
            String type = getContentResolver().getType(u);
            arr.put(new JSONObject().put("path", out.getAbsolutePath()).put("name", name).put("type", type == null ? "" : type));
          } catch (Exception e) { /* пропускаем файл */ }
        }
        shared = new JSONObject().put("text", text == null ? "" : text.toString()).put("files", arr).toString();
        runOnUiThread(() -> getBridge().getWebView().postDelayed(() -> getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new Event('kotak-intent'))", null), 400));
      } catch (Exception e) { /* ignore */ }
    }).start();
  }

  @Override public void onStop() {
    super.onStop(); foreground = false;
    // после звонка не держим экран включённым и не показываемся поверх блокировки
    try {
      getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(false); setTurnScreenOn(false); }
      else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    } catch (Throwable t) { /* ignore */ }
  }

  @SuppressWarnings("deprecation")
  private void handle(Intent i) {
    if (i != null && (Intent.ACTION_SEND.equals(i.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(i.getAction()))) {
      if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) takeShared(i);
      i.setAction(Intent.ACTION_MAIN);
      return;
    }
    if (i == null || !i.hasExtra("kotak_type")) return;
    try {
      String type = i.getStringExtra("kotak_type");
      JSONObject o = new JSONObject();
      o.put("type", type).put("action", i.getStringExtra("kotak_action"));
      for (String k : new String[]{"cid", "uid", "kind", "name", "conv"}) o.put(k, i.getStringExtra("kotak_" + k));
      pending = o.toString();
      if ("call".equals(type)) {
        String cid = i.getStringExtra("kotak_cid");
        if (cid != null) NotificationManagerCompat.from(this).cancel(cid.hashCode());
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      } else if ("msg".equals(type)) {
        String conv = i.getStringExtra("kotak_conv");
        if (conv != null) NotificationManagerCompat.from(this).cancel(conv.hashCode());
      }
      for (String k : new String[]{"kotak_type", "kotak_action"}) i.removeExtra(k);
      getBridge().getWebView().postDelayed(() -> getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new Event('kotak-intent'))", null), 400);
    } catch (Exception e) { /* ignore */ }
  }
}
`;
var JAVA_MUSIC=String.raw`package app.sphera.messenger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

// музыка в фоне: держит приложение живым и показывает кнопки в шторке
public class KotakMusicService extends Service {
  private static final String CH = "sphera_music";
  private static KotakMusicService running;
  private static String title = "SPHERA", artist = "";
  private static boolean playing = false;
  private MediaSession session;

  static void show(Context c, String t, String a, boolean p) {
    title = t; artist = a; playing = p;
    try {
      if (running != null) { running.update(); return; }
      if (!p) return;
      Intent i = new Intent(c, KotakMusicService.class);
      if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    } catch (Throwable e) { /* ignore */ }
  }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public void onCreate() {
    super.onCreate();
    running = this;
    if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CH, "Музыка", NotificationManager.IMPORTANCE_LOW));
    session = new MediaSession(this, "sphera");
    session.setCallback(new MediaSession.Callback() {
      @Override public void onPlay() { MainActivity.musicCmd("play"); }
      @Override public void onPause() { MainActivity.musicCmd("pause"); }
      @Override public void onSkipToNext() { MainActivity.musicCmd("next"); }
      @Override public void onSkipToPrevious() { MainActivity.musicCmd("prev"); }
      @Override public void onStop() { MainActivity.musicCmd("stop"); }
    });
    session.setActive(true);
  }

  @Override public int onStartCommand(Intent i, int flags, int startId) {
    String act = i == null ? null : i.getStringExtra("act");
    update();
    if (act != null) MainActivity.musicCmd(act);
    return START_NOT_STICKY;
  }

  private Notification.Action button(int icon, String label, String act, int req) {
    Intent i = new Intent(this, KotakMusicService.class).putExtra("act", act);
    PendingIntent p = PendingIntent.getService(this, req, i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    return new Notification.Action.Builder(icon, label, p).build();
  }

  @SuppressWarnings("deprecation")
  private void update() {
    session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title).putString(MediaMetadata.METADATA_KEY_ARTIST, artist).build());
    session.setPlaybackState(new PlaybackState.Builder()
        .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
        .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build());
    Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
    PendingIntent open = PendingIntent.getActivity(this, 90, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    b.setSmallIcon(R.drawable.ic_stat_kotak).setContentTitle(title).setContentText(artist).setContentIntent(open)
        .setOnlyAlertOnce(true).setOngoing(playing).setVisibility(Notification.VISIBILITY_PUBLIC)
        .addAction(button(android.R.drawable.ic_media_previous, "Назад", "prev", 91))
        .addAction(button(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Пауза" : "Играть", "toggle", 92))
        .addAction(button(android.R.drawable.ic_media_next, "Дальше", "next", 93))
        .addAction(button(android.R.drawable.ic_menu_close_clear_cancel, "Выключить", "stop", 94))
        .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
    startForeground(7701, b.build());
  }

  @Override public void onTaskRemoved(Intent i) { stopSelf(); }

  @Override public void onDestroy() {
    running = null;
    if (session != null) session.release();
    super.onDestroy();
  }
}
`;
var JAVA_SVC=String.raw`package app.sphera.messenger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.graphics.drawable.IconCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/** Принимает data-push: call / call_end / msg. Если приложение на экране - ничего не делает (JS сам получает всё по Realtime). */
public class KotakMessagingService extends FirebaseMessagingService {
  static final String CH_CALLS = "calls_v2", CH_MSG = "messages_v2", GROUP = "kotak_msgs";
  static final int COLOR = 0xFF168BFF, SUMMARY_ID = 77;
  static final String TAG = "KotakPush";

  @Override public void onNewToken(String token) { /* токен отправляет JS при запуске (register) */ }

  @Override public void onMessageReceived(RemoteMessage m) {
    Map<String, String> d = m.getData();
    String type = d.get("type");
    Log.d(TAG, "push type=" + type + " fg=" + MainActivity.foreground);
    if (type == null) return;
    try {
      channels();
      if ("call_end".equals(type)) { NotificationManagerCompat.from(this).cancel(idOf(d.get("cid"))); return; }
      if ("read".equals(type)) { clear(this, d.get("conv")); return; }
      if ("msg".equals(type)) delivered();
      if (MainActivity.foreground) return;
      if ("call".equals(type)) showCall(d); else if ("msg".equals(type)) showMsg(d);
    } catch (Throwable t) { Log.e(TAG, "show failed", t); }
  }

  /** Уведомление дошло: отметить «доставлено», даже если приложение закрыто. */
  private void delivered() {
    try {
      android.content.SharedPreferences sp = getSharedPreferences("kotak_sess", 0);
      String url = sp.getString("url", ""), key = sp.getString("key", ""), tok = sp.getString("tok", "");
      if (url.length() > 0 && tok.length() > 0) KotakActionReceiver.post(url + "/rest/v1/rpc/mark_delivered", key, tok, "{}");
    } catch (Throwable t) { Log.e(TAG, "delivered failed", t); }
  }

  private static int idOf(String s) { return s == null ? 1 : s.hashCode(); }

  /** Снять уведомление чата (прочитано); если больше нет сообщений - убрать и сводку. */
  static void clear(android.content.Context c, String conv) {
    try {
      NotificationManagerCompat nm = NotificationManagerCompat.from(c); int id = idOf(conv); nm.cancel(id);
      if (Build.VERSION.SDK_INT >= 23) {
        int left = 0;
        for (StatusBarNotification sn : c.getSystemService(NotificationManager.class).getActiveNotifications())
          if (sn.getId() != SUMMARY_ID && sn.getId() != id && GROUP.equals(sn.getNotification().getGroup())) left++;
        if (left == 0) nm.cancel(SUMMARY_ID);
      }
    } catch (Throwable t) { /* ignore */ }
  }

  private PendingIntent bc(String action, String conv, int req, boolean mutable) {
    Intent i = new Intent(this, KotakActionReceiver.class).setAction(action).putExtra("conv", conv);
    int fl = PendingIntent.FLAG_UPDATE_CURRENT | (mutable ? (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0) : (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    return PendingIntent.getBroadcast(this, req, i, fl);
  }

  private void channels() {
    if (Build.VERSION.SDK_INT < 26) return;
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.deleteNotificationChannel("calls_v1"); nm.deleteNotificationChannel("messages_v1");
    if (nm.getNotificationChannel(CH_CALLS) == null) {
      NotificationChannel c = new NotificationChannel(CH_CALLS, "Звонки", NotificationManager.IMPORTANCE_HIGH);
      Uri ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
      c.setSound(ring, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
      c.enableVibration(true); c.setVibrationPattern(new long[]{0, 700, 500, 700, 500});
      c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
      nm.createNotificationChannel(c);
    }
    if (nm.getNotificationChannel(CH_MSG) == null) {
      NotificationChannel c = new NotificationChannel(CH_MSG, "Сообщения", NotificationManager.IMPORTANCE_HIGH);
      c.enableVibration(true); c.setShowBadge(true); c.setLightColor(COLOR);
      nm.createNotificationChannel(c);
    }
  }

  private PendingIntent open(Map<String, String> d, String action, int req) {
    Intent i = new Intent(this, MainActivity.class).setAction("kotak." + action + "." + req)
        .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    i.putExtra("kotak_type", d.get("type")).putExtra("kotak_action", action);
    for (String k : new String[]{"cid", "uid", "kind", "name", "conv"}) if (d.get(k) != null) i.putExtra("kotak_" + k, d.get(k));
    return PendingIntent.getActivity(this, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  /** Аватар по https-ссылке, круглый. null если нет/не скачался. */
  private Bitmap avatar(String url) {
    if (url == null || !url.startsWith("https://")) return null;
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
      c.setConnectTimeout(3000); c.setReadTimeout(4000);
      InputStream in = c.getInputStream();
      Bitmap src = BitmapFactory.decodeStream(in); in.close();
      if (src == null) return null;
      int s = Math.min(src.getWidth(), src.getHeight()), x = (src.getWidth() - s) / 2, y = (src.getHeight() - s) / 2;
      Bitmap sq = Bitmap.createScaledBitmap(Bitmap.createBitmap(src, x, y, s, s), 128, 128, true);
      Bitmap o = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888);
      Canvas cv = new Canvas(o); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
      cv.drawCircle(64, 64, 64, p); p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN)); cv.drawBitmap(sq, 0, 0, p);
      return o;
    } catch (Throwable t) { return null; }
  }

  private Person person(String name, String key, Bitmap av) {
    Person.Builder pb = new Person.Builder().setName(name).setKey(key).setImportant(true);
    if (av != null) pb.setIcon(IconCompat.createWithBitmap(av));
    return pb.build();
  }

  private void showCall(Map<String, String> d) {
    int id = idOf(d.get("cid"));
    String name = d.get("name") != null ? d.get("name") : "SPHERA";
    String text = d.get("body") != null ? d.get("body") : ("video".equals(d.get("kind")) ? "Входящий видеозвонок" : "Входящий звонок");
    Person caller = person(name, d.get("uid") != null ? d.get("uid") : (d.get("from") != null ? d.get("from") : name), avatar(d.get("avatar")));
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH_CALLS)
        .setSmallIcon(R.drawable.ic_stat_kotak).setColor(COLOR)
        .setContentTitle(name).setContentText(text)
        .setPriority(NotificationCompat.PRIORITY_MAX).setCategory(NotificationCompat.CATEGORY_CALL)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setOngoing(true).setAutoCancel(false).setTimeoutAfter(45000)
        .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
        .setContentIntent(open(d, "open", id))
        .setFullScreenIntent(open(d, "open", id + 1), true)
        .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, open(d, "decline", id + 2), open(d, "accept", id + 3)));
    Notification n = b.build();
    n.flags |= Notification.FLAG_INSISTENT; // рингтон повторяется до ответа/таймаута
    NotificationManagerCompat nm = NotificationManagerCompat.from(this);
    Log.d(TAG, "showCall enabled=" + nm.areNotificationsEnabled());
    if (nm.areNotificationsEnabled()) nm.notify(id, n);
  }

  private void showMsg(Map<String, String> d) {
    String conv = d.get("conv"); int id = idOf(conv);
    String sender = d.get("sender") != null ? d.get("sender") : (d.get("title") != null ? d.get("title") : "SPHERA");
    String chat = d.get("chat"); String body = d.get("body") != null ? d.get("body") : "";
    Bitmap av = avatar(d.get("avatar"));
    Person p = person(sender, d.get("uid") != null ? d.get("uid") : (d.get("from") != null ? d.get("from") : sender), av);
    NotificationCompat.MessagingStyle style = null;
    if (Build.VERSION.SDK_INT >= 23) {
      try {
        for (StatusBarNotification sn : getSystemService(NotificationManager.class).getActiveNotifications())
          if (sn.getId() == id) { style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(sn.getNotification()); break; }
      } catch (Throwable t) { style = null; }
    }
    if (style == null) style = new NotificationCompat.MessagingStyle(new Person.Builder().setName("Вы").build());
    if (chat != null && chat.length() > 0) { style.setConversationTitle(chat); style.setGroupConversation(true); }
    style.addMessage(body, System.currentTimeMillis(), p);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH_MSG)
        .setSmallIcon(R.drawable.ic_stat_kotak).setColor(COLOR)
        .setStyle(style).setContentTitle(sender).setContentText(body)
        .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setGroup(GROUP).setAutoCancel(true).setDefaults(NotificationCompat.DEFAULT_ALL)
        .setContentIntent(open(d, "open", id));
    if (av != null) b.setLargeIcon(av);
    if (conv != null) {
      RemoteInput ri = new RemoteInput.Builder("kotak_reply").setLabel("Сообщение").build();
      b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_kotak, "Ответить", bc("kotak.REPLY", conv, id + 10, true))
          .addRemoteInput(ri).setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).setAllowGeneratedReplies(true).build());
      b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_kotak, "Пометить прочитанным", bc("kotak.READ", conv, id + 11, false))
          .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build());
    }
    NotificationCompat.Builder sum = new NotificationCompat.Builder(this, CH_MSG)
        .setSmallIcon(R.drawable.ic_stat_kotak).setColor(COLOR).setContentTitle("SPHERA")
        .setGroup(GROUP).setGroupSummary(true).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN).setAutoCancel(true);
    NotificationManagerCompat nm = NotificationManagerCompat.from(this);
    if (nm.areNotificationsEnabled()) { nm.notify(id, b.build()); nm.notify(SUMMARY_ID, sum.build()); }
  }
}
`;

var JAVA_RCV=String.raw`package app.sphera.messenger;

import android.app.Notification;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONObject;

/** Кнопки уведомления: ответить и пометить прочитанным (без открытия приложения). */
public class KotakActionReceiver extends BroadcastReceiver {
  @Override public void onReceive(final Context ctx, final Intent i) {
    final String act = i.getAction(), conv = i.getStringExtra("conv");
    if (conv == null || act == null) return;
    String t = null; Bundle r = RemoteInput.getResultsFromIntent(i);
    if (r != null && r.getCharSequence("kotak_reply") != null) t = r.getCharSequence("kotak_reply").toString().trim();
    final String text = t;
    final PendingResult pr = goAsync();
    new Thread(new Runnable() { public void run() { try { work(ctx, act, conv, text); } catch (Throwable e) { /* ignore */ } finally { pr.finish(); } } }).start();
  }

  static boolean post(String url, String key, String tok, String body) {
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
      c.setRequestMethod("POST"); c.setConnectTimeout(8000); c.setReadTimeout(10000); c.setDoOutput(true);
      c.setRequestProperty("apikey", key); c.setRequestProperty("Authorization", "Bearer " + tok);
      c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Prefer", "return=minimal");
      OutputStream o = c.getOutputStream(); o.write(body.getBytes("UTF-8")); o.close();
      int code = c.getResponseCode(); return code >= 200 && code < 300;
    } catch (Throwable e) { return false; }
  }

  static void work(Context ctx, String act, String conv, String text) throws Exception {
    SharedPreferences sp = ctx.getSharedPreferences("kotak_sess", 0);
    String url = sp.getString("url", ""), key = sp.getString("key", ""), tok = sp.getString("tok", ""), uid = sp.getString("uid", "");
    boolean have = url.length() > 0 && tok.length() > 0, ok = false;
    String rpc = have ? post(url + "/rest/v1/rpc/mark_conversation_read", key, tok, new JSONObject().put("conv", conv).toString()) + "" : "";
    if ("kotak.REPLY".equals(act) && text != null && text.length() > 0) {
      if (have) ok = post(url + "/rest/v1/messages", key, tok, new JSONObject().put("conversation_id", conv).put("sender_id", uid).put("content", text).put("message_type", "text").toString());
      if (!ok) { // токен устарел или нет сети: отправит приложение при следующем открытии
        JSONArray a = new JSONArray(); try { a = new JSONArray(sp.getString("outbox", "[]")); } catch (Throwable e) { /* ignore */ }
        a.put(new JSONObject().put("conv", conv).put("text", text).put("uid", uid)); sp.edit().putString("outbox", a.toString()).apply();
      }
    }
    KotakMessagingService.clear(ctx, conv);
    if ("kotak.REPLY".equals(act) && !ok && text != null && text.length() > 0) {
      Notification n = new NotificationCompat.Builder(ctx, KotakMessagingService.CH_MSG).setSmallIcon(R.drawable.ic_stat_kotak).setColor(KotakMessagingService.COLOR)
          .setContentTitle("SPHERA").setContentText("Ответ отправится, когда откроете приложение").setAutoCancel(true).setTimeoutAfter(8000).build();
      if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) NotificationManagerCompat.from(ctx).notify(conv.hashCode() + 12, n);
    }
  }
}
`;

// Правит сгенерированный android/: разрешения, версия, иконки, цвета системных панелей, Firebase (если есть).
const fs=require('fs'),path=require('path'),cp=require('child_process');
const root=__dirname,A=path.join(root,'android','app');
const vm=fs.readFileSync(path.join(root,'app.js'),'utf8').match(/APP_VERSION='(\d+)(?:\.(\d+))?(?:\.(\d+))?'/)||[]; const ver=String((+vm[1]||0)*10000+(+vm[2]||0)*100+(+vm[3]||0)||1);
// манифест
const mp=path.join(A,'src/main/AndroidManifest.xml'); let m=fs.readFileSync(mp,'utf8');
const perms=['INTERNET','ACCESS_NETWORK_STATE','CAMERA','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','POST_NOTIFICATIONS','VIBRATE','WAKE_LOCK','REQUEST_IGNORE_BATTERY_OPTIMIZATIONS','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK'];
const add=perms.filter(p=>!m.includes('android.permission.'+p+'"')).map(p=>`    <uses-permission android:name="android.permission.${p}" />`).join('\n');
m=m.replace('</manifest>',add+'\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n</manifest>');
fs.writeFileSync(mp,m);
// версия
const gp=path.join(A,'build.gradle'); let g=fs.readFileSync(gp,'utf8');
const vstr=(fs.readFileSync(path.join(root,'app.js'),'utf8').match(/APP_VERSION='([^']+)'/)||[])[1]||'1.0.0';
g=g.replace(/versionCode \d+/,'versionCode '+ver).replace(/versionName "[^"]*"/,'versionName "'+vstr+'"');
// подпись: релизный APK подписывается в GitHub Actions ключом из Secrets (в коде ключей и паролей нет)
fs.writeFileSync(gp,g);
// цвета статус-бара/навигации
const sp=path.join(A,'src/main/res/values/styles.xml'); let s=fs.readFileSync(sp,'utf8');
s=s.replace(/(<style name="AppTheme\.NoActionBar"[^>]*>)/,'$1\n        <item name="android:statusBarColor">#050914</item>\n        <item name="android:navigationBarColor">#050914</item>\n        <item name="android:windowBackground">#050914</item>'); fs.writeFileSync(sp,s);
// иконки: адаптивная (полный фон + передний план без белых полей), старая квадратная, значок уведомлений
const res=path.join(A,'src/main/res');
function rs(src,dst,px){ fs.mkdirSync(path.dirname(dst),{recursive:true}); let ok=false;
  for(const bin of ['magick','convert']){ if(ok) break; try{ cp.execFileSync(bin,[path.join(root,src),'-resize',px+'x'+px,dst],{stdio:'ignore'}); ok=true; }catch(e){} }
  if(!ok) fs.copyFileSync(path.join(root,src),dst); }
fs.rmSync(path.join(res,'mipmap-anydpi-v26'),{recursive:true,force:true});
const legacy={mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192}, fgs={mdpi:108,hdpi:162,xhdpi:216,xxhdpi:324,xxxhdpi:432}, stat={mdpi:24,hdpi:36,xhdpi:48,xxhdpi:72,xxxhdpi:96};
for(const d of Object.keys(legacy)){ const dir=path.join(res,'mipmap-'+d);
  rs('icon-512.png',path.join(dir,'ic_launcher.png'),legacy[d]); rs('icon-512.png',path.join(dir,'ic_launcher_round.png'),legacy[d]);
  rs('kotak-icon-fg.png',path.join(dir,'kotak_fg.png'),fgs[d]);
  rs('kotak-stat.png',path.join(res,'drawable-'+d,'ic_stat_kotak.png'),stat[d]); }
fs.mkdirSync(path.join(res,'mipmap-anydpi-v26'),{recursive:true});
const AD='<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@color/kotak_icon_bg"/>\n  <foreground android:drawable="@mipmap/kotak_fg"/>\n</adaptive-icon>\n';
fs.writeFileSync(path.join(res,'mipmap-anydpi-v26/ic_launcher.xml'),AD); fs.writeFileSync(path.join(res,'mipmap-anydpi-v26/ic_launcher_round.xml'),AD);
fs.writeFileSync(path.join(res,'values/kotak_icon.xml'),'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="kotak_icon_bg">#00030A</color>\n</resources>\n');

// ---- v27: нативные push (звонок на экране блокировки, сообщения) ----
const jd=path.join(A,'src/main/java/app/sphera/messenger'); fs.mkdirSync(jd,{recursive:true});
fs.writeFileSync(path.join(jd,'MainActivity.java'),JAVA_MAIN); fs.writeFileSync(path.join(jd,'KotakMusicService.java'),JAVA_MUSIC); fs.writeFileSync(path.join(jd,'KotakMessagingService.java'),JAVA_SVC); fs.writeFileSync(path.join(jd,'KotakActionReceiver.java'),JAVA_RCV);
let m2=fs.readFileSync(mp,'utf8');
if(!m2.includes('xmlns:tools')) m2=m2.replace('<manifest ','<manifest xmlns:tools="http://schemas.android.com/tools" ');
if(!m2.includes('USE_FULL_SCREEN_INTENT')) m2=m2.replace('</manifest>','    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />\n</manifest>');
if(!m2.includes('KotakActionReceiver')) m2=m2.replace('</application>','    <receiver android:name=".KotakActionReceiver" android:exported="false" />\n</application>');
if(!m2.includes('KotakMessagingService')) m2=m2.replace('</application>','    <service android:name=".KotakMessagingService" android:exported="false"><intent-filter android:priority="100"><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter></service>\n    <service android:name="com.capacitorjs.plugins.pushnotifications.MessagingService" tools:node="remove" />\n</application>');
if(!m2.includes('KotakMusicService')) m2=m2.replace('</application>','    <service android:name=".KotakMusicService" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n</application>');
if(!m2.includes('android.intent.action.SEND')){ const types=['text/plain','image/*','video/*','audio/*'].map(t=>'<data android:mimeType="'+t+'" />').join('');
  m2=m2.replace('</activity>',['SEND','SEND_MULTIPLE'].map(a=>'    <intent-filter><action android:name="android.intent.action.'+a+'" /><category android:name="android.intent.category.DEFAULT" />'+types+'</intent-filter>\n').join('')+'        </activity>'); }
m2=m2.replace(/android:allowBackup="true"/,'android:allowBackup="false"'); if(!/android:allowBackup=/.test(m2)) m2=m2.replace('<application','<application android:allowBackup="false"');
fs.writeFileSync(mp,m2);
let g2=fs.readFileSync(gp,'utf8');
if(!g2.includes('firebase-messaging')) g2=g2.replace(/dependencies\s*\{/,"dependencies {\n    implementation 'com.google.firebase:firebase-messaging:23.4.1'"); fs.writeFileSync(gp,g2);
// Firebase (push): положи google-services.json в корень репозитория или передай секретом в CI
const gs=path.join(root,'google-services.json'); if(fs.existsSync(gs)) fs.copyFileSync(gs,path.join(A,'google-services.json'));
console.log('android patched, version',ver);
