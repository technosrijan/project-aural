mkdir -p /tmp/shots; C=com.android.chrome
adb root; sleep 3; adb wait-for-device; adb reverse tcp:4173 tcp:4173; adb reverse tcp:4174 tcp:4174
adb shell 'echo "_ --disable-fre --no-default-browser-check --no-first-run --remote-allow-origins=*" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent $C; adb shell pm grant $C android.permission.POST_NOTIFICATIONS
adb shell settings put system accelerometer_rotation 0; adb shell cmd uimode night no; adb shell settings put secure immersive_mode_confirmations confirmed
Q='(()=>{const p=document.createElement("div");p.style.cssText="position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";document.body.append(p);const s=getComputedStyle(p).padding;p.remove();const m=(q)=>matchMedia("(display-mode: "+q+")").matches;return innerWidth+"x"+innerHeight+" of "+screen.width+"x"+screen.height+" vv "+Math.round(visualViewport.height)+" insets "+s+" mode "+["fullscreen","standalone","browser"].filter(m)+" element "+!!document.fullscreenElement+" typing "+document.activeElement?.tagName})()'
js() { adb forward tcp:9222 localabstract:chrome_devtools_remote > /dev/null; timeout 15 node dbg.mjs "$1" 2>&1 | tail -1; }
bar() { adb exec-out screencap -p > /tmp/shots/$1.png & W=$(adb shell dumpsys window | tr -d '\r'); wait $!; echo "DROID $1: $(echo "$W" | grep -E 'type=statusBars' | grep -oE 'visible=[a-z]+' | sort | uniq -c | tr '\n' ' ') $(echo "$W" | grep -m1 -oE 'mCurrentFocus=.*' | sed 's/.*u0 //' | sed 's/.*[.]//' | cut -c1-40) $([[ $1 == *-a-* || $1 == *-c-* || $1 == *-d-* || $1 == *load[1-4]* ]] || js "$Q")"; }
ui() { for t in $(seq ${T:-6}); do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' > /tmp/u.xml; L=$(grep -iE "(text|content-desc)=\"($1)\"" /tmp/u.xml | grep 'enabled="true"' | tail -1 | grep -oE 'bounds="[^"]*"' | tr -c '0-9\n' ' '); if [ -n "$L" ]; then set -- $L; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); echo "DROID pressed $L"; return 0; fi; sleep 3; done; echo "DROID not found: $1"; grep -oE '(text|content-desc)="[^"]+"' /tmp/u.xml | sort -u | head -30 | tr '\n' ' ' | sed 's/^/DROID seen /'; echo; return 1; }
mid() { adb shell input tap $((SX)) $((SY)); }
one() { P=$1; N=$2
  adb shell cmd window user-rotation lock 0 > /dev/null 2>&1
  adb shell am start -a android.intent.action.VIEW -d "http://localhost:$P/project-aural/" $C > /dev/null; sleep 25; bar $N-a-tab; for w in $(seq 20); do adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | grep -q 'Look speed' && break; sleep 4; done; echo "DROID loaded after $w"
  ui '[^"]*More options'; sleep 2; ui 'Install app|Add to Home screen'; sleep 8; ui 'Install|Add'; sleep 8; bar $N-c-asked; ui 'Add to home screen|Add automatically|Add'; sleep 6
  adb shell am force-stop $C; adb shell input keyevent KEYCODE_HOME; sleep 3; bar $N-d-home
  ui 'Aural.*' || return
  for k in 1 2 3 4 5 6 7 8; do bar $N-e-load$k; sleep 2; done; sleep 15; bar $N-f-ready
  SX=1200; SY=60; S=$(adb exec-out screencap -p | head -c 24 | tail -c 8 | od -An -tu1); echo "DROID size bytes $S"
  mid; sleep 1; bar $N-g-tap; sleep 5; bar $N-h-tap-later
  adb shell input keyevent KEYCODE_HOME; sleep 2; ui 'Aural.*'; sleep 10; bar $N-i-home-back; mid; sleep 6; bar $N-j-home-back-tap
  js '(()=>{const i=document.createElement("input");i.id="zz";i.style.cssText="position:fixed;left:30%;top:30%;width:40%;height:40%;z-index:99999;font-size:20px";document.body.append(i);i.addEventListener("pointerdown",()=>setTimeout(()=>i.focus(),50));return "box"})()'
  adb shell input tap 1200 540; sleep 5; bar $N-k-keyboard; adb shell input text abc; adb shell input keyevent KEYCODE_BACK; sleep 5; bar $N-l-keyboard-closed
  js '(document.getElementById("zz")?.remove(),"gone")'; sleep 3; bar $N-m-box-gone; mid; sleep 6; bar $N-n-then-tap
  adb shell cmd statusbar expand-notifications; sleep 3; adb shell cmd statusbar collapse; sleep 12; bar $N-o-after-shade; mid; sleep 6; bar $N-p-shade-tap
  adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am force-stop $C
}
one 4173 new
adb shell pm clear com.google.android.apps.nexuslauncher > /dev/null; adb shell input keyevent KEYCODE_HOME; sleep 5
adb shell pm clear $C > /dev/null; adb shell pm grant $C android.permission.POST_NOTIFICATIONS; adb shell am set-debug-app --persistent $C
one 4174 old
