<#
.SYNOPSIS
  Sondeo 9 de Velella: disco virtual (SDV) por el proceso FWK_DISCO y la tabla FWK_DISCO_TMP (DISCO-VIRTUAL.md).

.DESCRIPTION
  Prueba, contra la API de instancia:
    1. entorno (que funciones JS existen), carpetas y listar (FWK_DISCO en 3er plano, con el usuario de la API)
    2. subir: alta en FWK_DISCO_TMP con el fichero en base64 + FWK_DISCO subir -> disco virtual
    3. atributos, bajar (FWK_DISCO -> FWK_DISCO_TMP) y leer el binario por la API; compara la huella SHA-256
    4. mover y borrar
  Con ficheros de prueba generados al vuelo (bytes aleatorios, sin datos reales) de 1 MB, 7 MB y 12 MB
  (el de 12 MB deberia fallar por el limite de 10 MiB del cuerpo JSON: se anota como esperado).
  Guarda las respuestas en una carpeta y un .zip. No guarda la API key. PowerShell 5.1 y 7. Script en ASCII.

.EXAMPLE
  .\velneo-v38-sondeo9-disco.ps1 -BaseUrl "https://77.216.204.2:4443/fwk_api" -ApiKey "TU_CLAVE" -SkipCertificateCheck -Carpeta "VFRAME" -OutDir C:\sondeos\disco
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$BaseUrl,
  [Parameter(Mandatory = $true)][string]$ApiKey,
  [string]$Carpeta = "VFRAME",
  [string]$Proceso = "FWK_DISCO",
  [string]$TablaTmp = "FWK_DISCO_TMP",
  [int[]]$TamanosMB = @(1, 7, 12),
  [switch]$SkipCertificateCheck,
  [string]$OutDir = (Join-Path (Get-Location) ("sondeo9-disco-" + (Get-Date -Format "yyyyMMdd-HHmmss")))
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
$script:n = 0
function Save-Text([string]$file, [string]$text) { [System.IO.File]::WriteAllText((Join-Path $OutDir $file), $text, $utf8) }
function Anotar([string]$t) { Write-Host $t; $log.Add($t) }
function Sha([byte[]]$b) { $s = [System.Security.Cryptography.SHA256]::Create(); return ([BitConverter]::ToString($s.ComputeHash($b)) -replace '-', '').ToLower() }

# Peticion HTTP: devuelve @{ status; texto; bytes; ms }. Guarda la respuesta (texto recortado).
function Pedir([string]$nombre, [string]$metodo, [string]$ruta, [string]$cuerpoJson = $null, [switch]$Binario) {
  $script:n++
  $req = New-Object System.Net.Http.HttpRequestMessage -ArgumentList @((New-Object System.Net.Http.HttpMethod -ArgumentList @($metodo)), ($Base + $ruta))
  [void]$req.Headers.TryAddWithoutValidation("Authorization", "Bearer $ApiKey")
  if ($cuerpoJson) { $req.Content = New-Object System.Net.Http.StringContent -ArgumentList @($cuerpoJson, $utf8, "application/json") }
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $status = 0; $bytes = $null; $texto = ""
  try {
    $resp = $client.SendAsync($req).GetAwaiter().GetResult()
    $bytes = $resp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
    $status = [int]$resp.StatusCode
    if (-not $Binario) { $texto = $utf8.GetString($bytes) }
  } catch { $texto = "EXCEPCION: " + $_.Exception.GetBaseException().Message }
  $sw.Stop()
  $guardar = if ($Binario) { "(binario: " + ($(if ($bytes) { $bytes.Length } else { 0 })) + " bytes)" } else { $texto }
  if ($guardar.Length -gt 20000) { $guardar = $guardar.Substring(0, 20000) + "...(recortado)" }
  Save-Text ("{0:D3}-{1}.{2}.txt" -f $script:n, ($nombre -replace '[^A-Za-z0-9_\-]', '_'), $status) ("$metodo $ruta`nHTTP $status ($($sw.ElapsedMilliseconds) ms)`n`n" + $guardar)
  Anotar ("[{0:D3}] {1,3} {2,7} ms  {3}" -f $script:n, $status, $sw.ElapsedMilliseconds, $nombre)
  return @{ status = $status; texto = $texto; bytes = $bytes; ms = $sw.ElapsedMilliseconds }
}

function Disco([string]$nombre, [hashtable]$vars) {
  $cuerpo = @{ arguments = $vars } | ConvertTo-Json -Depth 4 -Compress
  $r = Pedir $nombre "POST" ("data/processes/" + $Proceso) $cuerpo
  $v = $null
  try { $v = ($r.texto | ConvertFrom-Json).variables } catch {}
  if ($v) { Anotar ("      ERROR='" + $v.ERROR + "'  RESULTADO=" + ([string]$v.RESULTADO).Substring(0, [Math]::Min(300, ([string]$v.RESULTADO).Length))) }
  return $v
}

Anotar "Sondeo 9 (disco virtual) -> $Base  carpeta $Carpeta"
Anotar "== 1. Carpetas y listado"
Disco "entorno" @{ OPERACION = "entorno" } | Out-Null
Disco "carpetas" @{ OPERACION = "carpetas" } | Out-Null
Disco "listar_raiz" @{ OPERACION = "listar"; RUTA = $Carpeta; MAXIMO = 200 } | Out-Null
Disco "listar_no_existe" @{ OPERACION = "listar"; RUTA = "NO_EXISTE_VFRAME"; MAXIMO = 10 } | Out-Null

$rnd = New-Object System.Random 42
foreach ($mb in $TamanosMB) {
  Anotar "== 2. Fichero de $mb MB"
  $datos = New-Object byte[] ($mb * 1024 * 1024)
  $rnd.NextBytes($datos)
  $huella = Sha $datos
  $token = [Guid]::NewGuid().ToString("N")
  $nombre = "sondeo9_$($mb)mb.bin"
  $ruta = "$Carpeta/sondeo9/$nombre"

  # Subir: alta en la tabla intermedia con el fichero en base64 + proceso.
  $alta = @{ fields = @{ TOKEN = $token; NAME = $nombre; FICHERO = [Convert]::ToBase64String($datos) } } | ConvertTo-Json -Compress
  Anotar ("      cuerpo JSON: {0:N1} MiB" -f ($alta.Length / 1MB))
  $r = Pedir "alta_tmp_$mb" "POST" ("data/tables/" + $TablaTmp + "/records") $alta
  if ($r.status -ge 300) {
    $det = ""; try { $det = ($r.texto | ConvertFrom-Json).detail } catch {}
    if ($r.status -eq 413) { Anotar "      (413: el cuerpo pasa del limite del perfil; esperado con $mb MB)" } else { Anotar "      alta rechazada: $det" }
    continue
  }
  $t0 = Get-Date
  $v = Disco "subir_$mb" @{ OPERACION = "subir"; TOKEN = $token; RUTA = $ruta }
  Anotar ("      subir tardo {0:N1} s" -f ((Get-Date) - $t0).TotalSeconds)
  # El FWK_DISCO nuevo borra el registro temporal de subida en su propia transaccion: no debe quedar.
  $q = Pedir "tmp_tras_subir_$mb" "GET" ("data/tables/" + $TablaTmp + "/records?fields=ID,TOKEN&filter[TOKEN]=" + $token)
  $quedan = -1; try { $quedan = @(($q.texto | ConvertFrom-Json).records).Count } catch {}
  Anotar ("      registro temporal tras subir: {0}" -f $(if ($quedan -eq 0) { "BORRADO (bien)" } elseif ($quedan -gt 0) { "SIGUE AHI ($quedan)" } else { "no se pudo comprobar" }))
  Disco "atributos_$mb" @{ OPERACION = "atributos"; RUTA = $ruta } | Out-Null

  # Bajar: proceso -> tabla intermedia -> binario por la API.
  $token2 = [Guid]::NewGuid().ToString("N")
  $v = Disco "bajar_$mb" @{ OPERACION = "bajar"; TOKEN = $token2; RUTA = $ruta }
  $l = Pedir "buscar_tmp_$mb" "GET" ("data/tables/" + $TablaTmp + "/records?fields=ID,TOKEN,NAME&filter[TOKEN]=" + $token2)
  $dir = $null
  try { $dir = (($l.texto | ConvertFrom-Json).records | Select-Object -First 1)._dir } catch {}
  if ($dir) {
    $b = Pedir "leer_binario_$mb" "GET" ("data/tables/" + $TablaTmp + "/records/" + $dir + "/FICHERO") -Binario
    $ok = ($b.bytes -and (Sha $b.bytes) -eq $huella)
    Anotar ("      ida y vuelta {0} MB: {1} ({2} bytes)" -f $mb, $(if ($ok) { "HUELLA IGUAL" } else { "HUELLA DISTINTA" }), $(if ($b.bytes) { $b.bytes.Length } else { 0 }))
    Pedir "borrar_tmp_$mb" "DELETE" ("data/tables/" + $TablaTmp + "/records/" + $dir) | Out-Null
  } else { Anotar "      no se encontro el registro de bajada" }

  if ($mb -eq $TamanosMB[0]) {
    Anotar "== 3. Mover y borrar"
    Disco "mover" @{ OPERACION = "mover"; RUTA = $ruta; DESTINO = "$Carpeta/sondeo9/movido_$nombre" } | Out-Null
    Disco "listar_sondeo9" @{ OPERACION = "listar"; RUTA = "$Carpeta/sondeo9"; MAXIMO = 50 } | Out-Null
    Disco "borrar" @{ OPERACION = "borrar"; RUTA = "$Carpeta/sondeo9/movido_$nombre" } | Out-Null
    Disco "borrar_no_existe" @{ OPERACION = "borrar"; RUTA = "$Carpeta/sondeo9/no_existe.bin" } | Out-Null
  } else {
    Disco "borrar_$mb" @{ OPERACION = "borrar"; RUTA = $ruta } | Out-Null
  }
}

Save-Text "resumen.txt" ($log -join "`n")
$zip = "$OutDir.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path (Join-Path $OutDir '*') -DestinationPath $zip
Write-Host "`nSube este fichero al chat: $zip  (solo contiene ficheros de prueba aleatorios, sin datos reales)"
