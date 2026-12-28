mkdir -p /tmp/shots; C=com.android.chrome
adb root; sleep 3; adb wait-for-device; adb reverse tcp:4173 tcp:4173; adb reverse tcp:4174 tcp:4174
adb shell 'echo "_ --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent $C; adb shell pm grant $C android.permission.POST_NOTIFICATIONS
adb shell settings put system accelerometer_rotation 0; adb shell cmd uimode night no; adb shell settings put secure immersive_mode_confirmations confirmed
bar() { adb exec-out screencap -p > /tmp/shots/$1.png & W=$(adb shell dumpsys window | tr -d '\r'); wait $!; echo "DROID $1: $(echo "$W" | grep -E 'type=statusBars' | grep -oE 'visible=[a-z]+' | sort | uniq -c | tr '\n' ' ') $(echo "$W" | grep -m1 -oE 'mCurrentFocus=.*' | sed 's/.*u0 //' | cut -c1-80)"; }
ui() { for t in $(seq ${T:-6}); do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' > /tmp/u.xml; L=$(grep -iE "(text|content-desc)=\"($1)\"" /tmp/u.xml | grep 'enabled="true"' | tail -1 | grep -oE 'bounds="[^"]*"' | tr -c '0-9\n' ' '); if [ -n "$L" ]; then set -- $L; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); echo "DROID pressed $L"; return 0; fi; sleep 3; done; echo "DROID not found: $1"; grep -oE '(text|content-desc)="[^"]+"' /tmp/u.xml | sort -u | head -30 | tr '\n' ' ' | sed 's/^/DROID seen /'; echo; return 1; }
mid() { adb shell input tap $((SX)) $((SY)); }
one() { P=$1; N=$2
  adb shell cmd window user-rotation lock 0 > /dev/null 2>&1
  adb shell am start -a android.intent.action.VIEW -d "http://localhost:$P/project-aural/" $C > /dev/null; sleep 25; bar $N-a-tab; for w in $(seq 20); do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | grep -q 'Look speed' && break; sleep 4; done; echo "DROID loaded after $w"
  ui '[^"]*More options'; sleep 2; ui 'Install app|Add to Home screen'; sleep 8; ui 'Install|Add'; sleep 8; bar $N-c-asked; ui 'Add to home screen|Add automatically|Add'; sleep 6
  adb shell am force-stop $C; adb shell input keyevent KEYCODE_HOME; sleep 3; bar $N-d-home
  ui 'Aural.*' || return
  for k in 1 2 3 4 5 6 7 8; do bar $N-e-load$k; sleep 2; done; sleep 25; bar $N-f-ready
  SX=1200; SY=60; S=$(adb exec-out screencap -p | head -c 24 | tail -c 8 | od -An -tu1); echo "DROID size bytes $S"
  mid; sleep 1; bar $N-g-tap; sleep 5; bar $N-h-tap-later
  adb shell cmd statusbar expand-notifications; sleep 2; adb shell cmd statusbar collapse; sleep 4; bar $N-i-after-shade
  adb shell input swipe 1200 1 1200 250 200; sleep 1; bar $N-j-swiped; sleep 6; bar $N-k-swiped-later
  adb shell input keyevent KEYCODE_HOME; sleep 2; ui 'Aural.*'; sleep 8; bar $N-l-back; mid; sleep 3; bar $N-m-back-tap
  adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am force-stop $C
}
one 4173 new
adb shell pm clear com.google.android.apps.nexuslauncher > /dev/null; adb shell input keyevent KEYCODE_HOME; sleep 5
one 4174 old
