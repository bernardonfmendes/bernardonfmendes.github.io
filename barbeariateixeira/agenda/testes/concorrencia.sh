#!/usr/bin/env bash
# 12 pessoas a carregar em "Marcar" na mesma hora, ao mesmo tempo: só uma pode ficar com ela.
set -uo pipefail
H="${1:-/tmp/pgdata}"
psql -h "$H" -U postgres -d agenda_teste -qc "update definicoes set passo_min = 15"
DIA=$(psql -h "$H" -U postgres -d agenda_teste -Atc "select d::date from generate_series(current_date+2, current_date+9, interval '1 day') d where extract(dow from d)=4 limit 1")
INI=$(psql -h "$H" -U postgres -d agenda_teste -Atc "select (('$DIA'::date + time '16:00') at time zone 'Europe/Lisbon')")
for i in $(seq 10 21); do
  psql -h "$H" -U postgres -d agenda_teste -Atq -c "set role anon" \
    -c "select publico_marcar('00000000-0000-4000-b000-000000000005','00000000-0000-4000-a000-000000000001','$INI','Pessoa $i','9160000$i','p$i@exemplo.pt')->>'equipa'" \
    >/tmp/conc_$i.out 2>&1 &
done
wait
OK=$(grep -l "Miguel" /tmp/conc_*.out | wc -l)
OCUP=$(grep -l "ocupada\|já não está livre" /tmp/conc_*.out | wc -l)
echo "ficaram com a hora: $OK · recusadas: $OCUP"
[ "$OK" = "1" ] && [ "$OCUP" = "11" ] && echo "CONCORRÊNCIA OK" || { cat /tmp/conc_*.out; exit 1; }
