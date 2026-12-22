# Notificacion de Windows: la sesion de Claude Code espera una respuesta.
# Solo ASCII: PowerShell 5.1 lee los .ps1 sin BOM como ANSI. Las tildes llegan por parametro.
param([string]$Pestana, [string]$Pedido, [string]$Color = '#C62828', [string]$Icono = '',
    [string]$Terminal = '')
$ErrorActionPreference = 'Stop'

# Logo de la marca en rojo: se tine una sola vez y queda junto al original.
$logo = ''
if ($Icono -and (Test-Path -LiteralPath $Icono)) {
    $hex = $Color.TrimStart('#')
    $logo = [IO.Path]::GetFullPath(($Icono -replace '\.[^.\\/]+$', "-espera-$hex.png"))
    if (-not (Test-Path -LiteralPath $logo)) {
        Add-Type -AssemblyName System.Drawing
        $c = [Drawing.ColorTranslator]::FromHtml($Color)
        $bmp = New-Object Drawing.Bitmap $Icono
        for ($y = 0; $y -lt $bmp.Height; $y++) {
            for ($x = 0; $x -lt $bmp.Width; $x++) {
                $bmp.SetPixel($x, $y, [Drawing.Color]::FromArgb($bmp.GetPixel($x, $y).A, $c))
            }
        }
        $bmp.Save($logo, [Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
    }
}

# Identidad propia del aviso (solo del usuario): asi sale como "Claude Code" y no como PowerShell.
$app = 'MarcaTerminal.ClaudeCode'
$clave = "HKCU:\Software\Classes\AppUserModelId\$app"
if (-not (Test-Path $clave)) { New-Item -Path $clave -Force | Out-Null }
Set-ItemProperty -Path $clave -Name DisplayName -Value 'Claude Code'
if ($logo) { Set-ItemProperty -Path $clave -Name IconUri -Value $logo }

# Clic: Windows arranca ir.ps1 como activador de la notificacion (solo del usuario) y le pasa el texto de
# "launch". Un enlace propio (activationType='protocol') no sirve: con un clic real nunca llega a abrirse.
# conhost --headless evita que aparezca una ventana.
$clic = ''
if ($Terminal -match '^[0-9a-fA-F-]{36}$') {
    $activador = '{B1C7D0A4-5C0E-4C55-8F0B-2E8A3D6F7C19}'
    $servidor = "HKCU:\Software\Classes\CLSID\$activador\LocalServer32"
    if (-not (Test-Path $servidor)) { New-Item -Path $servidor -Force | Out-Null }
    Set-ItemProperty -Path $servidor -Name '(default)' -Value "`"$env:SystemRoot\System32\conhost.exe`" --headless powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSScriptRoot\ir.ps1`""
    Set-ItemProperty -Path $clave -Name CustomActivator -Value $activador
    $hex = -join ([Text.Encoding]::UTF8.GetBytes($Pestana) | ForEach-Object { $_.ToString('x2') })
    $clic = " launch='$hex'"
}
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$esc = { param($t) [Security.SecurityElement]::Escape($t) }
$imagen = if ($logo) { "<image placement='appLogoOverride' src='$(& $esc ([Uri]$logo).AbsoluteUri)'/>" } else { '' }
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast duration='long'$clic><visual><binding template='ToastGeneric'><text>$(& $esc $Pestana)</text><text>$(& $esc $Pedido)</text>$imagen</binding></visual><audio src='ms-winsoundevent:Notification.Reminder'/></toast>")
$toast = New-Object Windows.UI.Notifications.ToastNotification $xml
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($toast)
