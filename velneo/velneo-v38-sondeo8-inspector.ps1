<#
.SYNOPSIS
  Sondeo 8 de Velella: llama al proceso FWK_INSPECTOR (inspector de esquema) y guarda su resultado.

.DESCRIPTION
  1. OPERACION=huella (rapido): comprueba que el proceso existe, tiene acceso web y responde.
  2. OPERACION=esquema, PARTE 1..PARTES: junta los trozos y guarda esquema-inspector.json.
  3. Mide los tiempos y el tamano de cada trozo (para fijar TAM_PARTE).
  Guarda todo en una carpeta y un .zip para subirlo al chat. Solo estructura: no hay datos de negocio,
  salvo los items de las tablas estaticas. No guarda la API key. PowerShell 5.1 y 7.

.EXAMPLE
  .\velneo-v38-sondeo8-inspector.ps1 -BaseUrl "https://77.216.204.2:4443/fwk_api" -ApiKey "TU_CLAVE" -SkipCertificateCheck -OutDir C:\sondeos\inspector
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$BaseUrl,
  [Parameter(Mandatory = $true)][string]$ApiKey,
  [string]$Proceso = "FWK_INSPECTOR",
  [string]$Proyectos = "",
  [switch]$SinHeredadas,
  [int]$TamParte = 0,
  [switch]$SkipCertificateCheck,
  [string]$OutDir = (Join-Path (Get-Location) ("sondeo8-inspector-" + (Get-Date -Format "yyyyMMdd-HHmmss")))
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Net.Http
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$handler = New-Object System.Net.Http.HttpClientHandler
if ($SkipCertificateCheck) {
  try { $handler.ServerCertificateCustomValidationCallback = [System.Net.Http.HttpClientHandler]::DangerousAcceptAnyServerCertificateValidator } catch {
    [System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
  }
}
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [TimeSpan]::FromSeconds(300)
$Base = $BaseUrl.TrimEnd('/') + '/'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$log = New-Object System.Collections.Generic.List[string]
function Save-Text([string]$file, [string]$text) { [System.IO.File]::WriteAllText((Join-Path $OutDir $file), $text, $utf8) }

function Llamar([string]$operacion, [int]$parte) {
  $argumentos = @{ OPERACION = $operacion; PROYECTOS = $Proyectos; INCLUIR_HEREDADAS = (-not $SinHeredadas); PARTE = $parte }
  if ($TamParte -gt 0) { $argumentos.TAM_PARTE = $TamParte }
  $cuerpo = @{ arguments = $argumentos } | ConvertTo-Json -Depth 4
  $url = $Base + "data/processes/" + $Proceso
  # Script en ASCII: PowerShell 5.1 lee los .ps1 sin BOM como ANSI.
  # -ArgumentList con array: en PowerShell 5.1 la forma New-Object X(a, b + c) parte los argumentos mal.
  $req = New-Object System.Net.Http.HttpRequestMessage -ArgumentList @([System.Net.Http.HttpMethod]::Post, $url)
  [void]$req.Headers.TryAddWithoutValidation("Authorization", "Bearer $ApiKey")
  $req.Content = New-Object System.Net.Http.StringContent -ArgumentList @($cuerpo, $utf8, "application/json")
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $resp = $client.SendAsync($req).GetAwaiter().GetResult()
  $texto = $utf8.GetString($resp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult())
  $sw.Stop()
  $linea = "{0} parte {1}: HTTP {2}, {3} ms, {4} caracteres" -f $operacion, $parte, [int]$resp.StatusCode, $sw.ElapsedMilliseconds, $texto.Length
  Write-Host $linea; $log.Add($linea)
  Save-Text ("{0}-{1:D3}.{2}.json" -f $operacion, $parte, [int]$resp.StatusCode) $texto
  if ([int]$resp.StatusCode -ne 200) { throw "HTTP $([int]$resp.StatusCode): $texto" }
  $j = $texto | ConvertFrom-Json
  if ($j.variables.ERROR) { throw "El inspector devolvio ERROR: $($j.variables.ERROR)" }
  return $j
}

Write-Host "Sondeo 8 (inspector) -> $Base`nResultados en: $OutDir`n"
$h = Llamar "huella" 1
$log.Add("huella: " + $h.variables.RESULTADO)

$primera = Llamar "esquema" 1
$partes = [int]$primera.variables.PARTES
$texto = [string]$primera.variables.RESULTADO
$log.Add("trozo 1: " + $texto.Length + " caracteres (PARTES = $partes)")
for ($p = 2; $p -le $partes; $p++) {
  $r = Llamar "esquema" $p
  $texto += [string]$r.variables.RESULTADO
  $log.Add("trozo ${p}: " + ([string]$r.variables.RESULTADO).Length + " caracteres")
}
Save-Text "esquema-inspector.json" $texto
try {
  $e = $texto | ConvertFrom-Json
  $log.Add("JSON valido: $(@($e.tablas).Count) tablas, $(@($e.procesos).Count) procesos, $(@($e.busquedas).Count) busquedas, $(@($e.tablasEstaticas).Count) estaticas, $(@($e.avisos).Count) avisos")
} catch { $log.Add("JSON NO valido al juntar los trozos: " + $_.Exception.Message) }
Save-Text "resumen.txt" ($log -join "`n")
$zip = "$OutDir.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path (Join-Path $OutDir '*') -DestinationPath $zip
Write-Host "`n$($log -join "`n")`n`nSube este fichero al chat: $zip"
