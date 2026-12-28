mkdir -p /tmp/shots; C=com.android.chrome
adb root; sleep 3; adb wait-for-device; adb reverse tcp:4173 tcp:4173
adb shell dumpsys package $C | grep versionName | head -1 | sed 's/^/DROID chrome/'
adb shell 'echo "_ --disable-fre --no-default-browser-check --no-first-run --disable-notification-permission" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent $C; adb shell pm grant $C android.permission.POST_NOTIFICATIONS
adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1; adb shell cmd uimode night no
bar() { echo "DROID $1: status bar $(adb shell dumpsys window | tr -d '\r' | grep -m1 -oE 'mCurrentFocus=.*' | cut -c1-90) | $(adb shell dumpsys window | tr -d '\r' | grep -E 'type=statusBars' | grep -oE 'frame=\[[^ ]* visible=[a-z]+|visible=[a-z]+' | sort | uniq -c | tr '\n' ' ')"; adb exec-out screencap -p > /tmp/shots/$1.png; }
adb shell am start -a android.intent.action.VIEW -d 'http://localhost:4173/project-aural/' $C; sleep 60; bar 1-opened
W=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); echo "DROID size $W"
tap() { adb shell input tap $1 $2; sleep 4; }
tap 1150 800; bar 2-after-tap; sleep 5; tap 1150 800; bar 3-after-second-tap
adb shell cmd statusbar expand-notifications; sleep 3; bar 4-shade; adb shell cmd statusbar collapse; sleep 4; bar 5-shade-closed
adb shell input swipe 1200 2 1200 300 300; sleep 1; bar 6-swiped-down; sleep 6; bar 7-later
adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell am start -n $C/com.google.android.apps.chrome.Main; sleep 6; bar 8-back-in-front; tap 1150 800; bar 9-tap-again
