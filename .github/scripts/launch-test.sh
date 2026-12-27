#!/usr/bin/env bash
# Installs MV SMS on a fresh emulator (no permissions, not the default SMS app), opens it like a
# person would, taps Get started, moves around a little, and fails if the app crashed.
set -u
APK="$1"
PKG=com.naanumv.sms
adb install -r "$APK"
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 10
echo "Running after opening: $(adb shell pidof $PKG || echo no)"
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml ui1.xml >/dev/null 2>&1 || true
# Tap "Get started" on the welcome screen when it shows.
B=$(grep -o 'text="Get started"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' ui1.xml 2>/dev/null | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)
if [ -n "$B" ]; then
  set -- $(echo "$B" | tr '[],' '   ')
  adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
  echo "Tapped Get started"
  sleep 8
fi
echo "Running after Get started: $(adb shell pidof $PKG || echo no)"
# Dismiss any permission or default-app dialog with Back, then open the main screen again.
adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
echo "Running after reopening: $(adb shell pidof $PKG || echo no)"
# A short random walk inside the app (no system keys).
adb shell monkey -p "$PKG" --pct-syskeys 0 --pct-appswitch 0 --throttle 200 -s 42 -v 250 > monkey.txt 2>&1 || true
tail -5 monkey.txt
adb logcat -d -b crash > crash.txt || true
adb logcat -d -s AndroidRuntime:E > runtime.txt || true
if grep -q "$PKG" crash.txt runtime.txt; then
  echo "::error::MV SMS crashed on this Android version"
  cat crash.txt runtime.txt | head -120
  exit 1
fi
# Android 13+: install again as if from a downloaded file (restricted settings apply) and open it.
API=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
if [ "$API" -ge 33 ]; then
  adb uninstall "$PKG" >/dev/null
  adb push "$APK" /data/local/tmp/mv.apk >/dev/null
  if adb shell pm install --pkg-source 4 /data/local/tmp/mv.apk 2>&1 | grep -q Success; then
    adb logcat -c
    adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 8
    echo "Running as a downloaded app: $(adb shell pidof $PKG || echo no)"
    adb shell input keyevent KEYCODE_BACK; sleep 2
    adb shell monkey -p "$PKG" --pct-syskeys 0 --pct-appswitch 0 --throttle 200 -s 7 -v 150 > monkey2.txt 2>&1 || true
    adb logcat -d -b crash > crash2.txt || true
    if grep -q "$PKG" crash2.txt; then
      echo "::error::MV SMS crashed when installed as a downloaded app"
      head -80 crash2.txt
      exit 1
    fi
  else
    echo "This Android version can't mark an install as downloaded; that check is skipped."
  fi
fi
echo "No crash on this Android version."
