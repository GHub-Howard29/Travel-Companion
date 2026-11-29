$ErrorActionPreference='Stop'
$db='supabase-tc-isolated-supabase-storm-test-database-5866711ed878'
$log=Join-Path $env:TEMP 'connection-storm-observer\db-activity.ndjson'
$utf8=New-Object System.Text.UTF8Encoding($false)
$query="select json_build_object('ts_utc',clock_timestamp() at time zone 'UTC','total',count(*) filter(where application_name is distinct from 'storm-observer'),'active',count(*) filter(where state='active' and application_name is distinct from 'storm-observer'),'idle',count(*) filter(where state='idle' and application_name is distinct from 'storm-observer'),'idle_tx',count(*) filter(where state='idle in transaction' and application_name is distinct from 'storm-observer'),'waiting',count(*) filter(where wait_event_type is not null and application_name is distinct from 'storm-observer'),'groups',(select json_agg(x) from (select usename,application_name,client_addr::text,state,backend_type,count(*) as n from pg_stat_activity where application_name is distinct from 'storm-observer' group by 1,2,3,4,5 order by 1,2,3,4,5) x)) from pg_stat_activity"
while($true){
 $before=[DateTime]::UtcNow
 $out=& docker exec -e PGAPPNAME=storm-observer $db psql -U postgres -d postgres -X -A -t -c $query 2>$null
 $code=$LASTEXITCODE
 $after=[DateTime]::UtcNow
 if($code -ne 0){$record=@{hostBeforeUtc=$before.ToString('o');hostAfterUtc=$after.ToString('o');error='psql_exit_'+$code};[IO.File]::AppendAllText($log,(($record|ConvertTo-Json -Compress)+"`n"),$utf8);throw "psql sampler exited $code"}
 $raw=($out -join '').Trim()
 try{$snapshot=$raw|ConvertFrom-Json}catch{$record=@{hostBeforeUtc=$before.ToString('o');hostAfterUtc=$after.ToString('o');error='json_parse_failed'};[IO.File]::AppendAllText($log,(($record|ConvertTo-Json -Compress)+"`n"),$utf8);throw}
 $record=@{hostBeforeUtc=$before.ToString('o');hostAfterUtc=$after.ToString('o');db=$snapshot}
 [IO.File]::AppendAllText($log,(($record|ConvertTo-Json -Compress -Depth 12)+"`n"),$utf8)
 Start-Sleep -Milliseconds 1000
}
