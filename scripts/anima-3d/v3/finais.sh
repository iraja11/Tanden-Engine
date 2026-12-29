#!/usr/bin/env bash
# Renders finais em alta, um processo por vez para não disputar a placa de vídeo. uso: finais.sh [samples] [escala%]
cd "$(dirname "$0")"; B=${BLENDER:-/mnt/Armazenamento/SteamLibrary/steamapps/common/Blender/blender}; O=../../../output/anima-corpo-inteiro-v3/renders; s=${1:-100}; e=${2:-110}
r(){ $B -b --factory-startup -P estudio.py -- "$@" 2>&1 | grep -E "RENDER|Traceback|Error:|SALVO"; }
r 11-pose-garras.blend "$O/opcao-garras-" $s $e garras_alto,garras2 --garras --olhos_emissivos
r 11-pose.blend "$O/" $s $e retrato,close,tresquartos,lado,colo,corpo,frente,costas,perfil,tronco,dorso,mao,botas,calca 12-estudio.blend
r 11-pose.blend "$O/opcao-descalca-" $s $e corpo,pes --descalca
r 11-pose.blend "$O/opcao-emissivos-" $s $e olhos,retrato --olhos_emissivos
