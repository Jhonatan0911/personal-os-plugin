# Genera los PDF del manual de marca y del design system de Korteza con Edge sin ventana.
# Uso:  powershell -ExecutionPolicy Bypass -File brand\generar-pdf.ps1
# Salida: brand\pdf\Korteza-Manual-de-marca.pdf y brand\pdf\Korteza-Design-System.pdf
# Se imprime siempre en tema oscuro (?theme=dark), A4 horizontal, sin encabezado ni pie del navegador:
# los margenes y el pie (titulo y folio) los pone korteza.css con @page.

$ErrorActionPreference = 'Stop'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Microsoft\Edge\Application\msedge.exe' }
if (-not (Test-Path $edge)) { throw 'No se encontro msedge.exe' }

$brand = Split-Path -Parent $MyInvocation.MyCommand.Path
$manual = Join-Path $brand 'manual'
$pdfDir = Join-Path $brand 'pdf'
New-Item -ItemType Directory -Force $pdfDir | Out-Null

# 1) Captura del banner (el PDF del manual la usa en lugar del iframe animado)
$bannerPng = Join-Path $pdfDir 'banner.png'
$bannerUrl = 'file:///' + ((Join-Path $brand 'banner.html') -replace '\\', '/')
$prof = Join-Path $env:TEMP ('kz-pdf-' + [guid]::NewGuid().ToString('N'))
Start-Process -FilePath $edge -ArgumentList @('--headless=new', '--disable-gpu', '--hide-scrollbars', "--user-data-dir=`"$prof`"", '--virtual-time-budget=5000', '--window-size=1344,756', "--screenshot=`"$bannerPng`"", "`"$bannerUrl`"") -Wait -WindowStyle Hidden
Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
if (Test-Path $bannerPng) { Write-Output ("OK  {0}" -f $bannerPng) } else { Write-Output 'AVISO: no se genero banner.png' }

# 2) PDF del manual y del design system
$jobs = @(
  @{ page = 'index.html'; out = 'Korteza-Manual-de-marca.pdf' },
  @{ page = 'design-system.html'; out = 'Korteza-Design-System.pdf' }
)

foreach ($j in $jobs) {
  $src = Join-Path $manual $j.page
  $url = 'file:///' + ($src -replace '\\', '/') + '?theme=dark'
  $out = Join-Path $pdfDir $j.out
  if (Test-Path $out) { Remove-Item $out -Force }
  $prof = Join-Path $env:TEMP ('kz-pdf-' + [guid]::NewGuid().ToString('N'))
  $edgeArgs = @(
    '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--hide-scrollbars',
    "--user-data-dir=`"$prof`"", '--virtual-time-budget=8000', '--window-size=1123,794',
    "--print-to-pdf=`"$out`"", "`"$url`""
  )
  # Edge sin ventana a veces se queda colgado al imprimir: se espera 120 s y se reintenta una vez
  for ($try = 1; $try -le 2; $try++) {
    $p = Start-Process -FilePath $edge -ArgumentList $edgeArgs -WindowStyle Hidden -PassThru
    if ($p.WaitForExit(120000)) { break }
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Write-Output ("AVISO  Edge no termino en 120 s (intento {0})" -f $try)
  }
  Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
  if (Test-Path $out) {
    $kb = [Math]::Round((Get-Item $out).Length / 1KB)
    Write-Output ("OK  {0}  ({1} KB)" -f $out, $kb)
  } else {
    Write-Output ("FALLO  {0}" -f $out)
    exit 1
  }
}
