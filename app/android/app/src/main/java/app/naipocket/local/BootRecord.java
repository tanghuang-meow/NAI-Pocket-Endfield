package app.naipocket.local;

import android.app.ActivityManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.StatFs;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import java.util.regex.Pattern;

// Start-up record that survives a crash (0.7.7). Each start step is committed to disk before the step
// runs, so the next start knows where the last one stopped; a Java crash or a dead WebView renderer leaves
// a short note. The app reads it all once at the next start: an unfinished start opens in safe mode and
// offers the diagnostics to copy. Nothing leaves the phone unless the user copies it.
final class BootRecord {
    private static final String PREFS = "nai-pocket-boot";
    private BootRecord() {}
    private static SharedPreferences prefs(Context context) { return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    // Starting: hand back the previous start and any crash note, then mark this start as running.
    static synchronized JSObject begin(Context context, String version) {
        SharedPreferences p = prefs(context);
        JSObject result = new JSObject();
        boolean known = p.contains("startedAt"), done = p.getBoolean("done", true);
        int failures = known && !done ? p.getInt("failures", 0) + 1 : 0;
        if (known) {
            JSObject previous = new JSObject();
            previous.put("step", p.getString("step", ""));
            previous.put("operation", p.getString("operation", ""));
            previous.put("stepAt", p.getLong("stepAt", 0));
            previous.put("startedAt", p.getLong("startedAt", 0));
            previous.put("version", p.getString("version", ""));
            previous.put("done", done);
            result.put("previous", previous);
        }
        JSObject last = readFailure(p);
        if (p.contains("crashAt")) {
            JSObject crash = new JSObject();
            crash.put("type", p.getString("crashType", ""));
            crash.put("detail", safeCrashDetail(p.getString("crashType", ""), p.getString("crashDetail", "")));
            crash.put("at", p.getLong("crashAt", 0));
            result.put("crash", crash);
            last = failureBase(p, p.getString("crashType", "native"), p.getLong("crashAt", 0));
            last.put("detail", crash.getString("detail", ""));
        } else if (known && !done && (last == null || last.optLong("startedAt", -1) != p.getLong("startedAt", 0)) &&
                (last == null || !"启动".equals(p.getString("step", "")))) {
            last = failureBase(p, "interrupted", 0);
            last.put("detectedAt", System.currentTimeMillis());
        }
        if (last != null) result.put("lastFailure", last);
        result.put("failures", failures);
        result.put("device", device(context));
        long now = System.currentTimeMillis();
        SharedPreferences.Editor editor = p.edit().putString("step", "启动").putString("operation", "").putLong("startedAt", now).putLong("stepAt", now).putString("version", version)
            .putBoolean("done", false).putInt("failures", failures).remove("crashType").remove("crashDetail").remove("crashAt");
        if (last != null) editor.putString("lastFailure", last.toString());
        editor.commit();
        return result;
    }

    static synchronized void mark(Context context, String step, String operation) {
        prefs(context).edit().putString("step", step).putString("operation", operation).putLong("stepAt", System.currentTimeMillis()).commit();
    }

    private static JSObject readFailure(SharedPreferences p) {
        try { return p.contains("lastFailure") ? new JSObject(p.getString("lastFailure", "{}")) : null; }
        catch (Exception ignored) { return null; }
    }

    private static JSObject failureBase(SharedPreferences p, String type, long at) {
        JSObject result = new JSObject();
        long started = p.getLong("startedAt", 0);
        boolean done = p.getBoolean("done", false);
        result.put("type", type);
        result.put("version", p.getString("version", ""));
        result.put("step", done ? "应用运行中" : p.getString("step", "启动"));
        result.put("operation", done ? "" : p.getString("operation", ""));
        result.put("startedAt", started);
        long stepAt = p.getLong("stepAt", 0);
        if (!done && stepAt > 0) result.put("stepAt", stepAt);
        if (at > 0) {
            result.put("at", at);
            if (!done && started > 0 && at >= started) result.put("durationMs", at - started);
            if (!done && stepAt > 0 && at >= stepAt) result.put("operationDurationMs", at - stepAt);
        }
        return result;
    }

    // JS sends a bounded, classified technical summary, never the raw error or stack.
    static synchronized void fail(Context context, JSObject report) {
        SharedPreferences p = prefs(context);
        JSObject failure = failureBase(p, "error", System.currentTimeMillis());
        for (String key : new String[]{"code", "summary", "evidence", "errorName", "suggestion"}) {
            String value = report.getString(key, "");
            failure.put(key, value.substring(0, Math.min(value.length(), 400)));
        }
        p.edit().putString("lastFailure", failure.toString()).commit();
    }

    // The editor is on screen: this start counts as finished and the crash note has been read.
    static synchronized void done(Context context) {
        prefs(context).edit().putBoolean("done", true).putInt("failures", 0)
            .remove("crashType").remove("crashDetail").remove("crashAt").commit();
    }

    static synchronized void crash(Context context, String type, String detail) {
        prefs(context).edit().putString("crashType", type).putString("crashDetail", safeCrashDetail(type, detail))
            .putLong("crashAt", System.currentTimeMillis()).commit();
    }

    static void nativeCrash(Context context, Thread thread, Throwable error) {
        StringBuilder text = new StringBuilder(error.getClass().getName());
        StackTraceElement[] frames = error.getStackTrace();
        for (int i = 0; i < Math.min(frames.length, 8); i++) text.append("\nat ").append(frames[i]);
        Throwable cause = error.getCause();
        if (cause != null && cause != error) text.append("\nCaused by: ").append(cause.getClass().getName());
        crash(context, "native", text.toString());
    }

    // Also handles crash notes written by older releases. Keep exception classes
    // and code frames, strip arbitrary native exception messages and thread names.
    private static String safeCrashDetail(String type, String raw) {
        if ("renderer".equals(type)) return raw.matches("didCrash=(true|false) priorityAtExit=\\d{1,2}") ? raw : "";
        Pattern codeFrame = Pattern.compile("at [A-Za-z0-9_.$<>/]+\\((?:[A-Za-z0-9_.$-]+(?::\\d+)?|Unknown Source|Native Method)\\)");
        Pattern exceptionClass = Pattern.compile("(?:Caused by: )?[A-Za-z0-9_.$]+(?:Exception|Error|Throwable)");
        StringBuilder result = new StringBuilder();
        for (String line : raw.split("\\r?\\n")) {
            String clean = line.trim();
            if (!codeFrame.matcher(clean).matches()) {
                int colon = clean.indexOf(": ", clean.startsWith("Caused by: ") ? 11 : 0);
                if (colon >= 0) clean = clean.substring(0, colon);
                if (!exceptionClass.matcher(clean).matches()) continue;
            }
            if (result.length() + clean.length() > 2000) break;
            if (result.length() > 0) result.append('\n');
            result.append(clean);
        }
        return result.toString();
    }

    private static JSObject device(Context context) {
        JSObject device = new JSObject();
        device.put("manufacturer", Build.MANUFACTURER);
        device.put("model", Build.MODEL);
        device.put("android", Build.VERSION.RELEASE);
        device.put("sdk", Build.VERSION.SDK_INT);
        try {
            ActivityManager manager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
            manager.getMemoryInfo(memory);
            device.put("totalMemory", memory.totalMem);
            device.put("availableMemory", memory.availMem);
            device.put("lowMemory", memory.lowMemory);
            device.put("memoryClass", manager.getMemoryClass());
            device.put("largeMemoryClass", manager.getLargeMemoryClass());
        } catch (Exception ignored) {}
        try { device.put("freeBytes", new StatFs(context.getFilesDir().getAbsolutePath()).getAvailableBytes()); }
        catch (Exception ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                PackageInfo webView = WebView.getCurrentWebViewPackage();
                if (webView != null) device.put("webView", webView.packageName + " " + webView.versionName);
            }
        } catch (Exception ignored) {}
        return device;
    }
}
