set -x
mkdir -p /tmp/out
curl -fsSL -o /tmp/gp.zip https://github.com/zeux/meshoptimizer/releases/latest/download/gltfpack-ubuntu.zip && unzip -q -d /tmp/gp /tmp/gp.zip && chmod +x /tmp/gp/gltfpack && export GLTFPACK=/tmp/gp/gltfpack

python -W ignore scripts/guns/reload.py /tmp/out/reload.npz > /tmp/out/log3.txt 2>&1; tail -5 /tmp/out/log3.txt

tar cf /tmp/out/baked.tar public/guns/reload.glb
cat /tmp/out/log*.txt
