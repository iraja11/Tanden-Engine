#!/usr/bin/env bash
# Reconstrói da pele até o cabelo. uso: montar.sh marcos.json [etapa inicial] [fios] [reusar]
cd "$(dirname "$0")"; B=${BLENDER:-/mnt/Armazenamento/SteamLibrary/steamapps/common/Blender/blender}; ini=${2:-pele}; ok=0
r(){ [ "$1" = "$ini" ] && ok=1; [ $ok = 1 ] || return 0; n=$1; shift; t=$SECONDS; $B -b --factory-startup -P $n.py -- "$@" 2>&1 | grep -E "Error|Traceback|line [0-9]" | grep -v HIP; echo "$n $((SECONDS-t))s"; }
r pele "$1"; r olhos "$1"; r tronco 05-olhos.blend; r pernas 07-tronco.blend; r joias 08-pernas.blend; r opcoes 09-joias.blend 09b-opcoes.blend; r cabelo 09b-opcoes.blend "${3:-60000}" 10-cabelo.blend $4
