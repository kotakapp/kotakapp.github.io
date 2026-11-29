var JAVA_MAIN=String.raw`package app.kotak.messenger;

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

  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    getBridge().getWebView().addJavascriptInterface(new Object() {
      @JavascriptInterface public String takeIntent() { String s = pending; pending = ""; return s; }
      @JavascriptInterface public void openAppSettings() { MainActivity.this.runOnUiThread(new Runnable() { public void run() { try { Intent it = new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", Uri.parse("package:" + MainActivity.this.getPackageName())); MainActivity.this.startActivity(it); } catch (Throwable t) { /* ignore */ } } }); }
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
var JAVA_SVC=String.raw`package app.kotak.messenger;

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
      if (MainActivity.foreground) return;
      if ("call".equals(type)) showCall(d); else if ("msg".equals(type)) showMsg(d);
    } catch (Throwable t) { Log.e(TAG, "show failed", t); }
  }

  private static int idOf(String s) { return s == null ? 1 : s.hashCode(); }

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
    String name = d.get("name") != null ? d.get("name") : "KotakApp";
    String text = d.get("body") != null ? d.get("body") : ("video".equals(d.get("kind")) ? "Входящий видеозвонок" : "Входящий звонок");
    Person caller = person(name, d.get("uid") != null ? d.get("uid") : name, avatar(d.get("avatar")));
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
    String sender = d.get("sender") != null ? d.get("sender") : (d.get("title") != null ? d.get("title") : "KotakApp");
    String chat = d.get("chat"); String body = d.get("body") != null ? d.get("body") : "";
    Bitmap av = avatar(d.get("avatar"));
    Person p = person(sender, d.get("uid") != null ? d.get("uid") : sender, av);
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
    NotificationCompat.Builder sum = new NotificationCompat.Builder(this, CH_MSG)
        .setSmallIcon(R.drawable.ic_stat_kotak).setColor(COLOR).setContentTitle("KotakApp")
        .setGroup(GROUP).setGroupSummary(true).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN).setAutoCancel(true);
    NotificationManagerCompat nm = NotificationManagerCompat.from(this);
    if (nm.areNotificationsEnabled()) { nm.notify(id, b.build()); nm.notify(SUMMARY_ID, sum.build()); }
  }
}
`;

// Правит сгенерированный android/: разрешения, версия, иконки, цвета системных панелей, Firebase (если есть).
const fs=require('fs'),path=require('path'),cp=require('child_process');
const root=__dirname,A=path.join(root,'android','app');
const vm=fs.readFileSync(path.join(root,'app.js'),'utf8').match(/APP_VERSION='(\d+)(?:\.(\d+))?(?:\.(\d+))?'/)||[]; const ver=String((+vm[1]||0)*10000+(+vm[2]||0)*100+(+vm[3]||0)||1);
// манифест
const mp=path.join(A,'src/main/AndroidManifest.xml'); let m=fs.readFileSync(mp,'utf8');
const perms=['INTERNET','ACCESS_NETWORK_STATE','CAMERA','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','POST_NOTIFICATIONS','VIBRATE','WAKE_LOCK'];
const add=perms.filter(p=>!m.includes('android.permission.'+p+'"')).map(p=>`    <uses-permission android:name="android.permission.${p}" />`).join('\n');
m=m.replace('</manifest>',add+'\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n</manifest>');
fs.writeFileSync(mp,m);
// версия
const gp=path.join(A,'build.gradle'); let g=fs.readFileSync(gp,'utf8');
g=g.replace(/versionCode \d+/,'versionCode '+ver).replace(/versionName "[^"]*"/,'versionName "'+ver+'.0"'); fs.writeFileSync(gp,g);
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
const jd=path.join(A,'src/main/java/app/kotak/messenger'); fs.mkdirSync(jd,{recursive:true});
fs.writeFileSync(path.join(jd,'MainActivity.java'),JAVA_MAIN); fs.writeFileSync(path.join(jd,'KotakMessagingService.java'),JAVA_SVC);
let m2=fs.readFileSync(mp,'utf8');
if(!m2.includes('xmlns:tools')) m2=m2.replace('<manifest ','<manifest xmlns:tools="http://schemas.android.com/tools" ');
if(!m2.includes('USE_FULL_SCREEN_INTENT')) m2=m2.replace('</manifest>','    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />\n</manifest>');
if(!m2.includes('KotakMessagingService')) m2=m2.replace('</application>','    <service android:name=".KotakMessagingService" android:exported="false"><intent-filter android:priority="100"><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter></service>\n    <service android:name="com.capacitorjs.plugins.pushnotifications.MessagingService" tools:node="remove" />\n</application>');
m2=m2.replace(/android:allowBackup="true"/,'android:allowBackup="false"'); if(!/android:allowBackup=/.test(m2)) m2=m2.replace('<application','<application android:allowBackup="false"');
fs.writeFileSync(mp,m2);
let g2=fs.readFileSync(gp,'utf8');
if(!g2.includes('firebase-messaging')) g2=g2.replace(/dependencies\s*\{/,"dependencies {\n    implementation 'com.google.firebase:firebase-messaging:23.4.1'"); fs.writeFileSync(gp,g2);
// Firebase (push): положи google-services.json в корень репозитория или передай секретом в CI
const gs=path.join(root,'google-services.json'); if(fs.existsSync(gs)) fs.copyFileSync(gs,path.join(A,'google-services.json'));
console.log('android patched, version',ver);
