# open the game in Safari on a simulated iPhone, quit Safari, take the server away, open it again
D=$1; U=http://localhost:4180/project-aural/; mkdir -p /tmp/shots
pic(){ xcrun simctl io "$D" screenshot /tmp/shots/$1.png >/dev/null 2>&1; }
node cold-server.mjs & SRV=$!
sleep 2
xcrun simctl openurl "$D" "${U}__setup"; sleep 75; pic 1-online; kill -USR2 $SRV; sleep 1
echo "SIM asked while online: $(cat /tmp/asked)"
xcrun simctl openurl "$D" about:blank; sleep 2
xcrun simctl terminate "$D" com.apple.mobilesafari; sleep 4
kill $SRV; sleep 2; curl -s -m 3 $U >/dev/null && echo "SIM server still up" || echo "SIM server gone"
xcrun simctl openurl "$D" "$U"; sleep 12; pic 2-no-network-12s; sleep 25; pic 3-no-network-37s
