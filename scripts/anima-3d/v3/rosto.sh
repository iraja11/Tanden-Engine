#!/usr/bin/env bash
# Itera o ajuste do rosto: render técnico → marcos → deformação.
set -e
cd "$(dirname "$0")"
B=${BLENDER:-/mnt/Armazenamento/SteamLibrary/steamapps/common/Blender/blender}; T=$1; V=../../../output/anima-corpo-inteiro-v3; perfil=$2
ent=01-base.blend
for i in 1 2; do
  $B -b --factory-startup -P rosto_a.py -- $ent $T/it$i 2>&1 | grep -E "Error|CZ" | grep -v HIP || true
  node marcos.mjs $T/marcos$i.json base=$T/it$i-frente.png placa=$V/referencias/rosto-anima-frontal.png frente=$T/ref-frente.png
  $B -b --factory-startup -P rosto.py -- $ent 02-rosto.blend $T/marcos$i.json base $([ $i = 1 ] && echo 1 || echo .7) $perfil 2>&1 | grep -E "perfil|delta|SALVO|Error|line" | grep -v HIP
  ent=02-rosto.blend
done
$B -b --factory-startup -P rosto_a.py -- 02-rosto.blend $T/fim 2>&1 | grep -E "Error|CZ" | grep -v HIP
