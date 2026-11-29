param([int]$TabId=446455432,[switch]$Probe,[int]$RunSeconds=12)
$ErrorActionPreference='Stop'
$srcType='using System;using System.Net;using System.Net.Sockets;using System.Text;public sealed class UdsEndPoint:EndPoint{private readonly string path;public UdsEndPoint(string p){path=p;}public override AddressFamily AddressFamily{get{return AddressFamily.Unix;}}public override SocketAddress Serialize(){byte[] b=Encoding.UTF8.GetBytes(path);SocketAddress a=new SocketAddress(AddressFamily.Unix,110);for(int i=0;i<b.Length&&i<107;i++)a[2+i]=b[i];a[2+Math.Min(b.Length,107)]=0;return a;}public override EndPoint Create(SocketAddress a){return new UdsEndPoint(path);}}'
Add-Type -TypeDefinition $srcType -ErrorAction Stop
$registry=Get-Content (Join-Path $env:LOCALAPPDATA 'Temp\open-browser-use\active.json') -Raw | ConvertFrom-Json
$log=Join-Path $env:TEMP 'connection-storm-observer\browser-network.ndjson'
$utf8=New-Object System.Text.UTF8Encoding($false)
$script:socket=[System.Net.Sockets.Socket]::new([System.Net.Sockets.AddressFamily]::Unix,[System.Net.Sockets.SocketType]::Stream,[System.Net.Sockets.ProtocolType]::Unspecified)
$script:socket.ReceiveTimeout=1000
$script:buffer=New-Object 'System.Collections.Generic.List[byte]'
$script:nextId=0;$script:pending=@{};$script:requests=@{};$script:eventCounts=@{};$script:probeRequestId=$null;$script:probeKinds=@{}
function Send-Rpc([string]$Method,[hashtable]$Params){$script:nextId++;$id=[string]$script:nextId;$merged=@{session_id='obu-mcp';turn_id='observer-capture'};foreach($k in $Params.Keys){$merged[$k]=$Params[$k]};$msg=@{jsonrpc='2.0';id=$id;method=$Method;params=$merged}|ConvertTo-Json -Compress -Depth 20;$payload=[Text.Encoding]::UTF8.GetBytes($msg);$header=[BitConverter]::GetBytes([uint32]$payload.Length);$frame=New-Object byte[] ($header.Length+$payload.Length);[Array]::Copy($header,0,$frame,0,4);[Array]::Copy($payload,0,$frame,4,$payload.Length);$offset=0;while($offset -lt $frame.Length){$n=$script:socket.Send($frame,$offset,$frame.Length-$offset,[System.Net.Sockets.SocketFlags]::None);if($n -le 0){throw 'Socket send closed'};$offset+=$n};return $id}
function Save-Event($obj){[IO.File]::AppendAllText($log,(($obj|ConvertTo-Json -Compress -Depth 12)+"`n"),$utf8)}
function Get-HeaderValue($headers,[string]$name){if(!$headers){return $null};foreach($prop in $headers.PSObject.Properties){if($prop.Name -ieq $name){return [string]$prop.Value}};return $null}
function Handle-Notification($m){
 if($m.method -ne 'onCDPEvent' -or !$m.params){return}
 $p=$m.params;$tab=$p.source.tabId;if($tab -ne $TabId){return};$method=$p.method;$e=$p.params;if(!$method -or !$e){return}
 if(!$script:eventCounts.ContainsKey($method)){$script:eventCounts[$method]=0};$script:eventCounts[$method]++
 $rid=[string]$e.requestId;$meta=$script:requests[$rid];$rec=@{hostUtc=[DateTime]::UtcNow.ToString('o');tabId=$tab;event=$method;requestId=$rid}
 if($method -eq 'Network.requestWillBeSent'){
  $u=[uri]$e.request.url;$meta=@{path=$u.AbsolutePath;httpMethod=$e.request.method;resourceType=$e.type;wallTime=$e.wallTime;cdpTimestamp=$e.timestamp};$script:requests[$rid]=$meta
  $rec.path=$meta.path;$rec.httpMethod=$meta.httpMethod;$rec.resourceType=$meta.resourceType;$rec.wallTime=$meta.wallTime;$rec.cdpTimestamp=$meta.cdpTimestamp
  $cl=Get-HeaderValue $e.request.headers 'Content-Length';if($cl){$rec.requestContentLength=$cl}
  if($meta.path -eq '/manifest.webmanifest'){$script:probeRequestId=$rid}
 } elseif($method -eq 'Network.responseReceived'){
  if($meta){$rec.path=$meta.path;$rec.httpMethod=$meta.httpMethod;$rec.resourceType=$meta.resourceType}
  $rec.status=$e.response.status;$rec.mimeType=$e.response.mimeType;$rec.fromDiskCache=$e.response.fromDiskCache;$rec.fromServiceWorker=$e.response.fromServiceWorker;$rec.cdpTimestamp=$e.timestamp
  $cl=Get-HeaderValue $e.response.headers 'Content-Length';if($cl){$rec.responseContentLength=$cl}
 } elseif($method -eq 'Network.loadingFinished'){
  if($meta){$rec.path=$meta.path;$rec.httpMethod=$meta.httpMethod;if($meta.cdpTimestamp){$rec.durationMs=[Math]::Round(([double]$e.timestamp-[double]$meta.cdpTimestamp)*1000,3)}}
  $rec.encodedDataLength=$e.encodedDataLength;$rec.cdpTimestamp=$e.timestamp
 } elseif($method -eq 'Network.loadingFailed'){
  if($meta){$rec.path=$meta.path;$rec.httpMethod=$meta.httpMethod;if($meta.cdpTimestamp){$rec.durationMs=[Math]::Round(([double]$e.timestamp-[double]$meta.cdpTimestamp)*1000,3)}}
  $rec.errorText=$e.errorText;$rec.canceled=$e.canceled;$rec.cdpTimestamp=$e.timestamp
  } elseif($method -eq 'Network.webSocketCreated'){
  $u=[uri]$e.url;$rec.path=$u.AbsolutePath;$rec.wsEvent='created'
 } elseif($method -eq 'Network.webSocketWillSendHandshakeRequest'){
  $rec.wsEvent='handshake_request';$rec.wallTime=$e.wallTime
 } elseif($method -eq 'Network.webSocketHandshakeResponseReceived'){
  $rec.wsEvent='handshake_response';$rec.status=$e.response.status;$rec.statusText=$e.response.statusText
 } elseif($method -eq 'Network.webSocketFrameReceived'){
  $rec.wsEvent='frame_received';$rec.opcode=$e.response.opcode;$rec.payloadLength=if($e.response.payloadData){$e.response.payloadData.Length}else{0};$rec.cdpTimestamp=$e.timestamp
 } elseif($method -eq 'Network.webSocketFrameSent'){
  $rec.wsEvent='frame_sent';$rec.opcode=$e.response.opcode;$rec.payloadLength=if($e.response.payloadData){$e.response.payloadData.Length}else{0};$rec.cdpTimestamp=$e.timestamp
 } elseif($method -eq 'Network.webSocketClosed'){
  $rec.wsEvent='closed';$rec.cdpTimestamp=$e.timestamp
 } elseif($method -eq 'Network.webSocketFrameError'){
  $rec.wsEvent='frame_error';$rec.errorMessage=$e.errorMessage
 } else {return}
 if($rid -and $rid -eq $script:probeRequestId){$script:probeKinds[$method]=$true};Save-Event $rec
}
function Read-Message([int]$TimeoutMs=1000){$sw=[Diagnostics.Stopwatch]::StartNew();while($sw.ElapsedMilliseconds -lt $TimeoutMs){if($script:buffer.Count -ge 4){$h=$script:buffer.GetRange(0,4).ToArray();$len=[BitConverter]::ToUInt32($h,0);if($len -gt 4194304){throw "Unexpected frame length $len"};if($script:buffer.Count -ge (4+$len)){$data=$script:buffer.GetRange(4,[int]$len).ToArray();$script:buffer.RemoveRange(0,4+[int]$len);return ([Text.Encoding]::UTF8.GetString($data)|ConvertFrom-Json)}};$chunk=New-Object byte[] 65536;try{$n=$script:socket.Receive($chunk,0,$chunk.Length,[System.Net.Sockets.SocketFlags]::None)}catch [System.Net.Sockets.SocketException]{if($_.Exception.ErrorCode -eq 10060){continue};throw};if($n -le 0){throw 'Socket closed while receiving'};for($i=0;$i -lt $n;$i++){$script:buffer.Add($chunk[$i])}};return $null}
function Wait-Response([string]$Id,[int]$TimeoutMs=10000){$sw=[Diagnostics.Stopwatch]::StartNew();while($sw.ElapsedMilliseconds -lt $TimeoutMs){$m=Read-Message ([Math]::Min(1000,$TimeoutMs-$sw.ElapsedMilliseconds));if(!$m){continue};if($m.id -and [string]$m.id -eq $Id){if($m.error){throw ($m.error|ConvertTo-Json -Compress)};return $m.result};if($m.method){Handle-Notification $m}};throw "Timed out waiting for RPC response id=$Id"}
try{$script:socket.Connect([UdsEndPoint]::new($registry.socketPath));$id=Send-Rpc 'attach' @{tabId=$TabId};$attach=Wait-Response $id;$id=Send-Rpc 'executeCdp' @{target=@{tabId=$TabId};method='Network.enable';commandParams=@{}};$network=Wait-Response $id;if($Probe){$expr="fetch('/manifest.webmanifest?observer_probe=20261129',{cache:'no-store'}).then(r=>({status:r.status,path:new URL(r.url).pathname})).catch(e=>({error:String(e)}))";$id=Send-Rpc 'executeCdp' @{target=@{tabId=$TabId};method='Runtime.evaluate';commandParams=@{expression=$expr;returnByValue=$true;awaitPromise=$true}};$probeResult=Wait-Response $id;Start-Sleep -Seconds 2};$deadline=[DateTime]::UtcNow.AddSeconds($RunSeconds);while([DateTime]::UtcNow -lt $deadline){$m=Read-Message 1000;if($m -and $m.method){Handle-Notification $m}};$matched=($script:probeKinds.ContainsKey('Network.requestWillBeSent') -and $script:probeKinds.ContainsKey('Network.responseReceived') -and $script:probeKinds.ContainsKey('Network.loadingFinished'));[pscustomobject]@{connected=$true;tabId=$TabId;attachResult=$attach;networkEnableResult=$network;probeResult=if($Probe){$probeResult}else{$null};probeRequestId=$script:probeRequestId;eventCounts=$script:eventCounts;probeEventKinds=$script:probeKinds;probeEventsObserved=$matched;logPath=$log}|ConvertTo-Json -Depth 8}finally{$script:socket.Dispose()}
