$renoise = "C:\Program Files\Renoise 2.8.0\Renoise.exe"
$song = "G:\My Drive\RAG\The Living Wiki\agent-projects\NEWPC\renoise-tracker\output\test-multi-synth.xrns"
$p = Start-Process -FilePath $renoise -ArgumentList "`"$song`"" -PassThru
Start-Sleep -Seconds 8
Stop-Process -Id $p.Id -Force
Get-Content -Tail 20 "C:\Users\oz\AppData\Roaming\Renoise\V2.8.0\Log.txt"
