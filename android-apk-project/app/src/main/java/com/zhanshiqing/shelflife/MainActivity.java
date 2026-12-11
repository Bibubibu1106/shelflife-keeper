package com.zhanshiqing.shelflife;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.ActionMode;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQ = 2001;
    private static final int CAMERA_PERM_REQ = 2002;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermRequest;
    private long suppressActionModeUntil = 0L;
    private int insetTopDp = 0;
    private int insetBotDp = 0;
    private int kbHeightDp = 0;

    @Override
    public void onActionModeStarted(ActionMode mode) {
        if (System.currentTimeMillis() < suppressActionModeUntil && mode != null) {
            mode.finish();
            return;
        }
        super.onActionModeStarted(mode);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setupEdgeToEdge(false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERM_REQ);
            }
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F0FDFA"));
        setContentView(webView);

        webView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                float density = getResources().getDisplayMetrics().density;
                if (density <= 0f) density = 1f;
                int newTopDp = Math.round(insets.getSystemWindowInsetTop() / density);
                int rawBotDp = Math.round(insets.getSystemWindowInsetBottom() / density);
                int newBotDp = insetBotDp;
                int newKbDp = 0;
                if (rawBotDp <= 64) {
                    newBotDp = rawBotDp;
                    newKbDp = 0;
                } else {
                    newKbDp = Math.max(0, rawBotDp - insetBotDp);
                }
                if (newTopDp != insetTopDp || newBotDp != insetBotDp || newKbDp != kbHeightDp) {
                    insetTopDp = newTopDp;
                    insetBotDp = newBotDp;
                    kbHeightDp = newKbDp;
                    injectSafeInsets();
                }
                return insets;
            }
        });

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setTextZoom(100);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectSafeInsets();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                                request.grant(request.getResources());
                            } else {
                                pendingWebPermRequest = request;
                                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERM_REQ);
                            }
                        } else {
                            request.grant(request.getResources());
                        }
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择物品照片或备份文件"), FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.loadUrl("file:///android_asset/index.html");
        registerModernBackDispatcher();
    }

    private void registerModernBackDispatcher() {
        if (Build.VERSION.SDK_INT >= 33) {
            try {
                Method getDispatcher = Activity.class.getMethod("getOnBackInvokedDispatcher");
                Object dispatcher = getDispatcher.invoke(this);
                Class<?> cbInterface = Class.forName("android.window.OnBackInvokedCallback");
                Object callback = Proxy.newProxyInstance(
                    cbInterface.getClassLoader(),
                    new Class<?>[]{cbInterface},
                    new InvocationHandler() {
                        @Override
                        public Object invoke(Object proxy, Method method, Object[] args) {
                            if ("onBackInvoked".equals(method.getName())) {
                                runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        handleUnifiedBack();
                                    }
                                });
                            }
                            return null;
                        }
                    }
                );
                Method registerMethod = dispatcher.getClass().getMethod("registerOnBackInvokedCallback", int.class, cbInterface);
                registerMethod.invoke(dispatcher, 0, callback);
            } catch ( Throwable ignored ) {}
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERM_REQ) {
            boolean granted = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPermRequest != null) {
                if (granted) {
                    pendingWebPermRequest.grant(pendingWebPermRequest.getResources());
                } else {
                    pendingWebPermRequest.deny();
                }
                pendingWebPermRequest = null;
            }
            if (granted && webView != null) {
                webView.evaluateJavascript("if(window.ShelfLifeApp)window.ShelfLifeApp.switchTab('camera');", null);
            }
        }
    }

    private void injectSafeInsets() {
        if (webView == null) return;
        final boolean isKbOpen = kbHeightDp > 48;
        final String js = "document.documentElement.style.setProperty('--safe-top','" + insetTopDp + "px');"
            + "document.documentElement.style.setProperty('--safe-bot','" + insetBotDp + "px');"
            + "document.documentElement.style.setProperty('--kb-height','" + kbHeightDp + "px');"
            + "if(document.body){document.body.classList.toggle('kb-open'," + (isKbOpen ? "true" : "false") + ");}";
        webView.post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void setupEdgeToEdge(final boolean isDark) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Window window = getWindow();
                int bg = Color.parseColor(isDark ? "#07191E" : "#F0FDFA");
                window.getDecorView().setBackgroundColor(bg);
                if (webView != null) webView.setBackgroundColor(bg);

                if (Build.VERSION.SDK_INT >= 30) {
                    window.setDecorFitsSystemWindows(false);
                }
                int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
                if (!isDark && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                }
                window.getDecorView().setSystemUiVisibility(flags);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    window.setStatusBarColor(Color.TRANSPARENT);
                    window.setNavigationBarColor(Color.TRANSPARENT);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.setNavigationBarContrastEnforced(false);
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && event.getRepeatCount() == 0) {
            handleUnifiedBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        handleUnifiedBack();
    }

    private void handleUnifiedBack() {
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){if(window.ShelfLifeApp&&window.ShelfLifeApp.handleBackGesture){return window.ShelfLifeApp.handleBackGesture();}return 'exit';})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("\"closed\"".equals(value)) {
                            return;
                        }
                        finish();
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void setStatusBarDark(boolean isDark) {
            setupEdgeToEdge(isDark);
        }

        @JavascriptInterface
        public void suppressTextSelection(int durationMs) {
            int ms = Math.max(200, Math.min(3000, durationMs));
            suppressActionModeUntil = System.currentTimeMillis() + ms;
        }

        @JavascriptInterface
        public boolean setTorchEnabled(boolean enabled) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    CameraManager cm = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
                    if (cm != null) {
                        for (String cid : cm.getCameraIdList()) {
                            CameraCharacteristics cc = cm.getCameraCharacteristics(cid);
                            Boolean hasFlash = cc.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                            Integer facing = cc.get(CameraCharacteristics.LENS_FACING);
                            if (Boolean.TRUE.equals(hasFlash) && (facing == null || facing == CameraCharacteristics.LENS_FACING_BACK)) {
                                cm.setTorchMode(cid, enabled);
                                return true;
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }
            return false;
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void notifyExpiringItems(String title, String body) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return;
                String channelId = "shelflife_expiry_channel";
                Notification.Builder builder;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel ch = new NotificationChannel(
                        channelId,
                        "赏味志 · 临期保鲜提醒",
                        NotificationManager.IMPORTANCE_DEFAULT
                    );
                    nm.createNotificationChannel(ch);
                    builder = new Notification.Builder(MainActivity.this, channelId);
                } else {
                    builder = new Notification.Builder(MainActivity.this);
                }
                Intent intent = new Intent(MainActivity.this, MainActivity.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, intent, flags);
                builder.setSmallIcon(R.drawable.ic_launcher_shelflife)
                    .setContentTitle(title != null ? title : "赏味志 · 保鲜提醒")
                    .setContentText(body != null ? body : "有物品即将到期，请优先享用")
                    .setContentIntent(pi)
                    .setAutoCancel(true);
                nm.notify(3001, builder.build());
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public boolean saveBackupFile(String filename, String content) {
            try {
                byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = resolver.openOutputStream(uri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                                return true;
                            }
                        }
                    }
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, filename);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                        fos.flush();
                        return true;
                    }
                }
            } catch (Exception ignored) {}
            return false;
        }
    }
}
