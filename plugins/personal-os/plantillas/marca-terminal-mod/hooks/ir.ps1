# Clic en la notificacion: trae al frente la pestana de Windows Terminal que espera respuesta.
# Windows lo arranca como activador (CLSID que registra aviso.ps1) y le entrega el nombre de la pestana en hexadecimal.
# Ese texto viene de fuera: solo se acepta ese formato y solo sirve para buscar la pestana.
# Solo ASCII: PowerShell 5.1 lee los .ps1 sin BOM como ANSI.
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Threading;
[ComImport, Guid("53E31837-6600-4A81-9395-75CFFE746F94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface INotificationActivationCallback {
    void Activate([MarshalAs(UnmanagedType.LPWStr)] string app, [MarshalAs(UnmanagedType.LPWStr)] string texto, IntPtr datos, uint n);
}
[ComVisible(true), ClassInterface(ClassInterfaceType.None), Guid("B1C7D0A4-5C0E-4C55-8F0B-2E8A3D6F7C19")]
public class Activador : INotificationActivationCallback {
    static string recibido; static ManualResetEvent listo = new ManualResetEvent(false);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int modo);
    [DllImport("user32.dll")] static extern void keybd_event(byte tecla, byte s, uint modo, UIntPtr e);
    public void Activate(string app, string texto, IntPtr datos, uint n) { recibido = texto; listo.Set(); }
    public static string Esperar(int ms) {
        var r = new RegistrationServices();
        int c = r.RegisterTypeForComClients(typeof(Activador), RegistrationClassContext.LocalServer, RegistrationConnectionType.MultipleUse);
        listo.WaitOne(ms); r.UnregisterTypeForComClients(c); return recibido;
    }
    // Windows solo deja pasar al frente a quien recibio la ultima entrada: 0xE8 es una tecla sin uso.
    public static void AlFrente(IntPtr h) {
        if (IsIconic(h)) ShowWindow(h, 9);
        keybd_event(0xE8, 0, 0, UIntPtr.Zero); keybd_event(0xE8, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(h);
    }
    // Ctrl+Tab: pestana siguiente. Solo si la terminal sigue al frente, para no escribir en otra ventana.
    public static bool Siguiente(IntPtr h) {
        for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) Thread.Sleep(50);
        if (GetForegroundWindow() != h) return false;
        keybd_event(0x11, 0, 0, UIntPtr.Zero); keybd_event(0x09, 0, 0, UIntPtr.Zero);
        keybd_event(0x09, 0, 2, UIntPtr.Zero); keybd_event(0x11, 0, 2, UIntPtr.Zero);
        return true;
    }
}
"@
if ([Activador]::Esperar(15000) -notmatch '^(?:[0-9a-f]{2}){1,400}$') { exit 1 }
$hex = $Matches[0]
$bytes = for ($i = 0; $i -lt $hex.Length; $i += 2) { [Convert]::ToByte($hex.Substring($i, 2), 16) }
$nombre = [Text.Encoding]::UTF8.GetString([byte[]]$bytes)

function Get-Ventana { Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
$ventana = Get-Ventana
if (-not $ventana) { exit 2 }
[Activador]::AlFrente($ventana.MainWindowHandle)

# El titulo de la ventana es el nombre de la pestana activa: se avanza hasta que coincida.
# No se usa "wt.exe focus-tab": pide la posicion, que cambia al mover o cerrar pestanas, y tarda segundos por salto.
for ($n = 0; $n -lt 20; $n++) {
    $titulo = $ventana.MainWindowTitle
    if ($titulo.EndsWith($nombre)) { exit 0 }
    if (-not [Activador]::Siguiente($ventana.MainWindowHandle)) { exit 3 }
    for ($i = 0; $i -lt 30 -and $ventana.MainWindowTitle -eq $titulo; $i++) { Start-Sleep -Milliseconds 50; $ventana.Refresh() }
}
exit 4
